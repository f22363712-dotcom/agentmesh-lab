import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  MinusCircle,
  RefreshCw,
  ScanSearch,
  XCircle,
} from "lucide-react";
import type { AuditCheckResult, AuditReport } from "../core/manifestAuditor";
import { totalAuditLatencyMs } from "../types/workbench";

type AuditFilter = "all" | "issues" | "manifest" | "network" | "security";

interface AuditLatencyTabProps {
  siteName: string;
  siteUrl: string;
  report: AuditReport | null;
  isAuditing: boolean;
  onRerunAudit: () => void;
  onAuditPolicySentinel: () => void;
}

function matchesFilter(check: AuditCheckResult, filter: AuditFilter): boolean {
  switch (filter) {
    case "issues":
      return check.status === "FAIL" || check.status === "WARN";
    case "manifest":
      return check.code.startsWith("S") || check.code.startsWith("M") || check.code.startsWith("L");
    case "network":
      return check.code.startsWith("N") && check.code !== "N11";
    case "security":
      return check.code === "S2" || check.code === "M2" || check.code === "N2" || check.code === "N11" || check.code === "F1";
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

  if (!report && !isAuditing) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center">
        <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[#E2E8F0] bg-[#F8FAFC]">
          <ScanSearch className="h-5 w-5 text-[#64748B]" strokeWidth={1.5} />
        </div>
        <h3 className="mt-3 text-[13.5px] font-semibold text-[#0F172A]">No audit loaded yet</h3>
        <p className="mt-1 max-w-[260px] text-[12px] text-[#475569]">
          Select a peer or run a live MVP Profile 0.3 conformance check to inspect manifest, CORS, and latency.
        </p>
        <button
          type="button"
          onClick={onAuditPolicySentinel}
          className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-[#0F5C4D] px-3.5 py-1.5 text-[12px] font-medium text-white transition-colors hover:bg-[#0B473C]"
        >
          <ScanSearch className="h-3.5 w-3.5" strokeWidth={1.5} />
          Audit Policy Sentinel
        </button>
      </div>
    );
  }

  const totalMs = report ? totalAuditLatencyMs(report) : 0;
  const manifestMs = report?.metrics.manifestMs ?? 0;
  const linksMs = report?.metrics.linksMs ?? 0;
  const networkMs = report?.metrics.networkMs ?? 0;
  const maxBar = Math.max(1, manifestMs, linksMs, networkMs);
  const filteredChecks = report ? report.checks.filter((c) => matchesFilter(c, filter)) : [];

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Header summary */}
      <div className="border-b border-[#E2E8F0] bg-white p-3 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="truncate text-[13.5px] font-semibold text-[#0F172A]">
                {siteName || "Selected Site"}
              </h3>
              {report && (
                <span
                  className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                    report.verdict === "PASS"
                      ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#0F5C4D]"
                      : "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]"
                  }`}
                >
                  {report.verdict}
                </span>
              )}
              {isAuditing && report && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-0.5 text-[10px] font-medium text-[#475569]">
                  <Loader2 className="h-2.5 w-2.5 animate-spin text-[#0F5C4D]" strokeWidth={2} />
                  Refreshing...
                </span>
              )}
            </div>
            <div className="mt-0.5 truncate font-mono text-[10.5px] text-[#64748B]">
              {siteUrl || report?.target}
            </div>
          </div>

          <button
            type="button"
            disabled={isAuditing}
            onClick={onRerunAudit}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-medium text-[#0F172A] transition-colors hover:border-[#0F5C4D] hover:bg-[#ECFDF5] hover:text-[#0F5C4D] disabled:opacity-50"
          >
            {isAuditing ? (
              <Loader2 className="h-3 w-3 animate-spin" strokeWidth={1.5} />
            ) : (
              <RefreshCw className="h-3 w-3" strokeWidth={1.5} />
            )}
            Re-run Audit
          </button>
        </div>

        {report && (
          <>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="tabular-nums rounded border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 font-mono font-medium text-[#0F5C4D]">
                {report.passCount} PASS
              </span>
              <span className="tabular-nums rounded border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 font-mono font-medium text-[#B45309]">
                {report.warnCount} WARN
              </span>
              <span className="tabular-nums rounded border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 font-mono font-medium text-[#B91C1C]">
                {report.failCount} FAIL
              </span>
              <span className="tabular-nums rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 font-mono text-[#334155]">
                {totalMs} ms total
              </span>
              <span className="rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 font-mono text-[#475569]">
                CORS: {report.metrics.manifestCors ?? "none"}
              </span>
            </div>

            {/* Latency breakdown bars */}
            <div className="space-y-1.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
              {[
                { label: "manifest", ms: manifestMs, color: "bg-[#0F5C4D]" },
                { label: "links", ms: linksMs, color: "bg-[#334155]" },
                { label: "network", ms: networkMs, color: "bg-[#0F766E]" },
              ].map((bar) => (
                <div key={bar.label} className="grid grid-cols-[58px_1fr_52px] items-center gap-2 text-[11px]">
                  <span className="font-mono text-[#475569]">{bar.label}</span>
                  <div className="h-2 overflow-hidden rounded-full bg-[#E2E8F0]">
                    <div
                      className={`h-full rounded-full transition-all ${bar.color}`}
                      style={{
                        width: bar.ms > 0 ? `${Math.max(4, Math.round((bar.ms / maxBar) * 100))}%` : "0%",
                        opacity: bar.ms > 0 ? 1 : 0,
                      }}
                    />
                  </div>
                  <span className="tabular-nums text-right font-mono text-[#0F172A]">
                    {bar.ms} ms
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Filter pills */}
      <div className="flex flex-wrap gap-1 border-b border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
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
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
              filter === id
                ? "border-[#0F5C4D] bg-[#0F5C4D] text-white"
                : "border-[#CBD5E1] bg-white text-[#475569] hover:text-[#0F172A]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Check list */}
      <div className="relative flex-1 min-h-0">
      <div className="h-full overflow-y-auto p-3 pb-7 space-y-1.5">
        {isAuditing && !report && (
          <div className="flex items-center justify-center gap-2 py-8 text-[12px] text-[#475569]">
            <Loader2 className="h-4 w-4 animate-spin text-[#0F5C4D]" strokeWidth={1.5} />
            Running live conformance checks...
          </div>
        )}

        {filteredChecks.length === 0 && report && (
          <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-center text-[12px] text-[#64748B]">
            No checks match the selected filter.
          </div>
        )}

        {filteredChecks.map((check) => {
          const isOpen = expandedCode === check.code;
          const icon =
            check.status === "PASS" ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#0F5C4D]" strokeWidth={1.5} />
            ) : check.status === "WARN" ? (
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#B45309]" strokeWidth={1.5} />
            ) : check.status === "FAIL" ? (
              <XCircle className="h-3.5 w-3.5 shrink-0 text-[#B91C1C]" strokeWidth={1.5} />
            ) : (
              <MinusCircle className="h-3.5 w-3.5 shrink-0 text-[#64748B]" strokeWidth={1.5} />
            );

          return (
            <div
              key={check.code}
              className="rounded-md border border-[#E2E8F0] bg-white transition-colors hover:border-[#CBD5E1]"
            >
              <button
                type="button"
                onClick={() => setExpandedCode(isOpen ? null : check.code)}
                className="flex w-full items-start gap-2 px-2.5 py-2 text-left"
              >
                <span className="mt-0.5 text-[#64748B]">
                  {isOpen ? (
                    <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.5} />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                  )}
                </span>
                {icon}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-[#0F172A]">
                      {check.code} · {check.id}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-[#64748B]">
                      {check.spec}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11.5px] leading-snug text-[#475569]">
                    {check.summary}
                  </div>
                </div>
              </button>

              {isOpen && (
                <div className="space-y-1.5 border-t border-[#F1F5F9] bg-[#F8FAFC] px-3 py-2 text-[11px]">
                  <div className="break-all font-mono text-[#334155]">
                    <span className="font-semibold text-[#0F172A]">Evidence:</span> {check.evidence}
                  </div>
                  {check.fixHint && (
                    <div className="rounded border border-[#FDE68A] bg-[#FFFBEB] px-2 py-1 text-[#92400E]">
                      <span className="font-semibold">Fix tip:</span> {check.fixHint}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-gradient-to-t from-white to-transparent"
      />
      </div>
    </div>
  );
}
