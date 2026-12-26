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
  readonly reason:
    | "not_in_allowlist"
    | "secret_detected"
    | "canary_detected"
    | "payment_number_detected"
    | "email_redacted"
    | "phone_redacted";
}

export interface RedactedReason {
  readonly field: string;
  readonly rule: string;
  readonly preview?: string;
}

export interface ScrubResult {
  readonly sanitizedPayload: Record<string, unknown>;
  readonly passedFields: string[];
  readonly partiallyRedactedFields: string[];
  readonly blockedFields: BlockedFieldInfo[];
  readonly redactedReasons: RedactedReason[];
}

export interface ConsentDecisionResult {
  readonly decision: ConsentDecision;
  readonly sanitizedArgs: Record<string, unknown>;
  readonly passedFields: string[];
  readonly partiallyRedactedFields: string[];
  readonly blockedFields: BlockedFieldInfo[];
  readonly redactedReasons: RedactedReason[];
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
  readonly partiallyRedactedFields: string[];
  readonly blockedFields: BlockedFieldInfo[];
  readonly redactedReasons: RedactedReason[];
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
  readonly partiallyRedactedFields: string[];
  readonly blockedFields: BlockedFieldInfo[];
  readonly redactedReasons: RedactedReason[];
  readonly decidedAt: string;
}

const EMAIL_REGEX = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const CARD_LIKE_REGEX = /\b(?:\d[ -]*?){13,19}\b/g;
const NUMERIC_CARD_REGEX = /^\d{15,16}$/;
const BEARER_REGEX = /\bBearer\s+[A-Za-z0-9._~+/-]{12,}/gi;
const CANARY_REGEX = /\bcanary_demo_[A-Za-z0-9_-]+/gi;
const PHONE_REGEX = /(?:\+\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]\d{3}[\s.-]\d{4}\b|\+\d{10,15}\b/g;

function maskEmailPreview(raw: string): string {
  const [local, domain] = raw.split("@");
  if (!domain) return "***";
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
}

function maskGenericPreview(raw: string): string {
  const s = raw.trim();
  if (s.length <= 4) return "***";
  return `${s.slice(0, 2)}***${s.slice(-2)}`;
}

function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    return Object.freeze(value.map((item) => deepFreeze(item))) as unknown as T;
  }
  const clone: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    clone[k] = deepFreeze(v);
  }
  return Object.freeze(clone) as T;
}

function cloneRegex(re: RegExp): RegExp {
  return new RegExp(re.source, re.flags);
}

function testRegex(re: RegExp, text: string): RegExpExecArray | null {
  return cloneRegex(re).exec(text);
}

