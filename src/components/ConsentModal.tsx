import { useEffect } from "react";
import { Check, Eye, Lock, ShieldAlert, ShieldCheck, X } from "lucide-react";
import type { ConsentRequest } from "../core/consentGate";

interface ConsentModalProps {
  request: ConsentRequest | null;
  minimized?: boolean;
  onMinimize?: () => void;
  onApprove: (id: string) => void;
  onDeny: (id: string) => void;
}

const REASON_RULE_MAP: Record<string, string> = {
  not_in_allowlist: "STRIPPED_UNLISTED",
  secret_detected: "SECRET_BLOCKED",
  canary_detected: "CANARY_SECRET_BLOCKED",
  payment_number_detected: "PII_CARD_BLOCKED",
  email_redacted: "PII_EMAIL_MASKED",
  phone_redacted: "PII_PHONE_MASKED",
};

function resolveIdentity(targetOrigin: string): {
  origin: string;
  endpointPath: string;
  isSameOrigin: boolean;
} {
  const currentOrigin =
    typeof window !== "undefined" && window.location?.origin?.startsWith("http")
      ? window.location.origin
      : "https://f22363712-dotcom.github.io";

  if (/^https?:\/\//i.test(targetOrigin)) {
    try {
      const parsed = new URL(targetOrigin);
      return {
        origin: parsed.origin,
        endpointPath: parsed.pathname + parsed.search,
        isSameOrigin: parsed.origin === currentOrigin,
      };
    } catch {
      return { origin: targetOrigin, endpointPath: "/", isSameOrigin: false };
    }
  }

  return {
    origin: currentOrigin,
    endpointPath: targetOrigin || "/",
    isSameOrigin: true,
  };
}

function formatContractPath(path: string) {
  const parts = path.split("/");
  return parts.map((seg, i) => (
    <span key={`${seg}-${i}`}>
      {i > 0 && (
        <>
          /<wbr />
        </>
      )}
      {seg}
    </span>
  ));
}

function formatContractValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean" || value === null) {
    return String(value);
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function getRuleBadgeClasses(rule: string): string {
  switch (rule) {
    case "ALLOWLIST_PASS":
      return "border-emerald-500/30 bg-emerald-500/10 text-emerald-300";
    case "PARTIAL_REDACT":
      return "border-amber-500/30 bg-amber-500/10 text-amber-300";
    case "CANARY_SECRET_BLOCKED":
      return "border-fuchsia-500/35 bg-fuchsia-500/12 text-fuchsia-300";
    case "SECRET_BLOCKED":
    case "MAX_DEPTH_BLOCKED":
    case "PII_CARD_BLOCKED":
      return "border-rose-500/35 bg-rose-500/12 text-rose-300";
    case "PII_EMAIL_MASKED":
    case "PII_PHONE_MASKED":
      return "border-amber-500/30 bg-amber-500/10 text-amber-300";
    default:
      return "border-slate-500/30 bg-slate-500/10 text-slate-300";
  }
}

interface ContractRow {
  readonly key: string;
  readonly field: string;
  readonly valueText: string;
  readonly rule: string;
  readonly kind: "pass" | "partial" | "blocked";
}

