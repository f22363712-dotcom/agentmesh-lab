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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/40 p-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="consent-modal-title"
        className="w-full max-w-[540px] rounded-xl border border-[#CBD5E1] bg-white shadow-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] px-5 py-4">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#FDE68A] bg-[#FFFBEB]">
              <ShieldAlert className="h-4 w-4 text-[#B45309]" strokeWidth={1.5} />
            </div>
            <div>
              <h2
                id="consent-modal-title"
                className="text-[15px] font-semibold text-[#0F172A]"
              >
                Approve Cross-Site Action
              </h2>
              <p className="mt-0.5 text-[12px] text-[#475569]">{request.reason}</p>
            </div>
          </div>
          <span className="shrink-0 rounded border border-[#FCD34D] bg-[#FFFBEB] px-2 py-0.5 font-mono text-[10.5px] font-medium text-[#B45309]">
            effect: {request.effect}
          </span>
        </div>

        <div className="space-y-4 px-5 py-4 text-[12.5px]">
          <div className="space-y-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
            <div>
              <div className="text-[10.5px] font-medium uppercase tracking-wide text-[#64748B]">
                Action Name
              </div>
              <div className="mt-0.5 font-mono text-[12px] font-semibold text-[#0F172A]">
                {request.actionName}
              </div>
            </div>
            <div className="border-t border-[#E2E8F0] pt-2">
              <div className="text-[10.5px] font-medium uppercase tracking-wide text-[#64748B]">
                Target Origin
              </div>
              <div className="mt-0.5 break-words font-mono text-[11.5px] text-[#334155]">
                {renderBreakableUrl(request.targetOrigin)}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
                Allowed fields passed ({request.passedFields.length})
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {request.passedFields.length > 0 ? (
                  request.passedFields.map((field) => (
                    <span
                      key={field}
                      className="inline-flex items-center gap-1 rounded border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 font-mono text-[11px] text-[#0F5C4D]"
                    >
                      <Check className="h-3 w-3" strokeWidth={1.5} />
                      {field}
                    </span>
                  ))
                ) : (
                  <span className="text-[11.5px] text-[#64748B]">None</span>
                )}
              </div>
            </div>

            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
                Blocked / redacted private fields ({request.blockedFields.length})
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {request.blockedFields.length > 0 ? (
                  request.blockedFields.map((blocked) => (
                    <span
                      key={`${blocked.field}-${blocked.reason}`}
                      title={BLOCK_REASON_LABELS[blocked.reason] ?? blocked.reason}
                      className="inline-flex items-center gap-1 rounded border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 font-mono text-[11px] text-[#B91C1C] line-through"
                    >
                      <Lock className="h-3 w-3 shrink-0" strokeWidth={1.5} />
                      {blocked.field}
                    </span>
                  ))
                ) : (
                  <span className="text-[11.5px] text-[#64748B]">
                    No fields blocked on this dispatch.
                  </span>
                )}
              </div>
            </div>
          </div>

          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
              Argument summary
            </div>
            <div className="mt-1.5 divide-y divide-[#F1F5F9] rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]">
              {Object.keys(request.argsPreview).length > 0 ? (
                Object.entries(request.argsPreview).map(([k, v]) => (
                  <div key={k} className="flex items-start justify-between gap-3 px-3 py-2 text-[11.5px]">
                    <span className="shrink-0 font-mono font-medium text-[#334155]">{k}</span>
                    <span className="break-all text-right font-mono text-[#0F172A]">
                      {typeof v === "string" ? v : JSON.stringify(v)}
                    </span>
                  </div>
                ))
              ) : (
                <div className="px-3 py-2 text-[11.5px] text-[#64748B]">No allowed argument values.</div>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3 rounded-b-xl">
          <button
            type="button"
            onClick={() => onDeny(request.id)}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-[12.5px] font-medium text-[#334155] transition-colors hover:bg-[#FEF2F2] hover:border-[#FECACA] hover:text-[#B91C1C]"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.5} />
            Deny
          </button>
          <button
            type="button"
            onClick={() => onApprove(request.id)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0F5C4D] px-4 py-1.5 text-[12.5px] font-medium text-white transition-colors hover:bg-[#0B473C]"
          >
            <Check className="h-3.5 w-3.5" strokeWidth={1.5} />
            Approve &amp; Dispatch
          </button>
        </div>
      </div>
    </div>
  );
}
