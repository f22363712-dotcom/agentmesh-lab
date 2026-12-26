import { Handle, Position, type NodeProps } from "@xyflow/react";
import {
  Cpu,
  ScanSearch,
  ShieldCheck,
  Globe,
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

export function AgentNodeCard({ id, data, selected }: NodeProps<MeshFlowNode>) {
  const status = data.status ?? "idle";
  const isRunning = status === "running";
  const isConsent = status === "awaiting_consent";
  const hasAuditFail = typeof data.failCount === "number" && data.failCount > 0;
  const isVertical = data.orientation === "vertical";

  const hasRunLatency = typeof data.latencyMs === "number";
  const hasAuditLatency = typeof data.auditLatencyMs === "number";
  const displayLatencyMs = hasRunLatency
    ? data.latencyMs
    : hasAuditLatency
      ? data.auditLatencyMs
      : null;

  const latencyTooltip =
    hasRunLatency && hasAuditLatency
      ? `Run: ${formatMs(data.latencyMs!)} · Audit: ${formatMs(data.auditLatencyMs!)}`
      : hasRunLatency
        ? `Run: ${formatMs(data.latencyMs!)}`
        : hasAuditLatency
          ? `Audit: ${formatMs(data.auditLatencyMs!)}`
          : undefined;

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

  return (
    <div
      className={`obsidian-surface group relative w-[272px] rounded-xl transition-all duration-200 ${
        selected ? "ring-1 ring-emerald-400/45" : ""
      } ${isRunning ? "agentmesh-node-running" : isConsent ? "agentmesh-node-consent" : ""}`}
    >
      {/* Left 2.5px vertical semantic glow bar */}
      <div
        aria-hidden="true"
        className={`absolute inset-y-2.5 left-0 w-[2.5px] rounded-r-full transition-all duration-300 ${statusMeta.bar}`}
      />

      <Handle
        type="target"
        position={isVertical ? Position.Top : Position.Left}
        className={`${
          isVertical ? "!-top-[5px]" : "!-left-[5px]"
        } ${
          data.hasIncoming === false
            ? "!opacity-0 group-hover:!opacity-100 !transition-opacity"
            : ""
        }`}
      />

      <div className="px-4 py-3.5 pl-[18px]">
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
            strokeWidth={1.5}
          />
          <span
            title={data.label}
            className="min-w-0 flex-1 truncate text-[13.5px] font-semibold leading-snug tracking-tight text-slate-100"
          >
            {data.label}
          </span>
        </div>

        {/* Hostname subline + right-aligned unboxed role micro-label */}
        <div className="mt-1 flex items-center justify-between gap-2 pl-[22px]">
          <span
            title={data.manifestUrl}
            className="min-w-0 truncate font-mono text-[11px] text-[#8B95A5]"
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

        {/* Bottom telemetry row separated purely by whitespace (zero inner borders!) */}
        <div className="mt-4 flex items-center justify-between gap-2">
          <span className={`inline-flex items-center gap-1.5 text-[11.5px] font-medium ${statusMeta.text}`}>
            <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} />
            {statusMeta.label}
          </span>

          <div className="flex items-center gap-1.5 font-mono text-[10.5px] tabular-nums">
            {displayLatencyMs != null && (
              <span title={latencyTooltip} className="text-slate-200">
                {formatMs(displayLatencyMs)}
              </span>
            )}
            {displayLatencyMs != null && (hasAuditFail || typeof data.passCount === "number") && (
              <span className="text-[#8B95A5]">·</span>
            )}
            {hasAuditFail ? (
              <span className="font-medium text-rose-400">{data.failCount} fail</span>
            ) : (
              typeof data.passCount === "number" && (
                <span className="font-medium text-emerald-400">{data.passCount} pass</span>
              )
            )}
          </div>
        </div>

        {/* Featherlight action strip (no border line!) */}
        <div className="mt-2.5 flex items-center justify-between">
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

          {data.removable && (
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
          )}
        </div>
      </div>

      <Handle
        type="source"
        position={isVertical ? Position.Bottom : Position.Right}
        className={`${
          isVertical ? "!-bottom-[5px]" : "!-right-[5px]"
        } ${
          data.hasOutgoing === false
            ? "!opacity-0 group-hover:!opacity-100 !transition-opacity"
            : ""
        }`}
      />
    </div>
  );
}
