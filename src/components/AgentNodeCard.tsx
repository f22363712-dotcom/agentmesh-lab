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
          label: "Declined",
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
      className={`w-[258px] rounded-lg border bg-white shadow-xs transition-all ${borderClass} ${
        isRunning ? "agentmesh-node-running" : ""
      }`}
    >
      <Handle type="target" position={isVertical ? Position.Top : Position.Left} />

      <div className="p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div
              title={data.label}
              className="truncate text-[12.5px] font-semibold leading-tight text-[#0F172A]"
            >
              {data.label}
            </div>
            <div className="mt-0.5 truncate font-mono text-[10.5px] text-[#64748B]">
              {data.origin}
            </div>
          </div>
          <span
            className={`shrink-0 rounded border px-1.5 py-0.5 text-[9.5px] font-medium leading-none ${
              ROLE_STYLES[data.role] ?? ROLE_STYLES.Peer
            }`}
          >
            {data.role}
          </span>
        </div>

        <div className="mt-2.5 flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10.5px] font-medium leading-none ${statusMeta.cls}`}
          >
            {statusMeta.icon}
            {statusMeta.label}
          </span>

          {typeof data.latencyMs === "number" && (
            <span className="tabular-nums font-mono text-[10.5px] font-medium text-[#334155]">
              {data.latencyMs} ms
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

      <Handle type="source" position={isVertical ? Position.Bottom : Position.Right} />
    </div>
  );
}