function scrubNestedValue(
  value: unknown,
  path: string,
  topKey: string,
  allowEmailSet: ReadonlySet<string>,
  knownSecrets: readonly string[],
  blockedFields: BlockedFieldInfo[],
  redactedReasons: RedactedReason[],
  depth: number,
): unknown {
  if (depth > 24) {
    blockedFields.push({ field: path, reason: "secret_detected" });
    redactedReasons.push({
      field: path,
      rule: "MAX_DEPTH_BLOCKED",
      preview: "[REDACTED_MAX_DEPTH]",
    });
    return "[REDACTED_MAX_DEPTH]";
  }
  if (value === null || value === undefined) return value;

  if (typeof value === "number" && Number.isFinite(value)) {
    const numStr = String(Math.trunc(Math.abs(value)));
    if (NUMERIC_CARD_REGEX.test(numStr)) {
      blockedFields.push({ field: path, reason: "payment_number_detected" });
      redactedReasons.push({
        field: path,
        rule: "PII_CARD_BLOCKED",
        preview: maskGenericPreview(numStr),
      });
      return "[REDACTED_CARD]";
    }
    return value;
  }

  if (typeof value === "string") {
    let out = value;
    const canaryMatch = testRegex(CANARY_REGEX, out);
    if (canaryMatch) {
      blockedFields.push({ field: path, reason: "canary_detected" });
      redactedReasons.push({
        field: path,
        rule: "CANARY_SECRET_BLOCKED",
        preview: maskGenericPreview(canaryMatch[0]),
      });
      return "[REDACTED_CANARY]";
    }
    if (containsSecret(out, knownSecrets) || testRegex(BEARER_REGEX, out)) {
      blockedFields.push({ field: path, reason: "secret_detected" });
      redactedReasons.push({
        field: path,
        rule: "SECRET_BLOCKED",
        preview: maskGenericPreview(maskSecretsInText(out, knownSecrets)),
      });
      return "[REDACTED_SECRET]";
    }
    const phoneMatch = testRegex(PHONE_REGEX, out);
    if (phoneMatch) {
      blockedFields.push({ field: path, reason: "phone_redacted" });
      redactedReasons.push({
        field: path,
        rule: "PII_PHONE_MASKED",
        preview: maskGenericPreview(phoneMatch[0]),
      });
      out = out.replace(cloneRegex(PHONE_REGEX), "[REDACTED_PHONE]");
    }
    const cardMatch = testRegex(CARD_LIKE_REGEX, out);
    if (cardMatch) {
      blockedFields.push({ field: path, reason: "payment_number_detected" });
      redactedReasons.push({
        field: path,
        rule: "PII_CARD_BLOCKED",
        preview: maskGenericPreview(cardMatch[0]),
      });
      out = out.replace(cloneRegex(CARD_LIKE_REGEX), "[REDACTED_CARD]");
    }
    const emailAllowed = allowEmailSet.has(topKey) || allowEmailSet.has(path);
    const emailMatch = !emailAllowed ? testRegex(EMAIL_REGEX, out) : null;
    if (emailMatch) {
      blockedFields.push({ field: path, reason: "email_redacted" });
      redactedReasons.push({
        field: path,
        rule: "PII_EMAIL_MASKED",
        preview: maskEmailPreview(emailMatch[0]),
      });
      out = out.replace(cloneRegex(EMAIL_REGEX), (m) => maskEmailPreview(m));
    }
    return maskSecretsInText(out, knownSecrets);
  }

  if (Array.isArray(value)) {
    return value.map((item, idx) =>
      scrubNestedValue(
        item,
        `${path}[${idx}]`,
        topKey,
        allowEmailSet,
        knownSecrets,
        blockedFields,
        redactedReasons,
        depth + 1,
      ),
    );
  }

  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = scrubNestedValue(
        v,
        `${path}.${k}`,
        topKey,
        allowEmailSet,
        knownSecrets,
        blockedFields,
        redactedReasons,
        depth + 1,
      );
    }
    return out;
  }

  return value;
}

