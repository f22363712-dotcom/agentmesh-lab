import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Loader2,
  MinusCircle,
  RefreshCw,
  ScanSearch,
  XCircle,
} from "lucide-react";
import { getAuditFixRecipe } from "../core/auditFixSnippets";
import type { AuditCheckResult, AuditReport } from "../core/manifestAuditor";
import { formatMs, totalAuditLatencyMs } from "../types/workbench";

function formatCorsDisplay(cors: string | null | undefined): string {
  if (!cors) return "CORS None";
  if (cors.toLowerCase().includes("allowed")) return "CORS Allowed";
  if (cors.trim() === "*") return "CORS *";
  return `CORS ${cors}`;
}

type AuditFilter = "all" | "issues" | "manifest" | "network" | "security";

interface AuditLatencyTabProps {
  siteName: string;
  siteUrl: string;
  report: AuditReport | null;
  isAuditing: boolean;
  onRerunAudit: () => void;
  onAuditPolicySentinel: () => void;
}

const STATUS_SORT_ORDER: Record<AuditCheckResult["status"], number> = {
  FAIL: 0,
  WARN: 1,
  PASS: 2,
  SKIP: 3,
};

function matchesFilter(check: AuditCheckResult, filter: AuditFilter): boolean {
  switch (filter) {
    case "issues":
      return check.status === "FAIL" || check.status === "WARN";
    case "manifest":
      return check.code.startsWith("S") || check.code.startsWith("M") || check.code.startsWith("L");
    case "network":
      return check.code.startsWith("N") && check.code !== "N11";
    case "security":
      return (
        check.code === "S2" ||
        check.code === "M2" ||
        check.code === "N2" ||
        check.code === "N11" ||
        check.code === "F1"
      );
    default:
      return true;
  }
}

