import { useEffect } from "react";
import { Check, Lock, ShieldAlert, X } from "lucide-react";
import type { ConsentRequest } from "../core/consentGate";

interface ConsentModalProps {
  request: ConsentRequest | null;
  onApprove: (id: string) => void;
  onDeny: (id: string) => void;
}

const BLOCK_REASON_LABELS: Record<string, string> = {
  not_in_allowlist: "Not in sly_data allowlist",
  secret_detected: "Secret/API key blocked",
  payment_number_detected: "Payment card pattern blocked",
  email_redacted: "Email redacted",
};

function renderBreakableUrl(url: string) {
  const parts = url.split("/");
  return parts.map((part, idx) => (
    <span key={`${idx}-${part}`}>
      {part}
      {idx < parts.length - 1 && (
        <>
          /<wbr />
        </>
      )}
    </span>
  ));
}

export function ConsentModal({ request, onApprove, onDeny }: ConsentModalProps) {
  useEffect(() => {
    if (!request) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onDeny(request.id);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [request, onDeny]);

  if (!request) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="consent-modal-title"
        className="obsidian-surface w-full max-w-[560px] overflow-hidden rounded-2xl border-t-amber-400/50 shadow-[0_0_60px_-20px_rgba(245,158,11,0.35),0_28px_70px_-15px_rgba(0,0,0,0.92)]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-400 ring-1 ring-amber-400/25">
              <ShieldAlert className="h-4.5 w-4.5" strokeWidth={1.5} />
            </div>
            <div>
              <h2
                id="consent-modal-title"
                className="text-[15.5px] font-semibold tracking-tight text-slate-50"
              >
                Approve Cross-Site Action
              </h2>
              <p className="mt-0.5 text-[12px] leading-snug text-slate-400">{request.reason}</p>
            </div>
          </div>
          <span className="shrink-0 font-mono text-[9.5px] uppercase tracking-[0.12em] text-amber-400">
            EFFECT: {request.effect.toUpperCase()}
          </span>
        </div>

        {/* Body */}
        <div className="space-y-5 px-6 pb-5 text-[12.5px]">
          {/* Recessed target origin well */}
          <div className="obsidian-well space-y-2.5 rounded-xl px-4 py-3">
            <div>
              <div className="spec-label">Action</div>
              <div className="mt-1 font-mono text-[12px] font-medium text-slate-100">
                {request.actionName}
              </div>
            </div>
            <div className="border-t border-white/[0.06] pt-2.5">
              <div className="spec-label">Target Origin</div>
              <div className="mt-1 break-words font-mono text-[11px] text-slate-300">
                {renderBreakableUrl(request.targetOrigin)}
              </div>
            </div>
          </div>

          {/* Two-column unboxed field diff separated by a vertical hairline */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-0 sm:divide-x sm:divide-white/[0.08]">
            <div className="sm:pr-5">
              <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-emerald-400">
                Included ({request.passedFields.length})
              </div>
              <ul className="mt-2.5 space-y-1.5">
                {request.passedFields.length > 0 ? (
                  request.passedFields.map((field) => (
                    <li
                      key={field}
                      className="flex items-center gap-2 font-mono text-[11.5px] text-emerald-200"
                    >
                      <Check className="h-3 w-3 shrink-0 text-emerald-400" strokeWidth={2} />
                      <span className="truncate">{field}</span>
                    </li>
                  ))
                ) : (
                  <li className="text-[11.5px] text-slate-400">None</li>
                )}
              </ul>
            </div>

            <div className="sm:pl-5">
              <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-rose-400">
                Redacted ({request.blockedFields.length})
              </div>
              <ul className="mt-2.5 space-y-1.5">
                {request.blockedFields.length > 0 ? (
                  request.blockedFields.map((blocked) => (
                    <li
                      key={`${blocked.field}-${blocked.reason}`}
                      title={BLOCK_REASON_LABELS[blocked.reason] ?? blocked.reason}
                      className="flex items-center gap-2 font-mono text-[11.5px] text-rose-300/80 line-through decoration-rose-400/50"
                    >
                      <Lock className="h-3 w-3 shrink-0 text-rose-400" strokeWidth={1.5} />
                      <span className="truncate">{blocked.field}</span>
                    </li>
                  ))
                ) : (
                  <li className="text-[11.5px] text-slate-400">No fields redacted.</li>
                )}
              </ul>
            </div>
          </div>

          {/* Arguments preview expanded by default for transparent HITL inspection (P4) */}
          <div className="border-t border-white/[0.06] pt-3">
            <div className="spec-label">Arguments Preview</div>
            <pre className="obsidian-well mt-2 max-h-32 overflow-y-auto rounded-lg p-3 font-mono text-[11px] leading-relaxed text-slate-300">
              {JSON.stringify(request.argsPreview, null, 2)}
            </pre>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-white/[0.06] bg-[#080A0F]/80 px-6 py-3.5">
          <button
            type="button"
            onClick={() => onDeny(request.id)}
            className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-4 py-1.5 text-[12px] font-medium text-slate-300 transition-colors hover:bg-rose-500/15 hover:text-rose-200"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.5} />
            Deny (Esc)
          </button>
          <button
            type="button"
            onClick={() => onApprove(request.id)}
            className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500 px-4 py-1.5 text-[12px] font-semibold text-slate-950 shadow-[0_0_22px_-4px_rgba(16,185,129,0.55)] transition-all hover:bg-emerald-400"
          >
            <Check className="h-3.5 w-3.5" strokeWidth={2} />
            Approve &amp; Dispatch
          </button>
        </div>
      </div>
    </div>
  );
}