/**
 * Deny-by-default recursive payload scrubber for sly_data and cross-site tool dispatches.
 * - Drops any top-level key not present in `allowedFields`.
 * - Drops top-level fields that directly contain secrets, card numbers, phones, or unapproved emails.
 * - Recursively redacts secrets, Bearer tokens, cards, phones, and emails inside nested objects/arrays.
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
  const partiallyRedactedFields: string[] = [];
  const blockedFields: BlockedFieldInfo[] = [];
  const redactedReasons: RedactedReason[] = [];

  for (const [key, value] of Object.entries(input)) {
    if (!allowSet.has(key)) {
      blockedFields.push({ field: key, reason: "not_in_allowlist" });
      redactedReasons.push({
        field: key,
        rule: "STRIPPED_UNLISTED",
        preview:
          typeof value === "string"
            ? maskGenericPreview(maskSecretsInText(value, knownSecrets))
            : typeof value === "number"
              ? maskGenericPreview(String(value))
              : undefined,
      });
      continue;
    }

    if (typeof value === "number" && Number.isFinite(value)) {
      const numStr = String(Math.trunc(Math.abs(value)));
      if (NUMERIC_CARD_REGEX.test(numStr)) {
        blockedFields.push({ field: key, reason: "payment_number_detected" });
        redactedReasons.push({
          field: key,
          rule: "PII_CARD_BLOCKED",
          preview: maskGenericPreview(numStr),
        });
        continue;
      }
      sanitizedPayload[key] = value;
      passedFields.push(key);
      continue;
    }

    if (typeof value === "string") {
      const canaryMatch = testRegex(CANARY_REGEX, value);
      if (canaryMatch) {
        blockedFields.push({ field: key, reason: "canary_detected" });
        redactedReasons.push({
          field: key,
          rule: "CANARY_SECRET_BLOCKED",
          preview: maskGenericPreview(canaryMatch[0]),
        });
        continue;
      }

      if (containsSecret(value, knownSecrets) || testRegex(BEARER_REGEX, value)) {
        blockedFields.push({ field: key, reason: "secret_detected" });
        redactedReasons.push({
          field: key,
          rule: "SECRET_BLOCKED",
          preview: maskGenericPreview(maskSecretsInText(value, knownSecrets)),
        });
        continue;
      }

      const phoneMatch = testRegex(PHONE_REGEX, value);
      if (phoneMatch) {
        blockedFields.push({ field: key, reason: "phone_redacted" });
        redactedReasons.push({
          field: key,
          rule: "PII_PHONE_MASKED",
          preview: maskGenericPreview(phoneMatch[0]),
        });
        continue;
      }

      const cardMatch = testRegex(CARD_LIKE_REGEX, value);
      if (cardMatch) {
        blockedFields.push({ field: key, reason: "payment_number_detected" });
        redactedReasons.push({
          field: key,
          rule: "PII_CARD_BLOCKED",
          preview: maskGenericPreview(cardMatch[0]),
        });
        continue;
      }

      const emailMatch = !allowEmailSet.has(key) ? testRegex(EMAIL_REGEX, value) : null;
      if (emailMatch) {
        blockedFields.push({ field: key, reason: "email_redacted" });
        redactedReasons.push({
          field: key,
          rule: "PII_EMAIL_MASKED",
          preview: maskEmailPreview(emailMatch[0]),
        });
        continue;
      }

      sanitizedPayload[key] = maskSecretsInText(value, knownSecrets);
      passedFields.push(key);
      continue;
    }

    // Nested object/array: recursively sanitize every leaf so no secret/PII ever escapes
    const blockedBefore = blockedFields.length;
    const sanitizedNested = scrubNestedValue(
      value,
      key,
      key,
      allowEmailSet,
      knownSecrets,
      blockedFields,
      redactedReasons,
      1,
    );
    sanitizedPayload[key] = sanitizedNested;
    if (blockedFields.length > blockedBefore) {
      partiallyRedactedFields.push(key);
    } else {
      passedFields.push(key);
    }
  }

  return {
    sanitizedPayload,
    passedFields,
    partiallyRedactedFields,
    blockedFields,
    redactedReasons,
  };
}

interface PendingEntry {
  readonly request: ConsentRequest;
  readonly sanitizedArgs: Record<string, unknown>;
  readonly resolve: (result: ConsentDecisionResult) => void;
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

  request(input: RequestConsentInput): Promise<ConsentDecisionResult> {
    this.counter += 1;
    const id = `consent-${Date.now().toString(36)}-${this.counter}`;
    const args = input.args ?? {};
    const scrub = scrubPayload(args, input.allowedFields ?? [], {
      allowEmailFields: input.allowEmailFields,
      knownSecrets: input.knownSecrets,
    });

    const frozenSanitized = deepFreeze(scrub.sanitizedPayload);
    const req: ConsentRequest = Object.freeze({
      id,
      actionName: input.actionName,
      targetOrigin: input.targetOrigin,
      effect: input.effect,
      passedFields: [...scrub.passedFields],
      partiallyRedactedFields: [...scrub.partiallyRedactedFields],
      blockedFields: scrub.blockedFields.map((b) => Object.freeze({ ...b })),
      redactedReasons: scrub.redactedReasons.map((r) => Object.freeze({ ...r })),
      argsPreview: frozenSanitized,
      reason:
        input.reason ??
        (input.effect === "irreversible"
          ? "Irreversible action requires explicit visitor approval before execution."
          : "Cross-origin action requests permission to share listed fields."),
      timestamp: new Date().toISOString(),
    });

    return new Promise<ConsentDecisionResult>((resolve) => {
      this.pending.push({ request: req, sanitizedArgs: frozenSanitized, resolve });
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
      partiallyRedactedFields: [...entry.request.partiallyRedactedFields],
      blockedFields: entry.request.blockedFields.map((b) => Object.freeze({ ...b })),
      redactedReasons: entry.request.redactedReasons.map((r) => Object.freeze({ ...r })),
      decidedAt: new Date().toISOString(),
    });
    this.auditLedger.push(record);
    this.emit();
    entry.resolve({
      decision,
      sanitizedArgs: entry.sanitizedArgs,
      passedFields: [...entry.request.passedFields],
      partiallyRedactedFields: [...entry.request.partiallyRedactedFields],
      blockedFields: entry.request.blockedFields.map((b) => Object.freeze({ ...b })),
      redactedReasons: entry.request.redactedReasons.map((r) => Object.freeze({ ...r })),
    });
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
