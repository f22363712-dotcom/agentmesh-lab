import { Position, type Edge, type Node } from "@xyflow/react";
import type { AuditReport } from "../core/manifestAuditor";
import type { NodeRunStatus, ToolTrace } from "../core/traceDiff";
import { COMPANION_POLICY_SENTINEL, VERIFIED_PEERS } from "../data/verifiedPeers";

export type WorkbenchMode = "showcase" | "byok";
export type InspectorTab = "chat" | "audit" | "traces";
export type MobilePane = "peers" | "canvas" | "chat" | "audit" | "traces";
export type CanvasOrientation = "horizontal" | "vertical";
export type CanvasPresetId = "trio" | "ecosystem" | "bench";

export interface CanvasPresetMeta {
  readonly id: CanvasPresetId;
  readonly label: string;
  readonly shortLabel: string;
  readonly siteCount: number;
  readonly primaryPeerId: string;
}

export const CANVAS_PRESETS: readonly CanvasPresetMeta[] = [
  {
    id: "trio",
    label: "Compliance Trio",
    shortLabel: "Trio",
    siteCount: 3,
    primaryPeerId: "agent_customs",
  },
  {
    id: "ecosystem",
    label: "Ecosystem Mesh",
    shortLabel: "Ecosystem",
    siteCount: 4,
    primaryPeerId: "agent_customs",
  },
  {
    id: "bench",
    label: "Audit Bench",
    shortLabel: "Bench",
    siteCount: 2,
    primaryPeerId: "shutdown_clerk",
  },
];

export const LIVE_CI_ACTIONS_URL =
  "https://github.com/f22363712-dotcom/agentmesh-lab/actions";

export interface MeshEdgeData extends Record<string, unknown> {
  baseLabel?: string;
  fullFields?: string;
  allowedFields?: string[];
  samplePayload?: Record<string, string>;
  onEditEdge?: (edgeId: string) => void;
  edgeState?: "idle" | "running" | "consent" | "done" | "blocked" | "skipped";
}

export interface AgentNodeData extends Record<string, unknown> {
  label: string;
  role: "Orchestrator" | "Auditor" | "Peer";
  kind: "agent" | "peer" | "action";
  origin: string;
  manifestUrl: string;
  description: string;
  status: NodeRunStatus;
  latencyMs?: number | null;
  probeMs?: number | null;
  humanWaitMs?: number | null;
  auditLatencyMs?: number | null;
  statusNote?: string;
  passCount?: number | null;
  failCount?: number | null;
  agents?: number;
  agentTools?: number;
  cors?: string;
  keyTool?: string;
  removable?: boolean;
  orientation?: CanvasOrientation;
  hasIncoming?: boolean;
  hasOutgoing?: boolean;
  slyDataAllowed?: string[];
  onAuditNode?: (nodeId: string) => void;
  onRemoveNode?: (nodeId: string) => void;
  onReviewGate?: (nodeId: string) => void;
}

export type MeshFlowNode = Node<AgentNodeData, "agentNode">;
export type MeshFlowEdge = Edge<MeshEdgeData>;

export interface ChatTranscriptItem {
  id: string;
  role: "user" | "assistant" | "system";
  text: string;
  mode: WorkbenchMode;
  timestamp: string;
  toolCalls?: ToolTrace[];
  isError?: boolean;
  recoveryActionLabel?: string;
  onRecovery?: () => void;
}

export interface StoredByokConfig {
  providerId: string;
  apiKey: string;
  model: string;
}

export interface ProbedPeerStats {
  report: AuditReport;
  totalMs: number;
}

export const BYOK_STORAGE_KEY = "agentmesh_lab_byok_config_v1";

export function extractHostname(urlStr: string): string {
  if (!urlStr) return "local";
  if (urlStr.startsWith("./") || urlStr.startsWith("/")) {
    return "local companion";
  }
  try {
    return new URL(urlStr).hostname;
  } catch {
    return urlStr;
  }
}

