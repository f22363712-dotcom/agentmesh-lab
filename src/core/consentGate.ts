/**
 * Deny-by-default sly_data field scrubber and human-in-the-loop (HITL) ConsentGate queue.
 * Ensures cross-site and irreversible actions pause for explicit user approval with
 * full visibility into passed vs blocked fields.
 */

import { containsSecret, maskSecretsInText } from "./secretGuard";

export type ActionEffect = "read" | "write" | "irreversible";
export type ConsentDecision = "approved" | "denied";

export interface BlockedFieldInfo {
  readonly field: string;
  readonly reason: "not_in_allowlist" | "secret_detected" | "payment_number_detected" | "email_redacted";
}

export interface ScrubResult {
  readonly sanitizedPayload: Record<string, unknown>;
  readonly passedFields: string[];
  readonly blockedFields: BlockedFieldInfo[];
}

export interface ScrubOptions {
  /** Field names permitted to carry email addresses without redaction. */
  readonly allowEmailFields?: readonly string[];
  /** Extra runtime secrets (e.g. active BYOK key) that must never pass through. */
  readonly knownSecrets?: readonly string[];
}

export interface ConsentRequest {
  readonly id: string;
  readonly actionName: string;
  readonly targetOrigin: string;
  readonly effect: ActionEffect;
  readonly passedFields: string[];
  readonly blockedFields: BlockedFieldInfo[];
  readonly argsPreview: Record<string, unknown>;
  readonly reason: string;
  readonly timestamp: string;
}

export interface ConsentAuditEntry {
  readonly id: string;
  readonly actionName: string;
  readonly targetOrigin: string;
  readonly effect: ActionEffect;
  readonly decision: ConsentDecision;
  readonly passedFields: string[];
  readonly blockedFields: BlockedFieldInfo[];
  readonly decidedAt: string;
}

const EMAIL_REGEX = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const CARD_LIKE_REGEX = /\b(?:\d[ -]*?){13,19}\b/;
const BEARER_REGEX = /\bBearer\s+[A-Za-z0-9._~+/-]{12,}/i;

function serializeSafe(value: unknown): string {
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value ?? "");
  } catch {
    return String(value);
  }
}

/**
 * Deny-by-default payload scrubber for sly_data and cross-site tool dispatches.
 * - Drops any key not present in `allowedFields`.
 * - Always blocks obvious API keys, Bearer tokens, and card-number-like strings.
 * - Redacts email addresses unless the field is explicitly listed in `allowEmailFields`.
 */
export function scrubPayload(
  payload: Record<string, unknown> | null | undefined,
  allowedFields: readonly string[],
  options: ScrubOptions = {},
): ScrubResult {
  const input = payload && typeof payload === "object" && !Array.isArray(payload) ? payload : {};
  const allowSet = new Set(allowedFields.filter((f) => typeof f === "string" && f.trim().length > 0 && f !== "*"));
  const allowEmailSet = new Set(options.allowEmailFields ?? []);
  const knownSecrets = options.knownSecrets ?? [];

  const sanitizedPayload: Record<string, unknown> = {};
  const passedFields: string[] = [];
  const blockedFields: BlockedFieldInfo[] = [];

  for (const [key, value] of Object.entries(input)) {
    if (!allowSet.has(key)) {
      blockedFields.push({ field: key, reason: "not_in_allowlist" });
      continue;
    }

    const serialized = serializeSafe(value);
    if (containsSecret(serialized, knownSecrets) || BEARER_REGEX.test(serialized)) {
      blockedFields.push({ field: key, reason: "secret_detected" });
      continue;
    }

    if (CARD_LIKE_REGEX.test(serialized)) {
      blockedFields.push({ field: key, reason: "payment_number_detected" });
      continue;
    }

    if (EMAIL_REGEX.test(serialized) && !allowEmailSet.has(key)) {
      blockedFields.push({ field: key, reason: "email_redacted" });
      continue;
    }

    sanitizedPayload[key] =
      typeof value === "string" ? maskSecretsInText(value, knownSecrets) : value;
    passedFields.push(key);
  }

  return {
    sanitizedPayload,
    passedFields,
    blockedFields,
  };
}

