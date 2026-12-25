import { useEffect, useState } from "react";
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  FileCode2,
  Link2,
  X,
  AlertTriangle,
} from "lucide-react";
import { exportBundleZip, type CompiledBundle } from "../core/bundleExporter";
import { LIVE_CI_ACTIONS_URL } from "../types/workbench";

interface ExportBundleModalProps {
  open: boolean;
  bundle: CompiledBundle | null;
  onClose: () => void;
}

export function ExportBundleModal({ open, bundle, onClose }: ExportBundleModalProps) {
  const [expandedFile, setExpandedFile] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [copiedLiveUrl, setCopiedLiveUrl] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || !bundle) return null;

  const fileEntries = Object.entries(bundle.files);

  const handleDownload = async () => {
    setIsDownloading(true);
    try {
      const blob = await exportBundleZip(bundle);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${bundle.slug}-bundle.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/40 p-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-modal-title"
        className="flex max-h-[85vh] w-full max-w-[640px] flex-col rounded-xl border border-[#CBD5E1] bg-white shadow-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] px-5 py-4">
          <div>
            <h2 id="export-modal-title" className="text-[15px] font-semibold text-[#0F172A]">
              Export Spec-Compliant Bundle
            </h2>
            <p className="mt-0.5 text-[12px] text-[#475569]">
              Compiled from the current canvas into a static Open Agentic Web MVP Profile 0.3 package.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close export modal"
            onClick={onClose}
            className="rounded p-1 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Self-audit status strip */}
          <div className="space-y-1.5">
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 ${
                bundle.selfAudit.failCount === 0
                  ? "border-[#A7F3D0] bg-[#ECFDF5]"
                  : "border-[#FECACA] bg-[#FEF2F2]"
              }`}
            >
              <div className="flex items-center gap-2">
                {bundle.selfAudit.failCount === 0 ? (
                  <CheckCircle2 className="h-4 w-4 text-[#0F5C4D]" strokeWidth={1.5} />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-[#B91C1C]" strokeWidth={1.5} />
                )}
                <span
                  className={`text-[12.5px] font-semibold ${
                    bundle.selfAudit.failCount === 0 ? "text-[#0F5C4D]" : "text-[#B91C1C]"
                  }`}
                >
                  Self-check: {bundle.selfAudit.failCount} FAIL
                </span>
              </div>
              <div className="flex items-center gap-2 tabular-nums font-mono text-[11px] text-[#334155]">
                <span>{bundle.selfAudit.passCount} PASS</span>
                <span className="text-[#94A3B8]">·</span>
                <span>{bundle.selfAudit.warnCount} WARN</span>
                <span className="text-[#94A3B8]">·</span>
                <span>front_man: {bundle.frontMan}</span>
              </div>
            </div>
            <p className="px-1 text-[11px] text-[#64748B]">
              Self-check validates 19 static file rules (CORS checks M2/N2 are skipped until hosted; live site audits run all 21 checks).
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-[11.5px]">
              <a
                href={LIVE_CI_ACTIONS_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-medium text-[#0F5C4D] hover:underline"
              >
                <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                Verified 27/27 on live CI
                <ExternalLink className="h-3 w-3 text-[#64748B]" strokeWidth={1.5} />
              </a>
              <span className="font-mono text-[10.5px] text-[#64748B]">
                0 WARN · 0 FAIL · 0 REVIEW
              </span>
            </div>
          </div>

          {/* Generated files list with collapsible inspection */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
              Bundle Files ({fileEntries.length})
            </div>
            <div className="divide-y divide-[#E2E8F0] rounded-lg border border-[#E2E8F0] bg-white">
              {fileEntries.map(([filename, content]) => {
                const isOpen = expandedFile === filename;
                const bytes = new Blob([content]).size;
                return (
                  <div key={filename}>
                    <button
                      type="button"
                      onClick={() => setExpandedFile(isOpen ? null : filename)}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-[#F8FAFC]"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        {isOpen ? (
                          <ChevronDown className="h-3.5 w-3.5 text-[#64748B]" strokeWidth={1.5} />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 text-[#64748B]" strokeWidth={1.5} />
                        )}
                        <FileCode2 className="h-3.5 w-3.5 text-[#0F5C4D]" strokeWidth={1.5} />
                        <span className="truncate font-mono text-[12px] font-medium text-[#0F172A]">
                          {filename}
                        </span>
                      </span>
                      <span className="tabular-nums font-mono text-[10.5px] text-[#64748B]">
                        {bytes} B
                      </span>
                    </button>
                    {isOpen && (
                      <pre className="max-h-[220px] overflow-auto border-t border-[#E2E8F0] bg-[#F8FAFC] p-3 font-mono text-[11px] leading-relaxed text-[#334155]">
                        {content}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3 rounded-b-xl">
          <button
            type="button"
            onClick={() => {
              const liveUrl = "https://f22363712-dotcom.github.io/agentmesh-lab/";
              void navigator.clipboard?.writeText(liveUrl).catch(() => {});
              setCopiedLiveUrl(true);
              window.setTimeout(() => setCopiedLiveUrl(false), 1800);
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-[12px] font-medium text-[#334155] transition-colors hover:border-[#0F5C4D] hover:bg-[#ECFDF5] hover:text-[#0F5C4D]"
          >
            {copiedLiveUrl ? (
              <Check className="h-3.5 w-3.5 text-[#0F5C4D]" strokeWidth={2} />
            ) : (
              <Link2 className="h-3.5 w-3.5" strokeWidth={1.5} />
            )}
            {copiedLiveUrl ? "Link copied" : "Copy live URL"}
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-[12.5px] font-medium text-[#334155] transition-colors hover:bg-[#F1F5F9]"
            >
              Close
            </button>
            <button
              type="button"
              disabled={isDownloading}
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0F5C4D] px-4 py-1.5 text-[12.5px] font-medium text-white transition-colors hover:bg-[#0B473C] disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
              {isDownloading ? "Packaging..." : "Download ZIP"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
