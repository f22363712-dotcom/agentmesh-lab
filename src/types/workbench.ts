import { Position, type Edge, type Node } from "@xyflow/react";
import type { AuditReport } from "../core/manifestAuditor";
import type { NodeRunStatus, ToolTrace } from "../core/traceDiff";
import { COMPANION_POLICY_SENTINEL, VERIFIED_PEERS } from "../data/verifiedPeers";

export type WorkbenchMode = "showcase" | "byok";
export type InspectorTab = "chat" | "audit" | "traces";
export type MobilePane = "peers" | "canvas" | "chat" | "audit" | "traces";
export type CanvasOrientation = "horizontal" | "vertical";

export interface MeshEdgeData extends Record<string, unknown> {
  fullFields?: string;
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
  statusNote?: string;
  passCount?: number | null;
  failCount?: number | null;
  removable?: boolean;
  orientation?: CanvasOrientation;
  slyDataAllowed?: string[];
  onAuditNode?: (nodeId: string) => void;
  onRemoveNode?: (nodeId: string) => void;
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
    return { x: 0, y: idx * 188 };
  }
  const col = idx % 3;
  const row = Math.floor(idx / 3);
  return { x: col * 372, y: row * 190 };
}

export function createInitialNodes(
  orientation: CanvasOrientation = "horizontal",
): MeshFlowNode[] {
  const customs = VERIFIED_PEERS.find((p) => p.id === "agent_customs")!;
  const isVertical = orientation === "vertical";
  const handleProps = {
    sourcePosition: isVertical ? Position.Bottom : Position.Right,
    targetPosition: isVertical ? Position.Top : Position.Left,
  };
  return [
    {
      id: "mesh_orchestrator",
      type: "agentNode",
      ...handleProps,
      position: getNodePositionForIndex(0, orientation),
      data: {
        label: "AgentMesh Orchestrator",
        role: "Orchestrator",
        kind: "agent",
        origin: "agentmesh-lab",
        manifestUrl: "./agent-manifest.json",
        description: "Primary front agent coordinating audits, topology checks, and consent-gated dispatches.",
        status: "idle",
        latencyMs: null,
        removable: false,
        orientation,
        slyDataAllowed: ["selected_peer_id", "last_audit_summary", "active_node_count"],
      },
    },
    {
      id: "policy_sentinel",
      type: "agentNode",
      ...handleProps,
      position: getNodePositionForIndex(1, orientation),
      data: {
        label: COMPANION_POLICY_SENTINEL.name,
        role: "Auditor",
        kind: "peer",
        origin: "local companion",
        manifestUrl: COMPANION_POLICY_SENTINEL.manifestUrl,
        description: COMPANION_POLICY_SENTINEL.description,
        status: "idle",
        latencyMs: null,
        removable: false,
        orientation,
        slyDataAllowed: ["last_audit_summary", "risk_flags"],
      },
    },
    {
      id: "agent_customs",
      type: "agentNode",
      ...handleProps,
      position: getNodePositionForIndex(2, orientation),
      data: {
        label: customs.name,
        role: "Peer",
        kind: "peer",
        origin: extractHostname(customs.baseUrl),
        manifestUrl: customs.manifestUrl,
        description: customs.description,
        status: "idle",
        latencyMs: null,
        removable: true,
        orientation,
        slyDataAllowed: ["manifest_verdict", "risk_flags"],
      },
    },
  ];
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
        fullFields: "sly_data allowlist: last_audit_summary, selected_peer_id",
      },
      style: { stroke: "#64748B", strokeWidth: 1.5 },
    },
    {
      id: "e-sentinel-customs",
      source: "policy_sentinel",
      target: "agent_customs",
      type: "labeledMesh",
      label: "manifest check",
      data: {
        fullFields: "sly_data allowlist: risk_flags, manifest_verdict",
      },
      style: { stroke: "#64748B", strokeWidth: 1.5 },
    },
  ];
}

export function totalAuditLatencyMs(report: AuditReport): number {
  return Math.round(
    (report.metrics.manifestMs ?? 0) +
      (report.metrics.linksMs ?? 0) +
      (report.metrics.networkMs ?? 0),
  );
}
