import { Handle, Position, type NodeProps } from "@xyflow/react";
import {
  ArrowRight,
  Cpu,
  Globe,
  Lock,
  Pause,
  ScanSearch,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { formatMs, type MeshFlowNode } from "../types/workbench";

const ROLE_LABELS: Record<string, string> = {
  Orchestrator: "ORCHESTRATOR",
  Auditor: "AUDITOR",
  Peer: "PEER",
};

const ROLE_TEXT_COLORS: Record<string, string> = {
  Orchestrator: "text-emerald-400",
  Auditor: "text-amber-400",
  Peer: "text-[#8B95A5]",
};

function formatWaitDuration(ms: number): string {
  if (ms >= 1000) return `${(ms / 1000).toFixed(1)}s wait`;
  return `${Math.round(ms)} ms wait`;
}

export function AgentNodeCard({ id, data, selected }: NodeProps<MeshFlowNode>) {
  const status = data.status ?? "idle";
  const isRunning = status === "running";
  const isConsent = status === "awaiting_consent";
  const isSkipped = status === "skipped";
  const hasAuditFail = typeof data.failCount === "number" && data.failCount > 0;
  const isVertical = data.orientation === "vertical";

  // Machine probe duration matches Audit tab exactly; human wait is displayed separately.
  const displayMachineMs =
    typeof data.probeMs === "number" && data.probeMs > 0
      ? data.probeMs
      : typeof data.auditLatencyMs === "number" && data.auditLatencyMs > 0
        ? data.auditLatencyMs
        : typeof data.latencyMs === "number" && data.latencyMs > 0
          ? data.latencyMs
          : null;

  const humanWaitMs = typeof data.humanWaitMs === "number" && data.humanWaitMs >= 50 ? data.humanWaitMs : null;

  const statusMeta = (() => {
    switch (status) {
      case "running":
        return {
          label: "Running",
          dot: "bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(16,185,129,0.9)]",
          text: "text-emerald-300",
          bar: "bg-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.75)]",
        };
      case "awaiting_consent":
        return {
          label: "Awaiting consent",
          dot: "bg-amber-400 animate-pulse shadow-[0_0_8px_rgba(245,158,11,0.9)]",
          text: "text-amber-300",
          bar: "bg-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.75)]",
        };
      case "skipped":
        return {
          label: "Skipped",
          dot: "bg-slate-500",
          text: "text-slate-400",
          bar: "bg-slate-600/70",
        };
      case "done":
        return hasAuditFail
          ? {
              label: "Done",
              dot: "bg-rose-400 shadow-[0_0_8px_rgba(239,68,68,0.85)]",
              text: "text-rose-300",
              bar: "bg-rose-500 shadow-[0_0_10px_rgba(239,68,68,0.55)]",
            }
          : {
              label: "Done",
              dot: "bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.8)]",
              text: "text-emerald-300",
              bar: "bg-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.45)]",
            };
      case "error":
        return {
          label: "Error",
          dot: "bg-rose-500 shadow-[0_0_8px_rgba(239,68,68,0.9)]",
          text: "text-rose-300",
          bar: "bg-rose-500 shadow-[0_0_12px_rgba(239,68,68,0.65)]",
        };
      case "cancelled":
        return {
          label: "Denied",
          dot: "bg-rose-400 shadow-[0_0_8px_rgba(239,68,68,0.8)]",
          text: "text-rose-300",
          bar: "bg-rose-500/85 shadow-[0_0_10px_rgba(239,68,68,0.5)]",
        };
      default:
        return {
          label: "Idle",
          dot: "bg-slate-600",
          text: "text-slate-400",
          bar: selected ? "bg-emerald-400/70" : "bg-slate-700/90",
        };
    }
  })();

  const RoleIcon =
    data.role === "Orchestrator" ? Cpu : data.role === "Auditor" ? ShieldCheck : Globe;

  const hasMeta =
    typeof data.agents === "number" || typeof data.agentTools === "number" || Boolean(data.cors);

  return (
    <div
      className={`obsidian-surface group relative w-[256px] rounded-xl transition-all duration-200 ${
        selected ? "ring-1 ring-emerald-400/45" : ""
      } ${isSkipped ? "opacity-70 border-dashed border-white/15" : ""} ${
        isRunning ? "agentmesh-node-running" : isConsent ? "agentmesh-node-consent" : ""
      }`}
    >
      {/* Left 2.5px vertical semantic glow bar */}
      <div
        aria-hidden="true"
        className={`absolute inset-y-2.5 left-0 w-[2.5px] rounded-r-full transition-all duration-300 ${statusMeta.bar}`}
      />

      <Handle
        type="target"
        position={Position.Left}
        style={isVertical ? { top: 14 } : undefined}
        className={`!-left-[6px] ${
          data.hasIncoming === false
            ? "!opacity-0 group-hover:!opacity-100 !transition-opacity"
            : ""
        }`}
      />

      <div className="px-3.5 py-3 pl-[16px]">
        {/* Header row: icon + 100% uncut node title */}
        <div className="flex items-center gap-2">
          <RoleIcon
            className={`h-3.5 w-3.5 shrink-0 ${
              data.role === "Orchestrator"
                ? "text-emerald-400"
                : data.role === "Auditor"
                  ? "text-amber-400"
                  : "text-slate-400"
            }`}
            strokeWidth={1.6}
          />
          <span
            title={data.label}
            className="min-w-0 flex-1 text-[13px] font-semibold leading-snug tracking-tight text-slate-100"
          >
            {data.label}
          </span>
        </div>

        {/* Hostname subline + right-aligned unboxed role micro-label */}
        <div className="mt-1 flex items-center justify-between gap-2 pl-[22px]">
          <span
            title={data.manifestUrl}
            className="min-w-0 truncate font-mono text-[10.5px] text-[#8B95A5]"
          >
            {data.origin}
          </span>
          <span
            className={`shrink-0 font-mono text-[9px] uppercase tracking-[0.11em] ${
              ROLE_TEXT_COLORS[data.role] ?? ROLE_TEXT_COLORS.Peer
            }`}
          >
            {ROLE_LABELS[data.role] ?? "PEER"}
          </span>
        </div>

        {/* Compact protocol metadata slot */}
        {hasMeta && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 pl-[22px] font-mono text-[9.5px] text-slate-400">
            <span className="rounded bg-white/[0.045] px-1.5 py-0.5 text-slate-300">
              {data.agents ?? 1} {data.agents === 1 ? "agent" : "agents"} · {data.agentTools ?? 0}{" "}
              {data.agentTools === 1 ? "tool" : "tools"}
              {data.cors ? ` · CORS ${data.cors}` : ""}
            </span>
          </div>
        )}

        {/* Status + separated machine probe ms vs human wait pill */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-1.5">
          <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${statusMeta.text}`}>
            <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} />
            {statusMeta.label}
          </span>

          <div className="flex items-center gap-1.5 font-mono text-[10px] tabular-nums">
            {displayMachineMs != null && !isSkipped && (
              <span title="Machine probe duration" className="text-slate-200">
                {formatMs(displayMachineMs)}
              </span>
            )}
            {displayMachineMs != null && !isSkipped && (hasAuditFail || typeof data.passCount === "number") && (
              <span className="text-[#8B95A5]">·</span>
            )}
            {!isSkipped && hasAuditFail ? (
              <span className="font-medium text-rose-400">{data.failCount} fail</span>
            ) : (
              !isSkipped &&
              typeof data.passCount === "number" && (
                <span className="font-medium text-emerald-400">{data.passCount} pass</span>
              )
            )}
          </div>
        </div>

        {/* Distinct muted human wait badge or skipped reason */}
        {(humanWaitMs !== null || isSkipped) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 font-mono text-[9.5px]">
            {humanWaitMs !== null && (
              <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-slate-400 tabular-nums">
                <Pause className="h-2.5 w-2.5" strokeWidth={1.8} />
                {formatWaitDuration(humanWaitMs)}
              </span>
            )}
            {isSkipped && data.statusNote && (
              <span className="truncate text-slate-400" title={data.statusNote}>
                {data.statusNote}
              </span>
            )}
          </div>
        )}

        {/* Review Gate CTA when paused on ConsentGate */}
        {isConsent && data.onReviewGate && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              data.onReviewGate?.(id);
            }}
            className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/12 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 transition-colors hover:bg-amber-500/20"
          >
            Review Gate
            <ArrowRight className="h-3 w-3" strokeWidth={2} />
          </button>
        )}

        {/* Featherlight action strip */}
        <div className="mt-2 flex items-center justify-between">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              data.onAuditNode?.(id);
            }}
            className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-[11px] font-medium text-[#8B95A5] transition-colors hover:bg-emerald-500/10 hover:text-emerald-300 group-hover:text-slate-200"
          >
            <ScanSearch className="h-3 w-3" strokeWidth={1.5} />
            Audit
          </button>

          {data.removable ? (
            <button
              type="button"
              title="Remove node"
              onClick={(e) => {
                e.stopPropagation();
                data.onRemoveNode?.(id);
              }}
              className="rounded p-1 text-[#8B95A5] opacity-75 transition-all hover:bg-rose-500/15 hover:text-rose-300 group-hover:opacity-100"
            >
              <Trash2 className="h-3 w-3" strokeWidth={1.5} />
            </button>
          ) : (
            <span
              title="Core node locked to this preset"
              aria-label="Locked core node"
              className="rounded p-1 text-slate-600"
            >
              <Lock className="h-3 w-3" strokeWidth={1.5} />
            </span>
          )}
        </div>
      </div>

      <Handle
        type="source"
        position={isVertical ? Position.Left : Position.Right}
        style={isVertical ? { top: "auto", bottom: 14 } : undefined}
        className={`${
          isVertical ? "!-left-[6px]" : "!-right-[6px]"
        } ${
          data.hasOutgoing === false
            ? "!opacity-0 group-hover:!opacity-100 !transition-opacity"
            : ""
        }`}
      />
    </div>
  );
}