export function resolveAbsoluteManifestUrl(manifestUrl: string): string {
  if (/^https?:\/\//i.test(manifestUrl)) return manifestUrl;
  if (typeof window !== "undefined" && window.location?.href?.startsWith("http")) {
    return new URL(manifestUrl, window.location.href).href;
  }
  return "https://f22363712-dotcom.github.io/agentmesh-lab/peers/policy-sentinel/agent-manifest.json";
}

export function getNodePositionForIndex(
  idx: number,
  orientation: CanvasOrientation,
): { x: number; y: number } {
  if (orientation === "vertical") {
    return { x: 0, y: idx * 208 };
  }
  const col = idx % 3;
  const row = Math.floor(idx / 3);
  return { x: col * 372, y: row * 196 };
}

function makeOrchestratorNode(
  orientation: CanvasOrientation,
  position: { x: number; y: number },
): MeshFlowNode {
  const isVertical = orientation === "vertical";
  return {
    id: "mesh_orchestrator",
    type: "agentNode",
    sourcePosition: isVertical ? Position.Left : Position.Right,
    targetPosition: isVertical ? Position.Left : Position.Left,
    position,
    data: {
      label: "AgentMesh Orchestrator",
      role: "Orchestrator",
      kind: "agent",
      origin: "agentmesh-lab",
      manifestUrl: "./agent-manifest.json",
      description:
        "Primary front agent coordinating audits, topology checks, and consent-gated dispatches.",
      status: "idle",
      latencyMs: null,
      probeMs: null,
      humanWaitMs: null,
      auditLatencyMs: null,
      agents: 4,
      agentTools: 6,
      cors: "*",
      keyTool: "dispatch_peer_workflow()",
      removable: false,
      orientation,
      slyDataAllowed: ["selected_peer_id", "last_audit_summary", "active_node_count"],
    },
  };
}

function makePeerNode(
  peerId: string,
  orientation: CanvasOrientation,
  position: { x: number; y: number },
  options?: { role?: "Auditor" | "Peer"; removable?: boolean; slyDataAllowed?: string[] },
): MeshFlowNode {
  const peer =
    peerId === COMPANION_POLICY_SENTINEL.id
      ? COMPANION_POLICY_SENTINEL
      : (VERIFIED_PEERS.find((p) => p.id === peerId) ?? COMPANION_POLICY_SENTINEL);
  const isVertical = orientation === "vertical";
  const isCompanion = peer.category === "companion";
  const keyTool =
    peer.id === "policy_sentinel"
      ? "screen_payload_fields()"
      : peer.id === "agent_customs"
        ? "inspect_customs()"
        : peer.id === "nanda_seal_verifier"
          ? "verify_seal()"
          : peer.id === "shutdown_clerk"
            ? "check_readiness()"
            : "inspect_manifest()";
  return {
    id: peer.id,
    type: "agentNode",
    sourcePosition: isVertical ? Position.Left : Position.Right,
    targetPosition: isVertical ? Position.Left : Position.Left,
    position,
    data: {
      label: peer.name,
      role: options?.role ?? (isCompanion ? "Auditor" : "Peer"),
      kind: "peer",
      origin: isCompanion ? "local companion" : extractHostname(peer.baseUrl),
      manifestUrl: peer.manifestUrl,
      description: peer.description,
      status: "idle",
      latencyMs: null,
      probeMs: null,
      humanWaitMs: null,
      auditLatencyMs: null,
      agents: peer.agents,
      agentTools: peer.agentTools,
      cors: peer.cors,
      keyTool,
      removable: options?.removable ?? !isCompanion,
      orientation,
      slyDataAllowed: options?.slyDataAllowed ?? ["manifest_verdict", "risk_flags"],
    },
  };
}

export function buildPresetGraph(
  presetId: CanvasPresetId,
  orientation: CanvasOrientation = "horizontal",
): { nodes: MeshFlowNode[]; edges: MeshFlowEdge[] } {
  const isVertical = orientation === "vertical";

  if (presetId === "ecosystem") {
    // Genuine 2-hop dependency chain (Orchestrator -> Policy Sentinel -> Agent Customs)
    // plus an independent sibling branch (Orchestrator -> NandaSeal Trust Studio)
    const nodes: MeshFlowNode[] = [
      makeOrchestratorNode(
        orientation,
        isVertical ? { x: 0, y: 0 } : { x: 0, y: 112 },
      ),
      makePeerNode(
        "policy_sentinel",
        orientation,
        isVertical ? { x: 0, y: 208 } : { x: 432, y: 0 },
        { role: "Auditor", removable: false, slyDataAllowed: ["last_audit_summary", "risk_flags"] },
      ),
      makePeerNode(
        "agent_customs",
        orientation,
        isVertical ? { x: 0, y: 416 } : { x: 848, y: 0 },
        { role: "Peer", removable: true, slyDataAllowed: ["manifest_verdict", "risk_flags"] },
      ),
      makePeerNode(
        "nanda_seal_verifier",
        orientation,
        isVertical ? { x: 0, y: 624 } : { x: 432, y: 224 },
        { role: "Peer", removable: true, slyDataAllowed: ["manifest_verdict", "trust_seal"] },
      ),
    ];
    const edges: MeshFlowEdge[] = [
      {
        id: "e-orch-sentinel",
        source: "mesh_orchestrator",
        target: "policy_sentinel",
        type: "labeledMesh",
        label: "audit summary",
        data: {
          baseLabel: "audit summary",
          fullFields: "POST · scrubbed_summary (selected_peer_id, last_audit_summary, active_node_count)",
          allowedFields: ["selected_peer_id", "last_audit_summary", "active_node_count"],
          samplePayload: {
            internal_draft_note: "Private workbench draft note",
            operator_email: "ops-demo@example.invalid",
          },
        },
        style: { stroke: "#64748B", strokeWidth: 1.5 },
      },
      {
        id: "e-sentinel-customs",
        source: "policy_sentinel",
        target: "agent_customs",
        type: "labeledMesh",
        label: "gated dispatch",
        data: {
          baseLabel: "gated dispatch",
          fullFields: "POST · policy-approved handoff (blocked when Policy Sentinel is denied)",
          allowedFields: ["manifest_verdict", "risk_flags"],
          samplePayload: {},
        },
        style: { stroke: "#64748B", strokeWidth: 1.5 },
      },
      {
        id: "e-orch-nandaseal",
        source: "mesh_orchestrator",
        target: "nanda_seal_verifier",
        type: "labeledMesh",
        label: "trust seal",
        data: {
          baseLabel: "trust seal",
          fullFields: "GET · trust_seal (independent sibling branch)",
          allowedFields: ["manifest_verdict", "trust_seal"],
          samplePayload: {},
        },
        style: { stroke: "#64748B", strokeWidth: 1.5 },
      },
    ];
    return { nodes, edges };
  }

  if (presetId === "bench") {
    const nodes: MeshFlowNode[] = [
      makeOrchestratorNode(orientation, { x: 0, y: 0 }),
      makePeerNode(
        "shutdown_clerk",
        orientation,
        isVertical ? { x: 0, y: 208 } : { x: 396, y: 0 },
        { role: "Peer", removable: false, slyDataAllowed: ["manifest_verdict", "risk_flags"] },
      ),
    ];
    const edges: MeshFlowEdge[] = [
      {
        id: "e-orch-shutdown",
        source: "mesh_orchestrator",
        target: "shutdown_clerk",
        type: "labeledMesh",
        label: "manifest bench",
        data: {
          baseLabel: "manifest bench",
          fullFields: "GET · manifest_bench (selected_peer_id, last_audit_summary, active_node_count)",
          allowedFields: ["selected_peer_id", "last_audit_summary", "active_node_count"],
          samplePayload: {
            internal_draft_note: "Private workbench draft note",
            operator_email: "ops-demo@example.invalid",
          },
        },
        style: { stroke: "#64748B", strokeWidth: 1.5 },
      },
    ];
    return { nodes, edges };
  }

  // Default: Compliance Trio — honest 1 -> 2 fan-out matching real concurrent DAG execution
  const nodes: MeshFlowNode[] = [
    makeOrchestratorNode(
      orientation,
      isVertical ? { x: 0, y: 0 } : { x: 0, y: 98 },
    ),
    makePeerNode(
      "policy_sentinel",
      orientation,
      isVertical ? { x: 0, y: 208 } : { x: 444, y: 0 },
      {
        role: "Auditor",
        removable: false,
        slyDataAllowed: ["last_audit_summary", "risk_flags"],
      },
    ),
    makePeerNode(
      "agent_customs",
      orientation,
      isVertical ? { x: 0, y: 416 } : { x: 444, y: 196 },
      {
        role: "Peer",
        removable: true,
        slyDataAllowed: ["manifest_verdict", "risk_flags"],
      },
    ),
  ];
  return { nodes, edges: createInitialEdges() };
}

export function createInitialNodes(
  orientation: CanvasOrientation = "horizontal",
): MeshFlowNode[] {
  return buildPresetGraph("trio", orientation).nodes;
}

export function createInitialEdges(): MeshFlowEdge[] {
  return [
    {
      id: "e-orch-sentinel",
      source: "mesh_orchestrator",
      target: "policy_sentinel",
      type: "labeledMesh",
      label: "audit summary",
      data: {
        baseLabel: "audit summary",
        fullFields: "POST · scrubbed_summary (selected_peer_id, last_audit_summary, active_node_count)",
        allowedFields: ["selected_peer_id", "last_audit_summary", "active_node_count"],
        samplePayload: {
          internal_draft_note: "Private workbench draft note",
          operator_email: "ops-demo@example.invalid",
        },
      },
      style: { stroke: "#64748B", strokeWidth: 1.5 },
    },
    {
      id: "e-orch-customs",
      source: "mesh_orchestrator",
      target: "agent_customs",
      type: "labeledMesh",
      label: "manifest check",
      data: {
        baseLabel: "manifest check",
        fullFields: "GET · manifest_check (manifest_verdict, risk_flags)",
        allowedFields: ["manifest_verdict", "risk_flags"],
        samplePayload: {},
      },
      style: { stroke: "#64748B", strokeWidth: 1.5 },
    },
  ];
}

export function formatMs(ms: number): string {
  return `${Math.round(ms).toLocaleString("en-US")} ms`;
}

export function totalAuditLatencyMs(report: AuditReport): number {
  return Math.round(
    (report.metrics.manifestMs ?? 0) +
      (report.metrics.linksMs ?? 0) +
      (report.metrics.networkMs ?? 0),
  );
}