interface PendingEntry {
  readonly request: ConsentRequest;
  readonly resolve: (decision: ConsentDecision) => void;
}

export interface RequestConsentInput {
  readonly actionName: string;
  readonly targetOrigin: string;
  readonly effect: ActionEffect;
  readonly args?: Record<string, unknown>;
  readonly allowedFields?: readonly string[];
  readonly allowEmailFields?: readonly string[];
  readonly knownSecrets?: readonly string[];
  readonly reason?: string;
}

type ConsentListener = (pending: readonly ConsentRequest[], ledger: readonly ConsentAuditEntry[]) => void;

/**
 * Promise-based human-in-the-loop confirmation queue with an immutable audit ledger.
 */
export class ConsentGate {
  private readonly pending: PendingEntry[] = [];
  private readonly auditLedger: ConsentAuditEntry[] = [];
  private readonly listeners = new Set<ConsentListener>();
  private counter = 0;

  request(input: RequestConsentInput): Promise<ConsentDecision> {
    this.counter += 1;
    const id = `consent-${Date.now().toString(36)}-${this.counter}`;
    const args = input.args ?? {};
    const scrub =
      input.allowedFields !== undefined
        ? scrubPayload(args, input.allowedFields, {
            allowEmailFields: input.allowEmailFields,
            knownSecrets: input.knownSecrets,
          })
        : scrubPayload(args, Object.keys(args), {
            allowEmailFields: input.allowEmailFields,
            knownSecrets: input.knownSecrets,
          });

    const req: ConsentRequest = Object.freeze({
      id,
      actionName: input.actionName,
      targetOrigin: input.targetOrigin,
      effect: input.effect,
      passedFields: [...scrub.passedFields],
      blockedFields: scrub.blockedFields.map((b) => Object.freeze({ ...b })),
      argsPreview: Object.freeze({ ...scrub.sanitizedPayload }),
      reason:
        input.reason ??
        (input.effect === "irreversible"
          ? "Irreversible action requires explicit visitor approval before execution."
          : "Cross-origin action requests permission to share listed fields."),
      timestamp: new Date().toISOString(),
    });

    return new Promise<ConsentDecision>((resolve) => {
      this.pending.push({ request: req, resolve });
      this.emit();
    });
  }

  decide(id: string, decision: ConsentDecision): boolean {
    const idx = this.pending.findIndex((entry) => entry.request.id === id);
    if (idx === -1) return false;
    const [entry] = this.pending.splice(idx, 1);

    const record: ConsentAuditEntry = Object.freeze({
      id: entry.request.id,
      actionName: entry.request.actionName,
      targetOrigin: entry.request.targetOrigin,
      effect: entry.request.effect,
      decision,
      passedFields: [...entry.request.passedFields],
      blockedFields: entry.request.blockedFields.map((b) => Object.freeze({ ...b })),
      decidedAt: new Date().toISOString(),
    });
    this.auditLedger.push(record);
    this.emit();
    entry.resolve(decision);
    return true;
  }

  /** Deny all currently waiting requests (used when cancelling a run or pressing Escape). */
  denyAll(): number {
    let count = 0;
    while (this.pending.length > 0) {
      const next = this.pending[0];
      if (this.decide(next.request.id, "denied")) {
        count += 1;
      }
    }
    return count;
  }

  getPending(): readonly ConsentRequest[] {
    return this.pending.map((p) => p.request);
  }

  getAuditLedger(): readonly ConsentAuditEntry[] {
    return this.auditLedger.map((entry) => Object.freeze({ ...entry }));
  }

  subscribe(listener: ConsentListener): () => void {
    this.listeners.add(listener);
    listener(this.getPending(), this.getAuditLedger());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const pendingSnapshot = this.getPending();
    const ledgerSnapshot = this.getAuditLedger();
    for (const listener of this.listeners) {
      listener(pendingSnapshot, ledgerSnapshot);
    }
  }
}
