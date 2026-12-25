import { useMemo } from "react";
import { ArrowRight, GitCompare, Play, ShieldAlert } from "lucide-react";
import { computeTraceDiff, type RunSnapshot } from "../core/traceDiff";

interface TracesDiffTabProps {
  traces: readonly RunSnapshot[];
  runAId: string;
  runBId: string;
  onSelectRunA: (id: string) => void;
  onSelectRunB: (id: string) => void;
  onRunBaseline: () => void;
  siteCount?: number;
}

function formatRunDuration(ms: number): string {
  if (ms >= 1000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.round(ms)}ms`;
}

function formatRunClock(iso: string): string {
  try {
    const d = new Date(iso);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
    }
  } catch {
    // ignore parse error
  }
  return "";
}

function formatCompactRunLabel(snapshot: RunSnapshot, runNumber: number): string {
  const clock = formatRunClock(snapshot.startedAt);
  const dur = formatRunDuration(snapshot.totalDurationMs);
  return clock ? `Run #${runNumber} · ${clock} · ${dur}` : `Run #${runNumber} · ${dur}`;
}

function formatStepStatus(status: string): string {
  if (status === "cancelled") return "denied";
  return status;
}

export function TracesDiffTab({
  traces,
  runAId,
  runBId,
  onSelectRunA,
  onSelectRunB,
  onRunBaseline,
  siteCount,
}: TracesDiffTabProps) {
  const effectiveA = useMemo(
    () => traces.find((t) => t.id === runAId) ?? traces[1] ?? traces[0] ?? null,
    [traces, runAId],
  );
  const effectiveB = useMemo(
    () => traces.find((t) => t.id === runBId) ?? traces[0] ?? null,
    [traces, runBId],
  );

  const diff = useMemo(() => {
    if (!effectiveA || !effectiveB) return null;
    return computeTraceDiff(effectiveA, effectiveB);
  }, [effectiveA, effectiveB]);

  if (traces.length < 2) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center">
        <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[#E2E8F0] bg-[#F8FAFC]">
          <GitCompare className="h-5 w-5 text-[#64748B]" strokeWidth={1.5} />
        </div>
        <h3 className="mt-3 text-[13.5px] font-semibold text-[#0F172A]">
          {traces.length === 0 ? "No execution traces yet" : "One more run needed to diff"}
        </h3>
        <p className="mt-1 max-w-[260px] text-[12px] text-[#475569]">
          {traces.length === 0
            ? "Run the pipeline to record a baseline snapshot, then compare future runs for latency and consent changes."
            : "You have 1 recorded run. Execute one more pipeline run to compare status transitions and latency deltas side-by-side."}
        </p>
        <button
          type="button"
          onClick={onRunBaseline}
          className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-[#0F5C4D] px-3.5 py-1.5 text-[12px] font-medium text-white transition-colors hover:bg-[#0B473C]"
        >
          <Play className="h-3.5 w-3.5 fill-current" strokeWidth={1.5} />
          {traces.length === 0 ? "Run Baseline" : "Run Comparison"}
        </button>
      </div>
    );
  }

  const changedNodesCount = diff ? diff.nodeDiffs.filter((n) => n.statusChanged).length : 0;
  const changedConsentCount = diff ? diff.consentDiffs.filter((c) => c.changed).length : 0;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Run selector dropdowns */}
      <div className="grid grid-cols-1 gap-2 border-b border-[#E2E8F0] bg-white p-3 sm:grid-cols-2">
        <label className="block min-w-0 space-y-1">
          <span className="text-[10.5px] font-semibold uppercase tracking-wide text-[#64748B]">
            Run A (Baseline)
          </span>
          <select
            value={effectiveA?.id ?? ""}
            onChange={(e) => onSelectRunA(e.target.value)}
            className="w-full rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-1 text-[11px] font-medium text-[#0F172A] tabular-nums focus:border-[#0F5C4D] focus:bg-white focus:outline-none"
          >
            {traces.map((t, idx) => (
              <option key={t.id} value={t.id}>
                {formatCompactRunLabel(t, traces.length - idx)}
              </option>
            ))}
          </select>
        </label>

        <label className="block min-w-0 space-y-1">
          <span className="text-[10.5px] font-semibold uppercase tracking-wide text-[#64748B]">
            Run B (Latest)
          </span>
          <select
            value={effectiveB?.id ?? ""}
            onChange={(e) => onSelectRunB(e.target.value)}
            className="w-full rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-1 text-[11px] font-medium text-[#0F172A] tabular-nums focus:border-[#0F5C4D] focus:bg-white focus:outline-none"
          >
            {traces.map((t, idx) => (
              <option key={t.id} value={t.id}>
                {formatCompactRunLabel(t, traces.length - idx)}
              </option>
            ))}
          </select>
        </label>
      </div>

      {diff && (
        <div className="relative flex-1 min-h-0">
        <div className="h-full overflow-y-auto p-3 pb-7 space-y-3">
          {/* KPI summary strip */}
          <div className="grid grid-cols-[1fr_0.92fr_1.28fr] gap-2">
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
                Duration Δ
              </div>
              <div
                className={`mt-1 tabular-nums font-mono text-[13px] font-semibold ${
                  diff.totalDurationDeltaMs <= 0 ? "text-[#0F5C4D]" : "text-[#B45309]"
                }`}
              >
                {diff.totalDurationDeltaMs > 0 ? "+" : ""}
                {diff.totalDurationDeltaMs} ms
              </div>
            </div>

            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
                Steps changed
              </div>
              <div className="mt-1 tabular-nums font-mono text-[13px] font-semibold text-[#0F172A]">
                {changedNodesCount} / {diff.nodeDiffs.length}
              </div>
            </div>

            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
                Consent Δ
              </div>
              <div className="mt-1 tabular-nums font-mono text-[13px] font-semibold text-[#0F172A]">
                {changedConsentCount} changed
              </div>
              <div className="mt-0.5 font-mono text-[9.5px] leading-tight text-[#64748B] whitespace-nowrap">
                {diff.consentDiffs.length > 0
                  ? `${diff.consentDiffs[0].decisionA} → ${diff.consentDiffs[0].decisionB}`
                  : "no gate triggered"}
              </div>
            </div>
          </div>

          {/* Per-node comparison rows */}
          <div className="space-y-1.5">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
                Pipeline Steps ({diff.nodeDiffs.length})
              </div>
              <div className="mt-0.5 text-[10.5px] text-[#64748B]">
                {typeof siteCount === "number"
                  ? `Internal execution steps for the ${siteCount}-site flow`
                  : "Internal execution steps for this flow"}
              </div>
            </div>
            <div className="divide-y divide-[#E2E8F0] rounded-lg border border-[#E2E8F0] bg-white">
              {diff.nodeDiffs.map((nd) => {
                const deltaCls =
                  nd.latencyDeltaMs < 0
                    ? "bg-[#ECFDF5] text-[#0F5C4D] border-[#A7F3D0]"
                    : nd.latencyDeltaMs > 0
                      ? "bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]"
                      : "bg-[#F8FAFC] text-[#64748B] border-[#E2E8F0]";
                return (
                  <div key={nd.nodeId} className="px-3 py-2 text-[11.5px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold text-[#0F172A]">{nd.label}</span>
                      <span
                        className={`tabular-nums rounded border px-1.5 py-0.5 font-mono text-[10.5px] font-medium ${deltaCls}`}
                      >
                        {nd.latencyDeltaMs > 0 ? "+" : ""}
                        {nd.latencyDeltaMs} ms
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[10.5px] text-[#475569]">
                      <span className="inline-flex items-center gap-1 font-mono">
                        <span>{formatStepStatus(nd.statusA)}</span>
                        <ArrowRight className="h-3 w-3 text-[#94A3B8]" strokeWidth={1.5} />
                        <span className={nd.statusChanged ? "font-semibold text-[#0F5C4D]" : ""}>
                          {formatStepStatus(nd.statusB)}
                        </span>
                      </span>
                      <span className="tabular-nums font-mono text-[#64748B]">
                        {nd.latencyAMs} → {nd.latencyBMs} ms
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Consent gate decisions */}
          {diff.consentDiffs.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
                Consent Gate Decisions
              </div>
              <div className="space-y-1">
                {diff.consentDiffs.map((cd) => (
                  <div
                    key={`${cd.actionName}-${cd.targetOrigin}`}
                    className="flex items-center justify-between gap-2 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-2 text-[11px]"
                  >
                    <span className="inline-flex min-w-0 items-center gap-1.5 font-mono text-[#0F172A]">
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#B45309]" strokeWidth={1.5} />
                      <span className="truncate">{cd.actionName}</span>
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[10.5px]">
                      <span className="text-[#64748B]">{cd.decisionA}</span>
                      <ArrowRight className="h-3 w-3 text-[#94A3B8]" strokeWidth={1.5} />
                      <span
                        className={
                          cd.decisionB === "approved"
                            ? "font-semibold text-[#0F5C4D]"
                            : "font-semibold text-[#B45309]"
                        }
                      >
                        {cd.decisionB}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Compact line-diff view of outputs */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
              Output Diff
            </div>
            <div className="max-h-[220px] overflow-auto rounded-lg border border-[#E2E8F0] bg-white font-mono text-[10.5px] leading-relaxed divide-y divide-[#F1F5F9]">
              {diff.outputDiff.map((line, idx) => {
                const cleanedText = line.text.replace(/^-\s+/, "");
                return (
                  <div
                    key={`${idx}-${line.kind}`}
                    className={`flex items-start gap-2 px-2 py-1 ${
                      line.kind === "added"
                        ? "bg-[#ECFDF5] text-[#065F46]"
                        : line.kind === "removed"
                          ? "bg-[#FEF2F2] text-[#991B1B]"
                          : "bg-white text-[#475569]"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`w-3 shrink-0 select-none text-center font-semibold ${
                        line.kind === "added"
                          ? "text-[#0F5C4D]"
                          : line.kind === "removed"
                            ? "text-[#B91C1C]"
                            : "text-[#CBD5E1]"
                      }`}
                    >
                      {line.kind === "added" ? "+" : line.kind === "removed" ? "−" : "·"}
                    </span>
                    <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
                      {cleanedText}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-gradient-to-t from-white to-transparent"
        />
        </div>
      )}
    </div>
  );
}
