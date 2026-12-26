import { useEffect, useState } from "react";
import {
  Background,
  BackgroundVariant,
  BaseEdge,
  Controls,
  EdgeLabelRenderer,
  getBezierPath,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  useReactFlow,
  type EdgeProps,
  type OnConnect,
  type OnEdgesChange,
  type OnNodesChange,
} from "@xyflow/react";
import { Check, FlaskConical, Link2, RotateCcw, SlidersHorizontal } from "lucide-react";
import {
  CANVAS_PRESETS,
  formatMs,
  type CanvasOrientation,
  type CanvasPresetId,
  type MeshFlowEdge,
  type MeshFlowNode,
  type WorkbenchMode,
} from "../types/workbench";
import { AgentNodeCard } from "./AgentNodeCard";

function LabeledMeshEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  label,
  data,
  style,
  markerEnd,
}: EdgeProps<MeshFlowEdge>) {
  const isLeftBus = sourcePosition === Position.Left && targetPosition === Position.Left;
  let edgePath = "";
  let labelX = 0;
  let labelY = 0;

  if (isLeftBus) {
    // Route cleanly through a staggered Left Vertical Bus Gutter so edges never occlude middle cards.
    const dy = Math.abs(targetY - sourceY);
    const laneOffset = dy > 380 ? 34 : dy > 180 ? 22 : 10;
    const busX = Math.min(sourceX, targetX) - 18 - laneOffset;
    const r = 8;
    const dir = targetY >= sourceY ? 1 : -1;
    edgePath = [
      `M ${sourceX} ${sourceY}`,
      `L ${busX + r} ${sourceY}`,
      `Q ${busX} ${sourceY} ${busX} ${sourceY + dir * r}`,
      `L ${busX} ${targetY - dir * r}`,
      `Q ${busX} ${targetY} ${busX + r} ${targetY}`,
      `L ${targetX} ${targetY}`,
    ].join(" ");
    // Position pill in the clear vertical gap directly above the target card.
    labelX = targetX + 128;
    labelY = targetY - 40;
  } else {
    [edgePath, labelX, labelY] = getBezierPath({
      sourceX,
      sourceY,
      sourcePosition,
      targetX,
      targetY,
      targetPosition,
      curvature: 0.28,
    });
  }

  const tooltip = data?.fullFields
    ? `${data.fullFields} — Click to edit allowlist & test payload`
    : "Click to edit sly_data allowlist & test payload";
  const edgeState = data?.edgeState ?? "idle";

  return (
    <>
      <BaseEdge id={id} path={edgePath} style={style} markerEnd={markerEnd} />
      {label && (
        <EdgeLabelRenderer>
          <button
            type="button"
            title={tooltip}
            aria-label={`Edit contract for ${typeof label === "string" ? label : id}`}
            onClick={(e) => {
              e.stopPropagation();
              data?.onEditEdge?.(id);
            }}
            style={{
              position: "absolute",
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              pointerEvents: "all",
            }}
            className={`nodrag nopan group inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] leading-tight shadow-[0_6px_16px_-4px_rgba(0,0,0,0.7)] backdrop-blur-sm whitespace-nowrap transition-colors hover:border-emerald-400/55 hover:text-emerald-200 ${
              edgeState === "consent"
                ? "border-amber-400/45 bg-[#1B1408]/95 text-amber-200"
                : edgeState === "running"
                  ? "border-emerald-400/45 bg-[#071A14]/95 text-emerald-200"
                  : edgeState === "blocked" || edgeState === "skipped"
                    ? "border-white/10 bg-[#0D1017]/85 text-slate-500"
                    : "border-white/12 bg-[#0E121B]/95 text-slate-300"
            }`}
          >
            <span>{label}</span>
            <SlidersHorizontal
              className="h-2.5 w-2.5 shrink-0 opacity-60 transition-opacity group-hover:opacity-100"
              strokeWidth={1.8}
            />
          </button>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

const nodeTypes = {
  agentNode: AgentNodeCard,
};

const edgeTypes = {
  labeledMesh: LabeledMeshEdge,
};

function FlowViewportSync({
  orientation,
  layoutVersion,
}: {
  orientation: CanvasOrientation;
  layoutVersion: number;
}) {
  const { fitView } = useReactFlow();

  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      void fitView({
        padding: orientation === "vertical" ? 0.14 : 0.12,
        minZoom: orientation === "vertical" ? 0.56 : 0.62,
        maxZoom: orientation === "vertical" ? 0.96 : 1.12,
        duration: 180,
      });
    });
    return () => window.cancelAnimationFrame(id);
  }, [fitView, orientation, layoutVersion]);

  return null;
}

