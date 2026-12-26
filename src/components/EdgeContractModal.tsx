import { useEffect, useState } from "react";
import { Check, FlaskConical, Plus, ShieldAlert, SlidersHorizontal, Trash2, X } from "lucide-react";

const FIELD_NAME_RE = /^[a-zA-Z_][a-zA-Z0-9_.-]{0,47}$/;
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype", "toString", "valueOf"]);
const isSafeFieldKey = (k: string): boolean =>
  !k.includes("*") && FIELD_NAME_RE.test(k) && !FORBIDDEN_KEYS.has(k);

export interface EdgeContractModalProps {
  open: boolean;
  edgeId: string | null;
  sourceLabel: string;
  targetLabel: string;
  initialAllowedFields: readonly string[];
  initialSamplePayload: Readonly<Record<string, string>>;
  onClose: () => void;
  onSave: (
    edgeId: string,
    allowedFields: string[],
    samplePayload: Record<string, string>,
  ) => void;
}

export function EdgeContractModal({
  open,
  edgeId,
  sourceLabel,
  targetLabel,
  initialAllowedFields,
  initialSamplePayload,
  onClose,
  onSave,
}: EdgeContractModalProps) {
  const [allowedFields, setAllowedFields] = useState<string[]>([]);
  const [newField, setNewField] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);

  const [payloadRows, setPayloadRows] = useState<Array<{ key: string; value: string }>>([]);
  const [newKey, setNewKey] = useState("");
  const [newValue, setNewValue] = useState("");
  const [payloadError, setPayloadError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setAllowedFields([...initialAllowedFields]);
    setNewField("");
    setFieldError(null);
    setPayloadRows(
      Object.entries(initialSamplePayload).map(([key, value]) => ({ key, value })),
    );
    setNewKey("");
    setNewValue("");
    setPayloadError(null);
  }, [open, edgeId, initialAllowedFields, initialSamplePayload]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || !edgeId) return null;

  const handleAddField = () => {
    const trimmed = newField.trim();
    if (!trimmed) {
      setFieldError("Enter a field name.");
      return;
    }
    if (trimmed.includes("*")) {
      setFieldError(
        'Wildcard "*" is forbidden by Open Agentic Web MVP Profile 0.3 (N11). Use explicit field names.',
      );
      return;
    }
    if (!isSafeFieldKey(trimmed)) {
      setFieldError(
        FORBIDDEN_KEYS.has(trimmed)
          ? `"${trimmed}" is a reserved JavaScript key and is forbidden.`
          : "Use letters, digits, underscores, dots, or hyphens (must start with a letter or _).",
      );
      return;
    }
    if (allowedFields.includes(trimmed)) {
      setFieldError(`"${trimmed}" is already in the allowlist.`);
      return;
    }
    setAllowedFields((prev) => [...prev, trimmed]);
    setNewField("");
    setFieldError(null);
  };

  const handleAddPayloadRow = () => {
    const k = newKey.trim();
    if (!k || !isSafeFieldKey(k)) {
      setPayloadError(
        FORBIDDEN_KEYS.has(k)
          ? `"${k}" is a reserved key and cannot be used.`
          : "Provide a valid field name (letters, digits, _, ., -; no wildcards).",
      );
      return;
    }
    setPayloadRows((prev) => {
      const idx = prev.findIndex((r) => r.key === k);
      if (idx >= 0) {
        return prev.map((r, i) => (i === idx ? { key: k, value: newValue } : r));
      }
      return [...prev, { key: k, value: newValue }];
    });
    setNewKey("");
    setNewValue("");
    setPayloadError(null);
  };

  const handleInjectTestPii = () => {
    setPayloadRows((prev) => {
      const next = [...prev];
      const inject = [
        { key: "test_contact_email", value: "alice@example.invalid" },
        { key: "test_api_token", value: "canary_demo_edge_991234567890" },
      ];
      for (const item of inject) {
        const idx = next.findIndex((r) => r.key === item.key);
        if (idx >= 0) next[idx] = item;
        else next.push(item);
      }
      return next;
    });
    setPayloadError(null);
  };

  const handleSave = () => {
    const safeMap = Object.create(null) as Record<string, string>;
    for (const row of payloadRows) {
      const k = row.key.trim();
      if (k && isSafeFieldKey(k)) {
        safeMap[k] = row.value;
      }
    }
    const payloadObj = Object.fromEntries(Object.entries(safeMap));
    onSave(edgeId, allowedFields, payloadObj);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#04070A]/68 p-4 backdrop-blur-md">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="edge-contract-title"
        className="obsidian-surface flex max-h-[88vh] w-full max-w-[600px] flex-col overflow-hidden rounded-2xl border-t-emerald-400/40"
      >
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/[0.06] px-6 py-4">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400 ring-1 ring-emerald-400/25">
              <SlidersHorizontal className="h-4 w-4" strokeWidth={1.6} />
            </div>
            <div>
              <h2
                id="edge-contract-title"
                className="text-[15px] font-semibold tracking-tight text-slate-50"
              >
                Edit Cross-Site Edge Contract
              </h2>
              <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                {sourceLabel} → {targetLabel}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close edge contract editor"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 transition-colors hover:bg-white/[0.07] hover:text-slate-100"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-4 text-[12px]">
          {/* Section A: Explicit sly_data allowlist */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="spec-label">Allowed Outbound Fields (sly_data)</span>
              <span className="font-mono text-[10px] tabular-nums text-[#8B95A5]">
                {allowedFields.length} field{allowedFields.length === 1 ? "" : "s"}
              </span>
            </div>

            {allowedFields.length === 0 ? (
              <div className="flex items-center gap-2 rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-3 py-2 text-[11px] text-amber-200/90">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-400" strokeWidth={1.7} />
                Empty allowlist defaults to deny-by-default — all outbound fields will be stripped.
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {allowedFields.map((field) => (
                  <span
                    key={field}
                    className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1 font-mono text-[10.5px] text-emerald-200"
                  >
                    {field}
                    <button
                      type="button"
                      aria-label={`Remove ${field}`}
                      onClick={() =>
                        setAllowedFields((prev) => prev.filter((f) => f !== field))
                      }
                      className="rounded-full text-emerald-300/70 transition-colors hover:text-rose-300"
                    >
                      <X className="h-3 w-3" strokeWidth={2} />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newField}
                onChange={(e) => {
                  setNewField(e.target.value);
                  if (fieldError) setFieldError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddField();
                  }
                }}
                placeholder="e.g. manifest_verdict (no *)"
                aria-label="New allowlist field name"
                className={`obsidian-well min-w-0 flex-1 rounded-lg px-3 py-1.5 font-mono text-[11px] text-slate-100 placeholder:text-[#94A3B8] focus:outline-none ${
                  fieldError ? "border border-rose-500/70 ring-1 ring-rose-500/40" : ""
                }`}
              />
              <button
                type="button"
                onClick={handleAddField}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/[0.08] px-3 py-1.5 text-[11.5px] font-medium text-slate-100 transition-colors hover:bg-emerald-500/20 hover:text-emerald-200"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.8} />
                Add field
              </button>
            </div>

            {fieldError && (
              <p role="alert" className="text-[11px] leading-snug text-rose-300">
                {fieldError}
              </p>
            )}
          </div>

          {/* Section B: Extra candidate outbound payload fields */}
          <div className="space-y-2.5 border-t border-white/[0.06] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="spec-label">Outbound Test Fields (Extra Candidate Payload)</span>
              <button
                type="button"
                onClick={handleInjectTestPii}
                className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-0.5 text-[10.5px] font-medium text-amber-300 transition-colors hover:bg-amber-500/20"
              >
                <FlaskConical className="h-3 w-3" strokeWidth={1.7} />
                + Inject test secret/PII
              </button>
            </div>

            <p className="text-[11px] leading-snug text-[#8B95A5]">
              Merged into the next pipeline run so you can verify how ConsentGate allows, masks, or drops custom fields. Changes sync directly to Export Spec.
            </p>

            {payloadRows.length > 0 && (
              <div className="obsidian-well divide-y divide-white/[0.05] overflow-hidden rounded-xl">
                {payloadRows.map((row, idx) => (
                  <div
                    key={row.key}
                    className="flex flex-col gap-1.5 px-3 py-2 sm:flex-row sm:items-center"
                  >
                    <span className="w-full shrink-0 truncate font-mono text-[10.5px] text-slate-300 sm:w-[170px]">
                      {row.key}
                    </span>
                    <input
                      type="text"
                      value={row.value}
                      aria-label={`Value for ${row.key}`}
                      onChange={(e) =>
                        setPayloadRows((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, value: e.target.value } : r,
                          ),
                        )
                      }
                      className="min-w-0 flex-1 rounded bg-white/[0.04] px-2 py-1 font-mono text-[10.5px] text-slate-100 focus:bg-white/[0.07] focus:outline-none"
                    />
                    <button
                      type="button"
                      aria-label={`Delete payload field ${row.key}`}
                      onClick={() =>
                        setPayloadRows((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="self-end rounded p-1 text-slate-300 transition-colors hover:bg-rose-500/15 hover:text-rose-200 sm:self-auto"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <input
                type="text"
                value={newKey}
                onChange={(e) => {
                  setNewKey(e.target.value);
                  if (payloadError) setPayloadError(null);
                }}
                placeholder="field_name"
                aria-label="New payload key"
                className="obsidian-well min-w-0 rounded-lg px-2.5 py-1.5 font-mono text-[11px] text-slate-100 placeholder:text-[#8B95A5] focus:outline-none"
              />
              <input
                type="text"
                value={newValue}
                onChange={(e) => setNewValue(e.target.value)}
                placeholder="sample value"
                aria-label="New payload value"
                className="obsidian-well min-w-0 rounded-lg px-2.5 py-1.5 font-mono text-[11px] text-slate-100 placeholder:text-[#8B95A5] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddPayloadRow}
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-white/[0.08] px-3 py-1.5 text-[11.5px] font-medium text-slate-100 transition-colors hover:bg-emerald-500/20 hover:text-emerald-200"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.8} />
                Add
              </button>
            </div>

            {payloadError && (
              <p role="alert" className="text-[11px] leading-snug text-rose-300">
                {payloadError}
              </p>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-white/[0.06] bg-[#080A0F]/80 px-6 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-white/[0.06] px-4 py-1.5 text-[12px] font-medium text-slate-300 transition-colors hover:bg-white/[0.11] hover:text-slate-100"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500 px-4 py-1.5 text-[12px] font-semibold text-slate-950 shadow-[0_0_20px_-4px_rgba(16,185,129,0.55)] transition-all hover:bg-emerald-400"
          >
            <Check className="h-3.5 w-3.5" strokeWidth={2} />
            Save Contract
          </button>
        </div>
      </div>
    </div>
  );
}
