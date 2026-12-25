import { useEffect } from "react";
import {
  Background,
  BackgroundVariant,
  BaseEdge,
  Controls,
  EdgeLabelRenderer,
  getSmoothStepPath,
  MiniMap,
  ReactFlow,
  useReactFlow,
  type EdgeProps,
  type OnConnect,
  type OnEdgesChange,
  type OnNodesChange,
} from "@xyflow/react";
import { Activity, RotateCcw, ShieldCheck } from "lucide-react";
import type { CanvasOrientation, MeshFlowEdge, MeshFlowNode } from "../types/workbench";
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
}: EdgeProps<MeshFlowEdge>) {
  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 12,
  });

  const tooltip = data?.fullFields ?? (typeof label === "string" ? label : undefined);

  return (
    <>
      <BaseEdge id={id} path={edgePath} style={style} />
      {label && (
        <EdgeLabelRenderer>
          <div
            title={tooltip}
            style={{
              position: "absolute",
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              pointerEvents: "all",
            }}
            className="nodrag nopan rounded-full border border-[#CBD5E1] bg-white px-2 py-0.5 font-mono text-[10px] font-medium leading-tight text-[#334155] shadow-xs whitespace-nowrap"
          >
            {label}
          </div>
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
        padding: orientation === "vertical" ? 0.14 : 0.08,
        minZoom: orientation === "vertical" ? 0.65 : 0.68,
        maxZoom: orientation === "vertical" ? 1 : 1.05,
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
  onNodesChange: OnNodesChange<MeshFlowNode>;
  onEdgesChange: OnEdgesChange<MeshFlowEdge>;
  onConnect: OnConnect;
  onSelectNode: (nodeId: string | null) => void;
  onResetLayout: () => void;
  isRunning: boolean;
  lastRunDurationMs: number | null;
  latestRunConsentCount: number;
  elapsedMs: number;
}

export function MeshCanvas({
  nodes,
  edges,
  orientation,
  layoutVersion,
  onNodesChange,
  onEdgesChange,
  onConnect,
  onSelectNode,
  onResetLayout,
  isRunning,
  lastRunDurationMs,
  latestRunConsentCount,
  elapsedMs,
}: MeshCanvasProps) {
  const styledEdges = edges.map((edge) => ({
    ...edge,
    type: edge.type ?? "labeledMesh",
    className: isRunning ? "agentmesh-edge-running" : "",
    style: {
      stroke: isRunning ? "#0F5C4D" : "#64748B",
      strokeWidth: isRunning ? 2 : 1.5,
    },
  }));

  const consentGatesCount = Math.max(
    1,
    nodes.filter((n) => n.data.kind === "peer").length > 0 ? 1 : 0,
  );

  return (
    <section className="relative flex h-full min-w-0 flex-1 flex-col bg-[#F7F8FA]">
      {/* Subtle floating toolbar top-left */}
      <div className="pointer-events-none absolute left-3 top-3 right-3 z-20 flex items-center justify-between gap-2">
        <div className="pointer-events-auto inline-flex items-center gap-2 rounded-md border border-[#E2E8F0] bg-white/95 px-2.5 py-1.5 text-[11.5px] text-[#334155] shadow-xs backdrop-blur-xs">
          <span className="tabular-nums font-medium text-[#0F172A]">
            {nodes.length} site{nodes.length === 1 ? "" : "s"}
          </span>
          <span className="text-[#CBD5E1]">·</span>
          <span className="tabular-nums">
            {edges.length} link{edges.length === 1 ? "" : "s"}
          </span>
          <span className="text-[#CBD5E1]">·</span>
          <span className="inline-flex items-center gap-1 tabular-nums text-[#0F5C4D]">
            <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.5} />
            {consentGatesCount} consent gate
          </span>
        </div>

        <button
          type="button"
          onClick={onResetLayout}
          className="pointer-events-auto inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white/95 px-2.5 py-1.5 text-[11.5px] font-medium text-[#334155] shadow-xs transition-colors hover:border-[#0F5C4D] hover:bg-[#ECFDF5] hover:text-[#0F5C4D]"
        >
          <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
          Reset Flow
        </button>
      </div>

      <div className="h-full w-full flex-1">
        <ReactFlow
          nodes={nodes}
          edges={styledEdges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onNodeClick={(_, node) => onSelectNode(node.id)}
          onPaneClick={() => onSelectNode(null)}
          fitView
          fitViewOptions={{
            padding: orientation === "vertical" ? 0.14 : 0.08,
            minZoom: orientation === "vertical" ? 0.65 : 0.68,
            maxZoom: orientation === "vertical" ? 1 : 1.05,
          }}
          minZoom={0.45}
          maxZoom={1.6}
          proOptions={{ hideAttribution: true }}
        >
          <FlowViewportSync orientation={orientation} layoutVersion={layoutVersion} />
          <Background variant={BackgroundVariant.Dots} gap={18} size={1.25} color="#CBD5E1" />
          <Controls position="bottom-right" showInteractive={false} />
          <MiniMap
            position="bottom-right"
            style={{ marginBottom: 108, width: 140, height: 84 }}
            className="hidden sm:block"
            nodeColor={(n) => {
              const st = (n.data as { status?: string })?.status;
              if (st === "done") return "#0F5C4D";
              if (st === "awaiting_consent") return "#B45309";
              if (st === "error") return "#B91C1C";
              return "#94A3B8";
            }}
            maskColor="rgba(247, 248, 250, 0.72)"
          />
        </ReactFlow>
      </div>

      {/* Floating live telemetry pill bottom-left */}
      {(isRunning || lastRunDurationMs !== null) && (
        <div className="pointer-events-none absolute bottom-3 left-3 z-20 inline-flex items-center gap-2 rounded-md border border-[#E2E8F0] bg-white/95 px-2.5 py-1.5 text-[11.5px] text-[#334155] shadow-xs">
          <Activity
            className={`h-3.5 w-3.5 ${isRunning ? "text-[#0F5C4D] animate-pulse" : "text-[#0F5C4D]"}`}
            strokeWidth={1.5}
          />
          {isRunning ? (
            <span className="tabular-nums font-medium text-[#0F172A]">
              Running · {elapsedMs} ms
            </span>
          ) : (
            <>
              <span className="tabular-nums font-medium text-[#0F172A]">
                Last run {lastRunDurationMs} ms
              </span>
              <span className="text-[#CBD5E1]">·</span>
              <span className="tabular-nums text-[#475569]">
                {latestRunConsentCount} consent gate{latestRunConsentCount === 1 ? "" : "s"}
              </span>
            </>
          )}
        </div>
      )}
    </section>
  );
}