interface MeshCanvasProps {
  nodes: MeshFlowNode[];
  edges: MeshFlowEdge[];
  orientation: CanvasOrientation;
  layoutVersion: number;
  activePreset: CanvasPresetId;
  onSelectPreset: (presetId: CanvasPresetId) => void;
  onNodesChange: OnNodesChange<MeshFlowNode>;
  onEdgesChange: OnEdgesChange<MeshFlowEdge>;
  onConnect: OnConnect;
  onSelectNode: (nodeId: string | null) => void;
  onEditEdge?: (edgeId: string) => void;
  highlightedNodeId?: string | null;
  onResetLayout: () => void;
  onRunCanaryTest?: () => void;
  isRunning: boolean;
  lastRunDurationMs: number | null;
  latestRunConsentCount: number;
  elapsedMs: number;
  mode?: WorkbenchMode;
}

export function MeshCanvas({
  nodes,
  edges,
  orientation,
  layoutVersion,
  activePreset,
  onSelectPreset,
  onNodesChange,
  onEdgesChange,
  onConnect,
  onSelectNode,
  onEditEdge,
  highlightedNodeId,
  onResetLayout,
  onRunCanaryTest,
  isRunning,
  lastRunDurationMs,
  latestRunConsentCount,
  elapsedMs,
  mode = "showcase",
}: MeshCanvasProps) {
  const [copiedLink, setCopiedLink] = useState(false);

  const nodeStatusMap = new Map(nodes.map((n) => [n.id, n.data.status]));

  const displayNodes = highlightedNodeId
    ? nodes.map((n) => ({ ...n, selected: n.id === highlightedNodeId || n.selected }))
    : nodes;

  const styledEdges = edges.map((edge) => {
    const targetStatus = nodeStatusMap.get(edge.target) ?? "idle";
    const sourceStatus = nodeStatusMap.get(edge.source) ?? "idle";

    const edgeState: "idle" | "running" | "consent" | "done" | "blocked" | "skipped" =
      targetStatus === "awaiting_consent"
        ? "consent"
        : isRunning && targetStatus === "running"
          ? "running"
          : targetStatus === "skipped"
            ? "skipped"
            : targetStatus === "cancelled" || targetStatus === "error"
              ? "blocked"
              : sourceStatus === "done" && targetStatus === "done"
                ? "done"
                : isRunning
                  ? "running"
                  : "idle";

    const stroke =
      edgeState === "consent"
        ? "#F59E0B"
        : edgeState === "running" || edgeState === "done"
          ? "#10B981"
          : edgeState === "blocked"
            ? "#EF4444"
            : edgeState === "skipped"
              ? "#475569"
              : "#3B4659";

    return {
      ...edge,
      type: edge.type ?? "labeledMesh",
      data: { ...edge.data, edgeState, onEditEdge },
      className:
        edgeState === "consent"
          ? "agentmesh-edge-consent"
          : edgeState === "running"
            ? "agentmesh-edge-running"
            : edgeState === "skipped"
              ? "agentmesh-edge-skipped"
              : "",
      markerEnd: {
        type: MarkerType.ArrowClosed,
        width: 14,
        height: 14,
        color: stroke,
      },
      style: {
        stroke,
        strokeWidth: edgeState === "consent" || edgeState === "running" ? 2 : 1.5,
      },
    };
  });

  const hasAwaitingConsent = nodes.some((n) => n.data.status === "awaiting_consent");
  const hasErrorOrDenied = nodes.some(
    (n) =>
      n.data.status === "error" ||
      n.data.status === "cancelled" ||
      (typeof n.data.failCount === "number" && n.data.failCount > 0),
  );

  // Subtle living ambient radial dome behind React Flow canvas
  const ambientGlowColor = hasAwaitingConsent
    ? "rgba(245, 158, 11, 0.11)"
    : hasErrorOrDenied
      ? "rgba(239, 68, 68, 0.095)"
      : "rgba(16, 185, 129, 0.085)";

  const handleCopyShareLink = () => {
    const shareUrl =
      typeof window !== "undefined" && window.location?.href?.startsWith("http")
        ? window.location.href
        : "https://f22363712-dotcom.github.io/agentmesh-lab/";
    const urlObj = (() => {
      try {
        const u = new URL(shareUrl);
        u.searchParams.set("preset", activePreset);
        return u.href;
      } catch {
        return shareUrl;
      }
    })();
    void navigator.clipboard?.writeText(urlObj).catch(() => {});
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  return (
    <section className="relative flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-[#06080C]">
      {/* Living Ambient Radial Glow Dome */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-all duration-700"
        style={{
          background: `radial-gradient(62% 48% at 50% 50%, ${ambientGlowColor} 0%, transparent 72%)`,
        }}
      />

      {/* Floating Apple/Linear Frosted Pill Dock — Top Center */}
      <div className="pointer-events-none absolute inset-x-3 top-3.5 z-20 flex justify-center">
        <div className="pointer-events-auto flex max-w-full items-center gap-1 rounded-full border border-white/[0.08] bg-[#0D1017]/82 p-1 shadow-[0_14px_34px_-12px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-xl">
          <div
            role="group"
            aria-label="Canvas topology presets"
            className="inline-flex items-center gap-0.5"
          >
            {CANVAS_PRESETS.map((preset) => {
              const active = activePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSelectPreset(preset.id)}
                  title={`${preset.label} (${preset.siteCount} sites)`}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-all ${
                    active
                      ? "bg-white/[0.11] text-slate-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                      : "text-slate-400 hover:bg-white/[0.05] hover:text-slate-200"
                  }`}
                >
                  <span className="hidden xl:inline">{preset.label}</span>
                  <span className="xl:hidden">{preset.shortLabel}</span>
                </button>
              );
            })}
          </div>

          <span className="mx-1 hidden h-4 w-px bg-white/[0.08] sm:block" aria-hidden="true" />

          <div className="hidden items-center gap-1.5 px-1.5 font-mono text-[10.5px] text-slate-400 tabular-nums sm:inline-flex">
            <span className="text-slate-200">{nodes.length} sites</span>
            <span className="text-slate-600">·</span>
            <span>{edges.length} links</span>
          </div>

          <span className="mx-0.5 h-4 w-px bg-white/[0.08]" aria-hidden="true" />

          {onRunCanaryTest && (
            <button
              type="button"
              disabled={isRunning}
              onClick={onRunCanaryTest}
              title="Run red-team Canary simulation with synthetic secret, PII email, phone, card, and unlisted field"
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-amber-300/90 whitespace-nowrap transition-colors hover:bg-amber-500/15 hover:text-amber-200 disabled:opacity-45"
            >
              <FlaskConical className="h-3.5 w-3.5" strokeWidth={1.6} />
              <span className="hidden sm:inline">Canary Test</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleCopyShareLink}
            title="Copy shareable link for this topology preset"
            aria-label="Copy share link"
            className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium text-slate-400 transition-colors hover:bg-white/[0.07] hover:text-slate-100"
          >
            {copiedLink ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" strokeWidth={2} />
            ) : (
              <Link2 className="h-3.5 w-3.5" strokeWidth={1.5} />
            )}
            <span className="hidden md:inline">{copiedLink ? "Copied" : "Share"}</span>
          </button>

          <button
            type="button"
            onClick={onResetLayout}
            title="Reset node layout"
            aria-label="Reset Flow"
            className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium text-slate-400 transition-colors hover:bg-white/[0.07] hover:text-slate-100"
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span className="hidden md:inline">Reset</span>
          </button>
        </div>
      </div>

      <div className="relative z-10 h-full w-full flex-1">
        <ReactFlow
          nodes={displayNodes}
          edges={styledEdges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onNodeClick={(_, node) => onSelectNode(node.id)}
          onEdgeDoubleClick={(_, edge) => onEditEdge?.(edge.id)}
          onPaneClick={() => onSelectNode(null)}
          fitView
          fitViewOptions={{
            padding: orientation === "vertical" ? 0.14 : 0.12,
            minZoom: orientation === "vertical" ? 0.56 : 0.62,
            maxZoom: orientation === "vertical" ? 0.96 : 1.12,
          }}
          minZoom={0.45}
          maxZoom={1.6}
          proOptions={{ hideAttribution: true }}
        >
          <FlowViewportSync orientation={orientation} layoutVersion={layoutVersion} />
          <Background variant={BackgroundVariant.Dots} gap={24} size={1.1} color="#1C2333" />
          <Controls position="bottom-right" showInteractive={false} />
          {nodes.length >= 5 && (
            <MiniMap
              position="bottom-right"
              style={{ marginBottom: 112, width: 132, height: 78 }}
              className="hidden sm:block"
              nodeColor={(n) => {
                const st = (n.data as { status?: string })?.status;
                if (st === "done") return "#10B981";
                if (st === "awaiting_consent") return "#F59E0B";
                if (st === "error" || st === "cancelled") return "#EF4444";
                if (st === "skipped") return "#64748B";
                return "#475569";
              }}
              maskColor="rgba(6, 8, 12, 0.72)"
            />
          )}
        </ReactFlow>
      </div>

      {/* Bottom-left floating subtle telemetry strip */}
      <div className="pointer-events-none absolute bottom-3.5 left-3.5 z-20 inline-flex items-center gap-2 rounded-full border border-white/[0.07] bg-[#0D1017]/80 px-3 py-1.5 font-mono text-[10.5px] text-slate-400 shadow-[0_8px_24px_-8px_rgba(0,0,0,0.8)] backdrop-blur-md">
        <span
          aria-hidden="true"
          className={`h-1.5 w-1.5 rounded-full ${
            isRunning
              ? "bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(16,185,129,0.9)]"
              : hasAwaitingConsent
                ? "bg-amber-400 animate-pulse shadow-[0_0_8px_rgba(245,158,11,0.9)]"
                : hasErrorOrDenied
                  ? "bg-rose-400"
                  : "bg-emerald-400/80"
          }`}
        />
        {isRunning ? (
          <span className="tabular-nums text-emerald-300">
            Running · {formatMs(elapsedMs)}
          </span>
        ) : lastRunDurationMs !== null ? (
          <>
            <span className="tabular-nums text-slate-200">
              Machine {formatMs(lastRunDurationMs)}
            </span>
            <span className="text-[#8B95A5]">·</span>
            <span className="tabular-nums">
              {latestRunConsentCount} consent gate{latestRunConsentCount === 1 ? "" : "s"}
            </span>
            <span className="hidden text-[#8B95A5] sm:inline">·</span>
            <span className="hidden text-[#8B95A5] sm:inline">mode: {mode}</span>
          </>
        ) : (
          <>
            <span className="text-slate-300">Ready</span>
            <span className="text-[#8B95A5]">·</span>
            <span className="text-[#8B95A5]">mode: {mode}</span>
          </>
        )}
      </div>
    </section>
  );
}