export function ConsentModal({
  request,
  minimized = false,
  onMinimize,
  onApprove,
  onDeny,
}: ConsentModalProps) {
  useEffect(() => {
    if (!request || minimized) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onDeny(request.id);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [request, minimized, onDeny]);

  if (!request || minimized) return null;

  const identity = resolveIdentity(request.targetOrigin);
  const partialSet = new Set(request.partiallyRedactedFields ?? []);
  const purePassedFields = request.passedFields.filter((f) => !partialSet.has(f));
  const reasonByField = new Map(request.redactedReasons.map((r) => [r.field, r]));
  const hasBlocked = request.blockedFields.length > 0;
  const HIGH_RISK_REASONS = new Set([
    "secret_detected",
    "canary_detected",
    "payment_number_detected",
    "max_depth_exceeded",
  ]);
  const HIGH_RISK_RULES = new Set([
    "SECRET_BLOCKED",
    "CANARY_SECRET_BLOCKED",
    "PII_CARD_BLOCKED",
    "MAX_DEPTH_BLOCKED",
  ]);
  const SECRET_HINT_RE = /(canary_|secret|api[_-]?token|api[_-]?key|password|bearer\s)/i;
  const hasHighRiskBlock = request.blockedFields.some((b) => {
    const meta = reasonByField.get(b.field);
    return (
      HIGH_RISK_REASONS.has(b.reason) ||
      (meta?.rule ? HIGH_RISK_RULES.has(meta.rule) : false) ||
      SECRET_HINT_RE.test(b.field) ||
      (meta?.preview ? SECRET_HINT_RE.test(meta.preview) : false)
    );
  });
  const hasScrubbed = hasBlocked || partialSet.size > 0;
  const isElevatedRisk =
    request.effect === "irreversible" || hasHighRiskBlock || hasScrubbed;
  const approveLabel = hasHighRiskBlock
    ? "Approve Scrubbed Only"
    : hasScrubbed
      ? "Approve Scrubbed Payload"
      : request.effect === "irreversible"
        ? "Approve Irreversible Action"
        : "Approve & Dispatch";

  const rows: ContractRow[] = [];

  for (const field of purePassedFields) {
    const rawVal = request.argsPreview[field];
    rows.push({
      key: `pass-${field}`,
      field,
      valueText: formatContractValue(rawVal),
      rule: "ALLOWLIST_PASS",
      kind: "pass",
    });
  }

  for (const field of partialSet) {
    const rawVal = request.argsPreview[field];
    rows.push({
      key: `partial-${field}`,
      field,
      valueText: formatContractValue(rawVal),
      rule: "PARTIAL_REDACT",
      kind: "partial",
    });
  }

  request.blockedFields.forEach((blocked, idx) => {
    const meta = reasonByField.get(blocked.field);
    const rule =
      meta?.rule && /^[A-Z0-9_]+$/.test(meta.rule)
        ? meta.rule
        : (REASON_RULE_MAP[blocked.reason] ?? blocked.reason.toUpperCase());
    const preview = meta?.preview
      ? `${meta.preview} → dropped`
      : "[dropped by policy]";
    rows.push({
      key: `blocked-${blocked.field}-${blocked.reason}-${idx}`,
      field: blocked.field,
      valueText: preview,
      rule,
      kind: "blocked",
    });
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#04070A]/62 p-4 backdrop-blur-md">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="consent-modal-title"
        className="obsidian-surface flex max-h-[90vh] w-full max-w-[660px] flex-col overflow-hidden rounded-2xl border-t-amber-400/50 shadow-[0_0_64px_-22px_rgba(245,158,11,0.4),0_28px_70px_-15px_rgba(0,0,0,0.92)]"
      >
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 px-6 pt-4 pb-3">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-400 ring-1 ring-amber-400/25">
              <ShieldAlert className="h-4.5 w-4.5" strokeWidth={1.5} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="consent-modal-title"
                  className="text-[15.5px] font-semibold tracking-tight text-slate-50"
                >
                  Approve Cross-Site Action
                </h2>
                <span className="inline-flex h-[22px] items-center rounded-full border border-amber-400/35 bg-amber-500/10 px-2 font-mono text-[9.5px] font-medium uppercase tracking-[0.1em] text-amber-300">
                  EFFECT: {request.effect.toUpperCase()}
                </span>
              </div>
              <p className="mt-1 text-[12px] leading-snug text-slate-400">{request.reason}</p>
            </div>
          </div>

          {onMinimize && (
            <button
              type="button"
              onClick={onMinimize}
              title="Minimize to inspect canvas (keeps gate paused)"
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/[0.14] bg-white/[0.07] px-2.5 py-1 text-[11px] font-medium text-slate-200 shadow-sm transition-colors hover:bg-white/[0.13] hover:text-white"
            >
              <Eye className="h-3 w-3" strokeWidth={1.6} />
              <span className="hidden sm:inline">Peek Canvas</span>
            </button>
          )}
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 pb-4 text-[12.5px]">
          {/* Split Origin Identity vs Endpoint / Tool Card */}
          <div className="obsidian-well grid grid-cols-1 gap-3 rounded-xl px-4 py-2.5 sm:grid-cols-2 sm:gap-4 sm:divide-x sm:divide-white/[0.06]">
            <div className="min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="spec-label">Origin</span>
                <span
                  className={`shrink-0 rounded-full border px-1.5 py-0.5 font-mono text-[8.5px] uppercase tracking-[0.06em] ${
                    identity.isSameOrigin
                      ? "border-sky-400/30 bg-sky-500/10 text-sky-300"
                      : "border-emerald-400/30 bg-emerald-500/10 text-emerald-300"
                  }`}
                >
                  {identity.isSameOrigin ? "Same-Origin Companion" : "Cross-Site Origin"}
                </span>
              </div>
              <div
                title={identity.origin}
                className="mt-1.5 truncate font-mono text-[11.5px] font-medium text-slate-100"
              >
                {identity.origin}
              </div>
            </div>

            <div className="min-w-0 sm:pl-4">
              <div className="spec-label">Endpoint / Tool</div>
              <div
                title={identity.endpointPath}
                className="mt-1.5 break-words font-mono text-[10.5px] leading-snug text-slate-300"
              >
                {formatContractPath(identity.endpointPath)}
              </div>
              <div className="mt-1.5">
                <span className="inline-flex items-center rounded border border-amber-400/30 bg-amber-500/12 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-200">
                  {request.actionName}
                </span>
              </div>
            </div>
          </div>

          {/* Scrub reassurance banner when blocked/redacted/masked items are detected */}
          {hasScrubbed && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.07] px-3.5 py-2 text-[11.5px] leading-snug text-emerald-200/95">
              <ShieldCheck
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400"
                strokeWidth={1.8}
              />
              <span>
                <strong className="font-semibold text-emerald-300">
                  Already scrubbed before dispatch
                </strong>{" "}
                — {request.blockedFields.length} blocked/redacted item
                {request.blockedFields.length === 1 ? "" : "s"} stay local and will NOT be sent.
                Only the {purePassedFields.length} allowlisted
                {partialSet.size > 0 ? ` and ${partialSet.size} masked` : ""} field
                {purePassedFields.length + partialSet.size === 1 ? "" : "s"} leave your browser.
              </span>
            </div>
          )}

          {/* Unified 3-column Stripe-Webhook-style Outbound Payload Contract Table */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="spec-label">Outbound Payload Contract</span>
              <span className="font-mono text-[10px] tabular-nums text-[#8B95A5]">
                <span className="text-emerald-400">{request.passedFields.length} pass</span>
                {partialSet.size > 0 && (
                  <>
                    {" · "}
                    <span className="text-amber-400">{partialSet.size} partial</span>
                  </>
                )}
                {" · "}
                <span className={request.blockedFields.length > 0 ? "text-rose-400" : "text-[#8B95A5]"}>
                  {request.blockedFields.length} redacted
                </span>
              </span>
            </div>

            <div className="obsidian-well overflow-hidden rounded-xl">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left font-mono text-[10.5px]">
                  <thead className="border-b border-white/[0.07] bg-[#0B0E15]/95 text-[9.5px] uppercase tracking-[0.1em] text-[#8B95A5]">
                    <tr>
                      <th className="px-3 py-1.5 font-medium">Field</th>
                      <th className="px-3 py-1.5 font-medium">Value / Masked Preview</th>
                      <th className="px-3 py-1.5 text-right font-medium">Policy Rule</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {rows.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="px-3 py-4 text-center font-sans text-[12px] text-slate-400">
                          No outbound fields attached to this action.
                        </td>
                      </tr>
                    ) : (
                      rows.map((row) => (
                        <tr
                          key={row.key}
                          className={
                            row.kind === "blocked"
                              ? "bg-rose-500/[0.03]"
                              : row.kind === "partial"
                                ? "bg-amber-500/[0.03]"
                                : ""
                          }
                        >
                          <td className="align-top px-3 py-1.5 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5">
                              {row.kind === "pass" ? (
                                <Check className="h-3 w-3 shrink-0 text-emerald-400" strokeWidth={2.2} />
                              ) : row.kind === "partial" ? (
                                <ShieldAlert className="h-3 w-3 shrink-0 text-amber-400" strokeWidth={1.8} />
                              ) : (
                                <Lock className="h-3 w-3 shrink-0 text-rose-400" strokeWidth={1.7} />
                              )}
                              <span
                                className={
                                  row.kind === "blocked"
                                    ? "text-rose-200/85 line-through decoration-rose-400/50"
                                    : row.kind === "partial"
                                      ? "text-amber-200"
                                      : "text-emerald-100"
                                }
                              >
                                {row.field}
                              </span>
                            </span>
                          </td>
                          <td
                            className={`max-w-[260px] align-top break-words px-3 py-1.5 leading-snug ${
                              row.kind === "blocked" ? "text-rose-200/90" : "text-slate-200"
                            }`}
                          >
                            {row.valueText}
                          </td>
                          <td className="align-top px-3 py-1.5 text-right whitespace-nowrap">
                            <span
                              className={`inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-medium tracking-[0.04em] ${getRuleBadgeClasses(row.rule)}`}
                            >
                              {row.rule}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>

        {/* Footer — risk-graded CTA emphasis to avoid blind-approving elevated actions */}
        <div className="flex shrink-0 items-center justify-end gap-2.5 border-t border-white/[0.06] bg-[#080A0F]/80 px-6 py-3">
          <button
            type="button"
            onClick={() => onDeny(request.id)}
            className={
              isElevatedRisk
                ? "inline-flex items-center gap-1.5 rounded-full border border-rose-400/45 bg-rose-500/15 px-4 py-1.5 text-[12px] font-semibold text-rose-100 shadow-[0_0_18px_-6px_rgba(244,63,94,0.45)] transition-colors hover:bg-rose-500/25 hover:text-white"
                : "inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-4 py-1.5 text-[12px] font-medium text-slate-300 transition-colors hover:bg-rose-500/15 hover:text-rose-200"
            }
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.7} />
            Deny (Esc)
          </button>
          <button
            type="button"
            onClick={() => onApprove(request.id)}
            className={
              isElevatedRisk
                ? "inline-flex items-center gap-1.5 rounded-full border border-amber-400/45 bg-amber-500/14 px-4 py-1.5 text-[12px] font-semibold text-amber-200 transition-colors hover:bg-amber-500/24 hover:text-amber-100"
                : "inline-flex items-center gap-1.5 rounded-full bg-emerald-500 px-4 py-1.5 text-[12px] font-semibold text-slate-950 shadow-[0_0_22px_-4px_rgba(16,185,129,0.55)] transition-all hover:bg-emerald-400"
            }
          >
            <Check className="h-3.5 w-3.5" strokeWidth={2} />
            {approveLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