export function AuditLatencyTab({
  siteName,
  siteUrl,
  report,
  isAuditing,
  onRerunAudit,
  onAuditPolicySentinel,
}: AuditLatencyTabProps) {
  const [filter, setFilter] = useState<AuditFilter>("all");
  const [expandedCode, setExpandedCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const handleCopySnippet = (checkCode: string, snippet: string) => {
    void navigator.clipboard?.writeText(snippet).catch(() => {});
    setCopiedCode(checkCode);
    window.setTimeout(() => {
      setCopiedCode((prev) => (prev === checkCode ? null : prev));
    }, 1800);
  };

  // Issues-First auto-sort so WARN/FAIL always surface at the top of `All`
  const filteredChecks = useMemo(() => {
    if (!report) return [];
    const list = report.checks.filter((c) => matchesFilter(c, filter));
    if (filter === "all") {
      return [...list].sort(
        (a, b) => STATUS_SORT_ORDER[a.status] - STATUS_SORT_ORDER[b.status],
      );
    }
    return list;
  }, [report, filter]);

  if (!report && !isAuditing) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-[#0A0D13] p-6 text-center">
        <ScanSearch className="h-6 w-6 text-slate-600" strokeWidth={1.5} />
        <h3 className="mt-3 text-[13.5px] font-semibold text-slate-200">No audit loaded</h3>
        <p className="mt-1 max-w-[240px] text-[12px] text-slate-500">
          Select a peer or run a live MVP Profile 0.3 conformance check.
        </p>
        <button
          type="button"
          onClick={onAuditPolicySentinel}
          className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-emerald-500 px-4 py-1.5 text-[12px] font-semibold text-slate-950 shadow-[0_0_18px_-4px_rgba(16,185,129,0.55)] transition-colors hover:bg-emerald-400"
        >
          <ScanSearch className="h-3.5 w-3.5" strokeWidth={1.8} />
          Audit Policy Sentinel
        </button>
      </div>
    );
  }

  const totalMs = report ? totalAuditLatencyMs(report) : 0;
  const manifestMs = report?.metrics.manifestMs ?? 0;
  const linksMs = report?.metrics.linksMs ?? 0;
  const networkMs = report?.metrics.networkMs ?? 0;
  const totalChecks = report
    ? Math.max(1, report.passCount + report.warnCount + report.failCount)
    : 0;
  const sumWaterfallMs = Math.max(1, manifestMs + linksMs + networkMs);

  const verdictMeta = (() => {
    if (!report) return { word: "Checking", cls: "text-slate-400" };
    if (report.failCount > 0) return { word: "Blocked", cls: "text-rose-400" };
    if (report.warnCount > 0) return { word: "Warning", cls: "text-amber-400" };
    return { word: "Passed", cls: "text-emerald-400" };
  })();

  const waterfallSegments = [
    {
      label: "manifest",
      ms: manifestMs,
      barCls: "bg-emerald-400",
      dotCls: "bg-emerald-400",
    },
    {
      label: "links",
      ms: linksMs,
      barCls: "bg-sky-400",
      dotCls: "bg-sky-400",
    },
    {
      label: "network",
      ms: networkMs,
      barCls: "bg-teal-300",
      dotCls: "bg-teal-300",
    },
  ].filter((seg) => seg.ms > 0);

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0A0D13]">
      {/* Hero Metric Strip */}
      <div className="shrink-0 space-y-3 border-b border-white/[0.06] px-4 py-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="truncate text-[13.5px] font-semibold text-slate-100">
                {siteName || "Selected Site"}
              </h3>
              {isAuditing && report && (
                <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] text-emerald-400/90">
                  <Loader2 className="h-2.5 w-2.5 animate-spin" strokeWidth={2} />
                  Refreshing...
                </span>
              )}
            </div>
            <div className="mt-0.5 truncate font-mono text-[10.5px] text-[#8B95A5]">
              {siteUrl || report?.target}
            </div>
          </div>

          <button
            type="button"
            disabled={isAuditing}
            onClick={onRerunAudit}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:bg-emerald-500/20 hover:text-emerald-200 disabled:opacity-50"
          >
            {isAuditing ? (
              <Loader2 className="h-3 w-3 animate-spin" strokeWidth={1.5} />
            ) : (
              <RefreshCw className="h-3 w-3" strokeWidth={1.5} />
            )}
            Re-run
          </button>
        </div>

        {report && (
          <>
            <div className="flex items-baseline justify-between gap-3">
              <div className="flex items-baseline gap-2.5">
                <span className="hero-num text-[32px] font-semibold leading-none text-slate-50">
                  {report.passCount}
                  <span className="text-slate-600">/{totalChecks}</span>
                </span>
                <span className={`font-instrument text-[26px] leading-none ${verdictMeta.cls}`}>
                  {verdictMeta.word}
                </span>
              </div>
              <div className="text-right font-mono tabular-nums">
                <div className="text-[12px] text-slate-200">
                  {formatMs(totalMs)} total
                </div>
                <div className="text-[9.5px] uppercase tracking-[0.08em] text-[#8B95A5]">
                  {formatCorsDisplay(report.metrics.manifestCors)}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] tabular-nums">
              <div className="flex items-center gap-2.5">
                <span className="text-emerald-400">{report.passCount} PASS</span>
                <span className="text-[#8B95A5]">·</span>
                <span className={report.warnCount > 0 ? "text-amber-400" : "text-[#8B95A5]"}>
                  {report.warnCount} WARN
                </span>
                <span className="text-[#8B95A5]">·</span>
                <span className={report.failCount > 0 ? "text-rose-400" : "text-[#8B95A5]"}>
                  {report.failCount} FAIL
                </span>
              </div>
              <span className="rounded border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 text-[9px] uppercase tracking-[0.06em] text-[#8B95A5]">
                21 Browser Live
              </span>
            </div>

            {/* Single sleek 8px Stacked Waterfall Bar */}
            {waterfallSegments.length > 0 && (
              <div className="space-y-2 pt-0.5">
                <div
                  className="flex h-[8px] w-full overflow-hidden rounded-full bg-white/[0.06]"
                  role="img"
                  aria-label={`Latency waterfall: manifest ${formatMs(manifestMs)}, links ${formatMs(linksMs)}, network ${formatMs(networkMs)}`}
                >
                  {waterfallSegments.map((seg, idx) => (
                    <div
                      key={seg.label}
                      title={`${seg.label}: ${formatMs(seg.ms)}`}
                      className={`h-full transition-all duration-500 ${seg.barCls} ${
                        idx > 0 ? "border-l border-[#0A0D13]" : ""
                      }`}
                      style={{
                        width: `${Math.max(4, (seg.ms / sumWaterfallMs) * 100)}%`,
                      }}
                    />
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 font-mono text-[10px] tabular-nums">
                  {waterfallSegments.map((seg) => (
                    <span key={seg.label} className="inline-flex items-center gap-1.5 text-slate-300">
                      <span
                        aria-hidden="true"
                        className={`h-1.5 w-1.5 rounded-full ${seg.dotCls}`}
                      />
                      <span className="text-[#8B95A5]">{seg.label}</span>
                      <span>{formatMs(seg.ms)}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Minimalist underline filter tabs */}
      <div className="flex shrink-0 items-center gap-4 overflow-x-auto border-b border-white/[0.06] px-4">
        {(
          [
            ["all", "All"],
            ["issues", "Issues"],
            ["manifest", "Manifest"],
            ["network", "Network"],
            ["security", "Security"],
          ] as Array<[AuditFilter, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={`relative shrink-0 py-2.5 text-[11px] font-medium transition-colors ${
              filter === id ? "text-slate-100" : "text-[#8B95A5] hover:text-slate-200"
            }`}
          >
            {label}
            {filter === id && (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-[1.5px] bg-emerald-400"
              />
            )}
          </button>
        ))}
      </div>

      {/* Borderless hairline check rows (Issues-First sorted with amber/rose left rails) */}
      <div className="relative min-h-0 flex-1">
        <div className="h-full divide-y divide-white/[0.045] overflow-y-auto pb-12">
          {isAuditing && !report && (
            <div className="flex items-center justify-center gap-2 py-10 text-[12px] text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-400" strokeWidth={1.5} />
              Running live conformance checks...
            </div>
          )}

          {filteredChecks.length === 0 && report && (
            <div className="px-4 py-10 text-center text-[12px] text-slate-500">
              No checks match the selected filter.
            </div>
          )}

          {filteredChecks.map((check) => {
            const isOpen = expandedCode === check.code;
            const icon =
              check.status === "PASS" ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" strokeWidth={1.5} />
              ) : check.status === "WARN" ? (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" strokeWidth={1.5} />
              ) : check.status === "FAIL" ? (
                <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" strokeWidth={1.5} />
              ) : (
                <MinusCircle className="h-3.5 w-3.5 shrink-0 text-slate-600" strokeWidth={1.5} />
              );

            const railCls =
              check.status === "FAIL"
                ? "border-l-2 border-l-rose-500 bg-rose-500/[0.04]"
                : check.status === "WARN"
                  ? "border-l-2 border-l-amber-400 bg-amber-500/[0.035]"
                  : "border-l-2 border-l-transparent";

            return (
              <div
                key={check.code}
                className={`transition-colors hover:bg-white/[0.025] ${railCls}`}
              >
                <button
                  type="button"
                  onClick={() => setExpandedCode(isOpen ? null : check.code)}
                  className="flex w-full items-start gap-2 px-3.5 py-2.5 text-left"
                >
                  <span className="mt-0.5 text-[#8B95A5]">
                    {isOpen ? (
                      <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.5} />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                    )}
                  </span>
                  <span className="mt-0.5">{icon}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-medium text-slate-200">
                        {check.code} · {check.id}
                      </span>
                      <span className="shrink-0 font-mono text-[9.5px] uppercase tracking-[0.06em] text-[#94A3B8]">
                        {check.spec}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11.5px] leading-snug text-slate-300">
                      {check.summary}
                    </div>
                  </div>
                </button>

                {isOpen && (() => {
                  const fixRecipe =
                    check.status === "FAIL" || check.status === "WARN"
                      ? getAuditFixRecipe(check.code, siteUrl || report?.target)
                      : null;
                  const isCopied = copiedCode === check.code;
                  return (
                    <div className="ml-3 space-y-2 border-l border-white/[0.08] pb-3 pl-2.5 pr-3 text-[11px] sm:ml-10 sm:pl-4 sm:pr-4">
                      <div className="break-all font-mono text-slate-300">
                        <span className="text-[#94A3B8]">evidence: </span>
                        <span className="text-slate-200">{check.evidence}</span>
                      </div>
                      {check.fixHint && (
                        <div className="rounded bg-amber-500/[0.08] px-2.5 py-1.5 text-amber-200/90">
                          <span className="font-semibold text-amber-300">Fix: </span>
                          {check.fixHint}
                        </div>
                      )}
                      {fixRecipe && (
                        <div className="obsidian-well overflow-hidden rounded-lg">
                          <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] bg-white/[0.025] px-2.5 py-1.5">
                            <span className="min-w-0 truncate font-mono text-[10px] text-slate-300">
                              {fixRecipe.fileName}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopySnippet(check.code, fixRecipe.snippet)}
                              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/[0.07] px-2 py-0.5 font-mono text-[10px] font-medium text-slate-200 transition-colors hover:bg-emerald-500/20 hover:text-emerald-200"
                            >
                              {isCopied ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-400" strokeWidth={2} />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" strokeWidth={1.6} />
                                  Copy fix
                                </>
                              )}
                            </button>
                          </div>
                          <pre className="max-h-[180px] overflow-x-auto overflow-y-auto px-2.5 py-2 font-mono text-[10px] leading-relaxed text-emerald-100/90">
                            {fixRecipe.snippet}
                          </pre>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            );
          })}
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-[#0A0D13] to-transparent"
        />
      </div>
    </div>
  );
}
