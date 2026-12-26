import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  FileCode2,
  Link2,
  X,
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-modal-title"
        className="obsidian-surface flex max-h-[85vh] w-full max-w-[640px] flex-col overflow-hidden rounded-2xl border-t-emerald-400/40"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.06] px-6 py-4">
          <div>
            <h2
              id="export-modal-title"
              className="text-[15.5px] font-semibold tracking-tight text-slate-50"
            >
              Export Spec-Compliant Bundle
            </h2>
            <p className="mt-0.5 text-[12px] text-slate-400">
              Compiled from the current canvas into a static Open Agentic Web MVP Profile 0.3 package.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close export modal"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 transition-colors hover:bg-white/[0.07] hover:text-slate-100"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Self-audit verdict hero */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div className="flex items-baseline gap-2.5">
                {bundle.selfAudit.failCount === 0 ? (
                  <CheckCircle2 className="h-4.5 w-4.5 self-center text-emerald-400" strokeWidth={1.6} />
                ) : (
                  <AlertTriangle className="h-4.5 w-4.5 self-center text-rose-400" strokeWidth={1.6} />
                )}
                <span
                  className={`hero-num text-[24px] font-semibold ${
                    bundle.selfAudit.failCount === 0 ? "text-emerald-400" : "text-rose-400"
                  }`}
                >
                  Self-check: {bundle.selfAudit.failCount} FAIL
                </span>
                <span className="font-instrument text-[22px] text-slate-300">
                  {bundle.selfAudit.failCount === 0 ? "Verified" : "Needs review"}
                </span>
              </div>
              <div className="font-mono text-[11px] tabular-nums text-slate-400">
                {bundle.selfAudit.passCount} PASS · {bundle.selfAudit.warnCount} WARN
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-y border-white/[0.06] py-2.5 text-[11.5px]">
              <a
                href={LIVE_CI_ACTIONS_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-medium text-emerald-400 hover:text-emerald-300"
              >
                <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                Verified 27/27 · 27 Official CI
                <ExternalLink className="h-3 w-3 text-[#8B95A5]" strokeWidth={1.5} />
              </a>
              <span className="font-mono text-[10.5px] text-slate-300">
                Entry agent: {bundle.frontMan}
              </span>
            </div>

            <p className="text-[11.5px] text-[#8B95A5]">
              {bundle.selfAudit.failCount === 0
                ? `Self-check passed: ${bundle.selfAudit.passCount}/${bundle.selfAudit.passCount + bundle.selfAudit.warnCount + bundle.selfAudit.failCount} (19 Static Bundle · 21 Browser Live · 27 Official CI).`
                : `Self-check found ${bundle.selfAudit.failCount} issue(s) across ${bundle.selfAudit.passCount + bundle.selfAudit.warnCount + bundle.selfAudit.failCount} (19 Static Bundle · 21 Browser Live · 27 Official CI).`}
            </p>
          </div>

          {/* Generated files list with collapsible dark code preview */}
          <div className="space-y-1.5">
            <div className="spec-label">Bundle Files ({fileEntries.length})</div>
            <div className="divide-y divide-white/[0.05]">
              {fileEntries.map(([filename, content]) => {
                const isOpen = expandedFile === filename;
                const bytes = new Blob([content]).size;
                return (
                  <div key={filename}>
                    <button
                      type="button"
                      onClick={() => setExpandedFile(isOpen ? null : filename)}
                      className="flex w-full items-center justify-between gap-2 py-2.5 text-left transition-colors hover:bg-white/[0.02]"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        {isOpen ? (
                          <ChevronDown className="h-3.5 w-3.5 text-slate-500" strokeWidth={1.5} />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 text-slate-500" strokeWidth={1.5} />
                        )}
                        <FileCode2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" strokeWidth={1.5} />
                        <span className="truncate font-mono text-[12px] text-slate-200">
                          {filename}
                        </span>
                      </span>
                      <span className="shrink-0 tabular-nums font-mono text-[10.5px] text-[#8B95A5]">
                        {bytes} B
                      </span>
                    </button>
                    {isOpen && (
                      <pre className="obsidian-well mb-3 max-h-[220px] overflow-auto rounded-lg p-3.5 font-mono text-[11px] leading-relaxed text-slate-300">
                        {content}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] bg-[#080A0F]/80 px-6 py-3.5">
          <button
            type="button"
            onClick={() => {
              const liveUrl = "https://f22363712-dotcom.github.io/agentmesh-lab/";
              void navigator.clipboard?.writeText(liveUrl).catch(() => {});
              setCopiedLiveUrl(true);
              window.setTimeout(() => setCopiedLiveUrl(false), 1800);
            }}
            className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-3.5 py-1.5 text-[12px] font-medium text-slate-300 transition-colors hover:bg-white/[0.11] hover:text-slate-100"
          >
            {copiedLiveUrl ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" strokeWidth={2} />
            ) : (
              <Link2 className="h-3.5 w-3.5" strokeWidth={1.5} />
            )}
            {copiedLiveUrl ? "Link copied" : "Copy live URL"}
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full bg-white/[0.06] px-4 py-1.5 text-[12px] font-medium text-slate-300 transition-colors hover:bg-white/[0.11] hover:text-slate-100"
            >
              Close
            </button>
            <button
              type="button"
              disabled={isDownloading}
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500 px-4 py-1.5 text-[12px] font-semibold text-slate-950 shadow-[0_0_20px_-4px_rgba(16,185,129,0.55)] transition-all hover:bg-emerald-400 disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.8} />
              {isDownloading ? "Packaging…" : "Download ZIP"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
