import { Handle, Position, type NodeProps } from "@xyflow/react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  ScanSearch,
  ShieldAlert,
  Trash2,
  XCircle,
} from "lucide-react";
import type { MeshFlowNode } from "../types/workbench";

const ROLE_STYLES: Record<string, string> = {
  Orchestrator: "bg-[#ECFDF5] text-[#0F5C4D] border-[#A7F3D0]",
  Auditor: "bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]",
  Peer: "bg-[#F1F5F9] text-[#334155] border-[#CBD5E1]",
};

export function AgentNodeCard({ id, data, selected }: NodeProps<MeshFlowNode>) {
  const status = data.status ?? "idle";
  const isRunning = status === "running";

  const statusMeta = (() => {
    switch (status) {
      case "running":
        return {
          label: "Running",
          cls: "bg-[#ECFDF5] text-[#0F5C4D] border-[#6EE7B7]",
          icon: <Loader2 className="h-3 w-3 animate-spin" strokeWidth={1.5} />,
        };
      case "awaiting_consent":
        return {
          label: "Awaiting consent",
          cls: "bg-[#FFFBEB] text-[#B45309] border-[#FCD34D]",
          icon: <ShieldAlert className="h-3 w-3" strokeWidth={1.5} />,
        };
      case "done":
        return {
          label: "Done",
          cls: "bg-[#ECFDF5] text-[#0F5C4D] border-[#A7F3D0]",
          icon: <CheckCircle2 className="h-3 w-3" strokeWidth={1.5} />,
        };
      case "error":
        return {
          label: "Error",
          cls: "bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]",
          icon: <XCircle className="h-3 w-3" strokeWidth={1.5} />,
        };
      case "cancelled":
        return {
          label: "Denied",
          cls: "bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]",
          icon: <AlertTriangle className="h-3 w-3" strokeWidth={1.5} />,
        };
      default:
        return {
          label: "Idle",
          cls: "bg-[#F8FAFC] text-[#64748B] border-[#E2E8F0]",
          icon: <Clock className="h-3 w-3" strokeWidth={1.5} />,
        };
    }
  })();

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
      ? `Run: ${data.latencyMs} ms · Audit: ${data.auditLatencyMs} ms`
      : hasRunLatency
        ? `Run: ${data.latencyMs} ms`
        : hasAuditLatency
          ? `Audit: ${data.auditLatencyMs} ms`
          : undefined;

  const borderClass = selected
    ? "border-[#0F5C4D] ring-2 ring-[#0F5C4D]/15"
    : status === "awaiting_consent"
      ? "border-[#B45309]"
      : status === "error" || (status === "done" && hasAuditFail)
        ? "border-[#B91C1C]/75"
        : status === "done"
          ? "border-[#0F5C4D]/60"
          : "border-[#CBD5E1]";

  return (
    <div
      className={`group w-[268px] rounded-lg border bg-white shadow-xs transition-all ${borderClass} ${
        isRunning ? "agentmesh-node-running" : ""
      }`}
    >
      <Handle
        type="target"
        position={isVertical ? Position.Top : Position.Left}
        className={
          data.hasIncoming === false
            ? "!opacity-0 group-hover:!opacity-100 !transition-opacity"
            : undefined
        }
      />

      <div className="p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div
              title={data.label}
              className="truncate text-[13px] font-semibold leading-tight text-[#0F172A]"
            >
              {data.label}
            </div>
            <div
              title={data.manifestUrl}
              className="mt-0.5 truncate font-mono text-[11px] text-[#64748B]"
            >
              {data.origin}
            </div>
          </div>
          <span
            className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium leading-none ${
              ROLE_STYLES[data.role] ?? ROLE_STYLES.Peer
            }`}
          >
            {data.role}
          </span>
        </div>

        <div className="mt-2.5 flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium leading-none ${statusMeta.cls}`}
          >
            {statusMeta.icon}
            {statusMeta.label}
          </span>

          {displayLatencyMs !== null && (
            <span
              title={latencyTooltip}
              className="tabular-nums font-mono text-[11px] font-medium text-[#334155]"
            >
              {hasRunLatency ? `${displayLatencyMs} ms` : `audit ${displayLatencyMs} ms`}
            </span>
          )}
        </div>

        <div className="mt-2.5 flex items-center justify-between border-t border-[#F1F5F9] pt-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              data.onAuditNode?.(id);
            }}
            className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-[11px] font-medium text-[#0F5C4D] transition-colors hover:bg-[#ECFDF5]"
          >
            <ScanSearch className="h-3.5 w-3.5" strokeWidth={1.5} />
            Audit
          </button>

          <div className="flex items-center gap-1.5">
            {hasAuditFail ? (
              <span className="tabular-nums rounded border border-[#FECACA] bg-[#FEF2F2] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#B91C1C]">
                {data.failCount} fail
              </span>
            ) : (
              typeof data.passCount === "number" && (
                <span className="tabular-nums rounded border border-[#A7F3D0] bg-[#ECFDF5] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#0F5C4D]">
                  {data.passCount} pass
                </span>
              )
            )}
            {data.removable && (
              <button
                type="button"
                title="Remove node"
                onClick={(e) => {
                  e.stopPropagation();
                  data.onRemoveNode?.(id);
                }}
                className="rounded p-1 text-[#64748B] transition-colors hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
            )}
          </div>
        </div>
      </div>

      <Handle
        type="source"
        position={isVertical ? Position.Bottom : Position.Right}
        className={
          data.hasOutgoing === false
            ? "!opacity-0 group-hover:!opacity-100 !transition-opacity"
            : undefined
        }
      />
    </div>
  );
}
