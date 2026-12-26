import { useMemo, useState } from "react";
import { ArrowRight, ChevronDown, ChevronRight, GitCompare, Play, ShieldAlert, Trash2 } from "lucide-react";
import { computeTraceDiff, MAX_STORED_TRACES, type RunSnapshot } from "../core/traceDiff";
import { formatMs } from "../types/workbench";

const INTERNAL_STAGE_IDS = new Set([
  "spec_auditor",
  "composer_planner",
  "regression_analyst",
]);

interface TracesDiffTabProps {
  traces: readonly RunSnapshot[];
  runAId: string;
  runBId: string;
  onSelectRunA: (id: string) => void;
  onSelectRunB: (id: string) => void;
  onRunBaseline: () => void;
  onClearTraces?: () => void;
  onHighlightNode?: (nodeId: string | null) => void;
  canvasNodeIds?: ReadonlySet<string>;
  siteCount?: number;
}

function formatCompactRunLabel(snapshot: RunSnapshot, runNumber: number): string {
  const durMs = snapshot.machineDurationMs ?? snapshot.totalDurationMs;
  const dur = durMs >= 1000 ? `${(durMs / 1000).toFixed(1)}s` : `${Math.round(durMs)}ms`;
  const scopeTag =
    snapshot.presetLabel ??
    (snapshot.isCanary ? "Canary" : snapshot.mode === "byok" ? "BYOK" : "Mesh");
  const outcomeTag =
    snapshot.consentOutcome === "approved"
      ? "Approved"
      : snapshot.consentOutcome === "denied"
        ? "Denied"
        : snapshot.consentOutcome === "none"
          ? "Done"
          : snapshot.status === "cancelled"
            ? "Denied"
            : snapshot.status === "error"
              ? "Error"
              : "OK";
  return `#${runNumber} · ${scopeTag} · ${outcomeTag} · ${dur}`;
}

function formatStepStatus(status: string): string {
  if (status === "cancelled") return "denied";
  return status;
}

function formatWaitSec(ms: number): string {
  return `${(Math.max(0, ms) / 1000).toFixed(1)}s`;
}

export function TracesDiffTab({
  traces,
  runAId,
  runBId,
  onSelectRunA,
  onSelectRunB,
  onRunBaseline,
  onClearTraces,
  onHighlightNode,
  canvasNodeIds,
  siteCount,
}: TracesDiffTabProps) {
  const [showInternalStages, setShowInternalStages] = useState(false);
  const [showRawOutputDiff, setShowRawOutputDiff] = useState(false);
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

  const canvasSteps = useMemo(
    () => (diff ? diff.nodeDiffs.filter((n) => !INTERNAL_STAGE_IDS.has(n.nodeId)) : []),
    [diff],
  );
  const internalSteps = useMemo(
    () => (diff ? diff.nodeDiffs.filter((n) => INTERNAL_STAGE_IDS.has(n.nodeId)) : []),
    [diff],
  );
  const changedNodesCount = canvasSteps.filter((n) => n.statusChanged).length;
  const changedConsentCount = diff ? diff.consentDiffs.filter((c) => c.changed).length : 0;

  const plainEnglishSummary = useMemo(() => {
    if (!diff) return "";
    const parts: string[] = [];
    const topMover = [...canvasSteps].sort(
      (a, b) => Math.abs(b.latencyDeltaMs) - Math.abs(a.latencyDeltaMs),
    )[0];
    if (diff.statusChanged) {
      const lead =
        diff.statusB === "completed"
          ? `Run B completed while baseline Run A exited early (${formatStepStatus(diff.statusA)})`
          : `Run B exited early (${formatStepStatus(diff.statusB)}) while Run A was ${formatStepStatus(diff.statusA)}`;
      parts.push(`${lead}; machine latency delta reflects different execution depth.`);
    } else if (diff.machineDurationDeltaMs === 0) {
      parts.push("Machine execution time was unchanged (0 ms delta).");
    } else {
      const absDelta = Math.abs(diff.machineDurationDeltaMs).toLocaleString("en-US");
      const direction = diff.machineDurationDeltaMs < 0 ? "faster" : "slower";
      const moverNote =
        topMover && Math.abs(topMover.latencyDeltaMs) >= 1
          ? ` (biggest shift: ${topMover.label} ${topMover.latencyDeltaMs > 0 ? "+" : ""}${formatMs(topMover.latencyDeltaMs)})`
          : "";
      parts.push(`Run B was ${absDelta} ms ${direction} in machine time${moverNote}.`);
    }
    const changedGate = diff.consentDiffs.find((c) => c.changed);
    if (changedGate) {
      parts.push(
        `Approval gate changed from ${changedGate.decisionA} → ${changedGate.decisionB}.`,
      );
    }
    return parts.join(" ");
  }, [canvasSteps, diff]);

  const rawDiffCounts = useMemo(() => {
    if (!diff) return { added: 0, removed: 0 };
    let added = 0;
    let removed = 0;
    for (const line of diff.outputDiff) {
      if (line.kind === "added") added += 1;
      else if (line.kind === "removed") removed += 1;
    }
    return { added, removed };
  }, [diff]);

  if (traces.length < 2) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-[#0A0D13] p-6 text-center">
        <GitCompare className="h-6 w-6 text-slate-500" strokeWidth={1.5} />
        <h3 className="mt-3 text-[13.5px] font-semibold text-slate-200">
          {traces.length === 0 ? "No execution traces yet" : "One more run needed to diff"}
        </h3>
        <p className="mt-1 max-w-[250px] text-[12px] text-slate-400">
          {traces.length === 0
            ? "Run the pipeline to record a baseline snapshot, then compare latency and consent changes."
            : "Execute one more pipeline run to compare step transitions and latency deltas."}
        </p>
        <button
          type="button"
          onClick={onRunBaseline}
          className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-emerald-500 px-4 py-1.5 text-[12px] font-semibold text-slate-950 shadow-[0_0_18px_-4px_rgba(16,185,129,0.55)] transition-colors hover:bg-emerald-400"
        >
          <Play className="h-3 w-3 fill-current" strokeWidth={1.5} />
          {traces.length === 0 ? "Run Baseline" : "Run Comparison"}
        </button>
        {onClearTraces && traces.length > 0 && (
          <button
            type="button"
            onClick={onClearTraces}
            className="mt-2.5 inline-flex items-center gap-1 text-[11px] text-slate-400 transition-colors hover:text-rose-300"
          >
            <Trash2 className="h-3 w-3" strokeWidth={1.6} />
            Clear history ({traces.length} run)
          </button>
        )}
      </div>
    );
  }

  // Never paint "faster because denied/aborted" in emerald green.
  const isDifferentOutcome = Boolean(diff?.statusChanged);
  const durationDeltaColor = !diff
    ? "text-slate-200"
    : isDifferentOutcome
      ? "text-[#E2E8F0]"
      : diff.machineDurationDeltaMs === 0
        ? "text-slate-300"
        : diff.machineDurationDeltaMs < 0 && diff.statusB === "completed"
          ? "text-emerald-400"
          : "text-amber-400";

  const durationSubLabel = !diff
    ? ""
    : isDifferentOutcome
      ? diff.statusB === "completed"
        ? "(baseline exited early)"
        : diff.statusB === "cancelled"
          ? "(early exit: denied)"
          : `(status: ${formatStepStatus(diff.statusB)})`
      : diff.machineDurationDeltaMs === 0
        ? "unchanged (0 ms)"
        : diff.machineDurationDeltaMs < 0
          ? "same outcome · faster"
          : "same outcome · slower";

  const showHumanWait = Boolean(diff && (diff.humanWaitAMs > 0 || diff.humanWaitBMs > 0));

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0A0D13]">
      {/* Run history bar */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.05] px-4 py-1.5 font-mono text-[10px] text-[#8B95A5]">
        <span className="tabular-nums">
          History: {traces.length}/{MAX_STORED_TRACES} runs
        </span>
        {onClearTraces && traces.length > 0 && (
          <button
            type="button"
            onClick={onClearTraces}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-slate-400 transition-colors hover:bg-rose-500/12 hover:text-rose-300"
          >
            <Trash2 className="h-2.5 w-2.5" strokeWidth={1.6} />
            Clear history
          </button>
        )}
      </div>

      {/* Run selector dropdowns */}
      <div className="grid shrink-0 grid-cols-1 gap-2.5 border-b border-white/[0.06] px-4 py-3 sm:grid-cols-2">
        <label className="block min-w-0 space-y-1">
          <span className="spec-label block">Run A · Baseline</span>
          <select
            value={effectiveA?.id ?? ""}
            onChange={(e) => onSelectRunA(e.target.value)}
            className="obsidian-well w-full truncate rounded-lg py-1.5 pl-2 pr-7 font-mono text-[10.5px] text-slate-200 tabular-nums focus:border-emerald-500/40 focus:outline-none"
          >
            {traces.map((t, idx) => (
              <option key={t.id} value={t.id}>
                {formatCompactRunLabel(t, traces.length - idx)}
              </option>
            ))}
          </select>
        </label>

        <label className="block min-w-0 space-y-1">
          <span className="spec-label block">Run B · Latest</span>
          <select
            value={effectiveB?.id ?? ""}
            onChange={(e) => onSelectRunB(e.target.value)}
            className="obsidian-well w-full truncate rounded-lg py-1.5 pl-2 pr-7 font-mono text-[10.5px] text-slate-200 tabular-nums focus:border-emerald-500/40 focus:outline-none"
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
        <div className="relative min-h-0 flex-1">
          <div className="h-full space-y-5 overflow-y-auto px-4 py-4 pb-8">
            {/* Sharp 3-column unboxed KPI strip separated by vertical hairlines */}
            <div className="space-y-2 border-b border-white/[0.06] pb-3.5">
              <div className="grid grid-cols-[1.15fr_0.85fr_1.1fr] divide-x divide-white/[0.07]">
                <div className="pr-2.5">
                  <div className="spec-label">DURATION Δ</div>
                  <div
                    className={`mt-1.5 hero-num font-mono text-[15px] font-semibold ${durationDeltaColor}`}
                  >
                    {diff.machineDurationDeltaMs > 0 ? "+" : ""}
                    {formatMs(diff.machineDurationDeltaMs)}
                  </div>
                  <div className="mt-0.5 font-mono text-[9.5px] leading-tight text-[#8B95A5]">
                    Machine Δ
                  </div>
                </div>

                <div className="px-2.5">
                  <div className="spec-label">STEPS Δ</div>
                  <div className="mt-1.5 hero-num font-mono text-[15px] font-semibold text-slate-100">
                    {changedNodesCount}
                    <span className="text-[#8B95A5]">/{canvasSteps.length}</span>
                  </div>
                  <div className="mt-0.5 font-mono text-[9.5px] text-[#8B95A5]">changed</div>
                </div>

                <div className="pl-2.5">
                  <div className="spec-label">CONSENT Δ</div>
                  <div className="mt-1.5 hero-num font-mono text-[15px] font-semibold text-slate-100">
                    {diff.consentDiffs.length === 0 ? (
                      <span className="text-[#94A3B8]">—</span>
                    ) : (
                      <>
                        {changedConsentCount}
                        <span className="text-[#94A3B8]">/{diff.consentDiffs.length}</span>
                        <span className="ml-1 text-[10.5px] font-normal text-slate-300">
                          changed
                        </span>
                      </>
                    )}
                  </div>
                  <div className="mt-0.5 font-mono text-[9.5px] leading-tight text-[#94A3B8] whitespace-nowrap">
                    {diff.consentDiffs.length > 0
                      ? `${diff.consentDiffs[0].decisionA} → ${diff.consentDiffs[0].decisionB}`
                      : "no gates"}
                  </div>
                </div>
              </div>

              {(showHumanWait || durationSubLabel) && (
                <div className="font-mono text-[9.5px] leading-tight text-[#8B95A5]">
                  {showHumanWait
                    ? `Human wait: ${formatWaitSec(diff.humanWaitAMs)} → ${formatWaitSec(diff.humanWaitBMs)} ${durationSubLabel}`
                    : durationSubLabel}
                </div>
              )}
            </div>

            {/* Plain-English Diff Summary */}
            {plainEnglishSummary && (
              <div className="border-l-2 border-emerald-400/55 pl-3 text-[11.5px] leading-relaxed text-slate-200">
                {plainEnglishSummary}
              </div>
            )}

            {/* Canvas site comparison rows (internal engine stages hidden by default) */}
            <div className="space-y-2">
              <div>
                <div className="spec-label">Canvas Sites ({canvasSteps.length})</div>
                <div className="mt-1 text-[11px] text-[#8B95A5]">
                  {typeof siteCount === "number"
                    ? `Active nodes across the ${siteCount}-site canvas topology`
                    : "Active site nodes in this execution flow"}
                </div>
              </div>
              <div className="divide-y divide-white/[0.045]">
                {canvasSteps.map((nd) => {
                  const isCanvasMatch = canvasNodeIds?.has(nd.nodeId) ?? false;
                  const deltaColor = nd.statusChanged
                    ? "text-[#E2E8F0]"
                    : nd.latencyDeltaMs < 0
                      ? "text-emerald-400"
                      : nd.latencyDeltaMs > 0
                        ? "text-amber-400"
                        : "text-[#8B95A5]";
                  return (
                    <div
                      key={nd.nodeId}
                      onMouseEnter={() => isCanvasMatch && onHighlightNode?.(nd.nodeId)}
                      onMouseLeave={() => onHighlightNode?.(null)}
                      className="rounded px-1 -mx-1 py-2.5 text-[11.5px] transition-colors hover:bg-white/[0.025]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate font-medium text-slate-200">{nd.label}</span>
                          <span
                            className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[9px] leading-none ${
                              isCanvasMatch
                                ? "border-emerald-400/25 bg-emerald-500/10 text-emerald-300"
                                : "border-white/[0.08] bg-white/[0.03] text-[#8B95A5]"
                            }`}
                          >
                            @{nd.nodeId}
                          </span>
                        </div>
                        <span className={`shrink-0 tabular-nums font-mono text-[10.5px] ${deltaColor}`}>
                          {nd.latencyDeltaMs > 0 ? "+" : ""}
                          {formatMs(nd.latencyDeltaMs)}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-[#8B95A5]">
                        <span className="inline-flex items-center gap-1">
                          <span>{formatStepStatus(nd.statusA)}</span>
                          <ArrowRight className="h-2.5 w-2.5 text-[#8B95A5]" strokeWidth={1.5} />
                          <span
                            className={
                              nd.statusChanged
                                ? nd.statusB === "cancelled" || nd.statusB === "error"
                                  ? "font-semibold text-rose-400"
                                  : nd.statusB === "skipped"
                                    ? "font-semibold text-slate-300"
                                    : "font-semibold text-emerald-400"
                                : "text-slate-300"
                            }
                          >
                            {formatStepStatus(nd.statusB)}
                          </span>
                        </span>
                        <span className="tabular-nums">
                          {formatMs(nd.latencyAMs)} → {formatMs(nd.latencyBMs)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {internalSteps.length > 0 && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setShowInternalStages((v) => !v)}
                    className="inline-flex items-center gap-1 font-mono text-[10px] text-[#94A3B8] transition-colors hover:text-slate-100"
                  >
                    {showInternalStages ? (
                      <ChevronDown className="h-3 w-3" strokeWidth={1.6} />
                    ) : (
                      <ChevronRight className="h-3 w-3" strokeWidth={1.6} />
                    )}
                    {showInternalStages
                      ? `Hide ${internalSteps.length} internal engine stages`
                      : `Show ${internalSteps.length} internal engine stages`}
                  </button>
                  {showInternalStages && (
                    <div className="mt-2 divide-y divide-white/[0.045] border-l border-white/[0.08] pl-3">
                      {internalSteps.map((nd) => (
                        <div key={nd.nodeId} className="py-1.5 text-[10.5px]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-mono text-slate-300">
                              {nd.label}{" "}
                              <span className="text-[#8B95A5]">@{nd.nodeId}</span>
                            </span>
                            <span className="shrink-0 tabular-nums font-mono text-[10px] text-[#8B95A5]">
                              {formatMs(nd.latencyAMs)} → {formatMs(nd.latencyBMs)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Consent gate decisions */}
            {diff.consentDiffs.length > 0 && (
              <div className="space-y-2">
                <div className="spec-label">Consent Gate Decisions</div>
                <div className="divide-y divide-white/[0.045]">
                  {diff.consentDiffs.map((cd) => (
                    <div
                      key={`${cd.actionName}-${cd.targetOrigin}`}
                      className="flex items-center justify-between gap-2 py-2 text-[11px]"
                    >
                      <span className="inline-flex min-w-0 items-center gap-1.5 font-mono text-slate-300">
                        <ShieldAlert
                          className="h-3.5 w-3.5 shrink-0 text-amber-400"
                          strokeWidth={1.5}
                        />
                        <span className="truncate">{cd.actionName}</span>
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px]">
                        <span className="text-slate-500">{cd.decisionA}</span>
                        <ArrowRight className="h-2.5 w-2.5 text-slate-600" strokeWidth={1.5} />
                        <span
                          className={
                            cd.decisionB === "approved"
                              ? "font-semibold text-emerald-400"
                              : cd.decisionB === "missing"
                                ? "text-[#94A3B8]"
                                : "font-semibold text-rose-400"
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

            {/* Collapsible Raw Output Diff drawer (collapsed by default for readability) */}
            <div className="space-y-2 border-t border-white/[0.05] pt-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="spec-label">Raw Output Diff</span>
                  <span className="font-mono text-[9.5px] tabular-nums text-[#8B95A5]">
                    <span className="text-emerald-400">+{rawDiffCounts.added}</span>
                    {" / "}
                    <span className="text-rose-400">−{rawDiffCounts.removed}</span> lines
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowRawOutputDiff((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-full bg-white/[0.05] px-2.5 py-0.5 font-mono text-[10px] text-slate-300 transition-colors hover:bg-white/[0.1] hover:text-slate-100"
                >
                  {showRawOutputDiff ? "Hide" : "Expand"}
                </button>
              </div>
              {showRawOutputDiff && (
                <div className="obsidian-well max-h-[240px] overflow-auto rounded-lg font-mono text-[10.5px] leading-relaxed">
                  {diff.outputDiff.map((line, idx) => (
                    <div
                      key={`${idx}-${line.kind}`}
                      className={`flex items-start gap-2 px-2.5 py-1 ${
                        line.kind === "added"
                          ? "bg-[#071A14] text-emerald-200"
                          : line.kind === "removed"
                            ? "bg-[#240D12] text-rose-200"
                            : "text-slate-400"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`w-3 shrink-0 select-none text-center font-semibold ${
                          line.kind === "added"
                            ? "text-emerald-400"
                            : line.kind === "removed"
                              ? "text-rose-400"
                              : "text-slate-700"
                        }`}
                      >
                        {line.kind === "added" ? "+" : line.kind === "removed" ? "−" : "·"}
                      </span>
                      <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
                        {line.text}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-[#0A0D13] to-transparent"
          />
        </div>
      )}
    </div>
  );
}
