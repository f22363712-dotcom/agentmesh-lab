import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  addEdge,
  Position,
  useEdgesState,
  useNodesState,
  type Connection,
} from "@xyflow/react";
import { GitCompare, MessageSquare, Network, ScanSearch, Users } from "lucide-react";
import { AuditLatencyTab } from "./components/AuditLatencyTab";
import { ChatConsentTab } from "./components/ChatConsentTab";
import { ConsentModal } from "./components/ConsentModal";
import { EdgeContractModal } from "./components/EdgeContractModal";
import { ExportBundleModal } from "./components/ExportBundleModal";
import { HeaderBar } from "./components/HeaderBar";
import { MeshCanvas } from "./components/MeshCanvas";
import { PeerSidebar } from "./components/PeerSidebar";
import { TracesDiffTab } from "./components/TracesDiffTab";
import { compileCanvasBundle } from "./core/bundleExporter";
import { ConsentGate, type ConsentRequest } from "./core/consentGate";
import { auditSiteUrl, type AuditReport } from "./core/manifestAuditor";
import {
  clearAllTraces,
  deleteTrace as _unusedDeleteTrace,
  loadTraces,
  saveTrace,
  type NodeRunStatus,
  type RunSnapshot,
} from "./core/traceDiff";
import {
  COMPANION_POLICY_SENTINEL,
  VERIFIED_PEERS,
  type VerifiedPeerEntry,
} from "./data/verifiedPeers";
import {
  invokePolicySentinelPeer,
  isCurrentOriginLoopback,
  PROVIDER_PRESETS,
  runByokTurn,
  runShowcasePipeline,
  type AgentToolDef,
  type ChatMessage,
} from "./runtime/agentRuntime";
import {
  buildPresetGraph,
  BYOK_STORAGE_KEY,
  CANVAS_PRESETS,
  extractHostname,
  formatMs,
  getNodePositionForIndex,
  resolveAbsoluteManifestUrl,
  totalAuditLatencyMs,
  type CanvasOrientation,
  type CanvasPresetId,
  type ChatTranscriptItem,
  type InspectorTab,
  type MeshFlowEdge,
  type MeshFlowNode,
  type MobilePane,
  type ProbedPeerStats,
  type StoredByokConfig,
  type WorkbenchMode,
} from "./types/workbench";

void _unusedDeleteTrace;

const EMPTY_ALLOWED_FIELDS: readonly string[] = [];
const EMPTY_SAMPLE_PAYLOAD: Readonly<Record<string, string>> = {};

function formatTime(): string {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function loadByokConfig(): StoredByokConfig {
  try {
    if (typeof localStorage === "undefined") {
      return { providerId: "otari", apiKey: "", model: PROVIDER_PRESETS[0].defaultModel };
    }
    const raw = localStorage.getItem(BYOK_STORAGE_KEY);
    if (!raw) {
      return { providerId: "otari", apiKey: "", model: PROVIDER_PRESETS[0].defaultModel };
    }
    const parsed = JSON.parse(raw) as Partial<StoredByokConfig>;
    const preset =
      PROVIDER_PRESETS.find((p) => p.id === parsed.providerId) ?? PROVIDER_PRESETS[0];
    return {
      providerId: preset.id,
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
      model: typeof parsed.model === "string" && parsed.model.trim() ? parsed.model : preset.defaultModel,
    };
  } catch {
    return { providerId: "otari", apiKey: "", model: PROVIDER_PRESETS[0].defaultModel };
  }
}

function detectCanvasOrientation(): CanvasOrientation {
  if (typeof window === "undefined") return "horizontal";
  return window.innerWidth < 768 ? "vertical" : "horizontal";
}

function detectInitialPreset(): CanvasPresetId {
  if (typeof window === "undefined") return "trio";
  try {
    const param = new URLSearchParams(window.location.search).get("preset");
    if (param === "trio" || param === "ecosystem" || param === "bench") return param;
  } catch {
    // ignore URL parse error
  }
  return "trio";
}

export function App() {
  const initialByok = useMemo(() => loadByokConfig(), []);
  const initialOrientation = useMemo(() => detectCanvasOrientation(), []);
  const initialPreset = useMemo(() => detectInitialPreset(), []);
  const initialGraph = useMemo(
    () => buildPresetGraph(initialPreset, initialOrientation),
    [initialOrientation, initialPreset],
  );

  const [mode, setMode] = useState<WorkbenchMode>(initialByok.apiKey ? "byok" : "showcase");
  const [providerId, setProviderId] = useState<string>(initialByok.providerId);
  const [savedApiKey, setSavedApiKey] = useState<string>(initialByok.apiKey);
  const [activeTab, setActiveTab] = useState<InspectorTab>("chat");
  const [mobilePane, setMobilePane] = useState<MobilePane>("canvas");

  const [orientation, setOrientation] = useState<CanvasOrientation>(initialOrientation);
  const [canvasPreset, setCanvasPreset] = useState<CanvasPresetId>(initialPreset);
  const [layoutVersion, setLayoutVersion] = useState(0);

  const [nodes, setNodes, onNodesChange] = useNodesState<MeshFlowNode>(initialGraph.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<MeshFlowEdge>(initialGraph.edges);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [highlightedNodeId, setHighlightedNodeId] = useState<string | null>(null);

  const [peers, setPeers] = useState<VerifiedPeerEntry[]>([...VERIFIED_PEERS]);
  const [probedStats, setProbedStats] = useState<Record<string, ProbedPeerStats>>({});
  const [probingId, setProbingId] = useState<string | null>(null);
  const [isProbingUrl, setIsProbingUrl] = useState(false);
  const [probeError, setProbeError] = useState<string | null>(null);

  const [auditReport, setAuditReport] = useState<AuditReport | null>(null);
  const [auditPeerId, setAuditPeerId] = useState<string>(COMPANION_POLICY_SENTINEL.id);
  const [auditSiteName, setAuditSiteName] = useState<string>("Policy Sentinel");
  const [auditSiteUrlStr, setAuditSiteUrlStr] = useState<string>(
    COMPANION_POLICY_SENTINEL.manifestUrl,
  );
  const [isAuditing, setIsAuditing] = useState(false);
  const probedStatsRef = useRef<Record<string, ProbedPeerStats>>({});
  const auditPeerIdRef = useRef<string>(COMPANION_POLICY_SENTINEL.id);
  const auditSeqRef = useRef(0);
  const auditAbortRef = useRef<AbortController | null>(null);

  const [traces, setTraces] = useState<RunSnapshot[]>(() => loadTraces());
  const [runAId, setRunAId] = useState<string>(() => {
    const initial = loadTraces();
    return initial[1]?.id ?? initial[0]?.id ?? "";
  });
  const [runBId, setRunBId] = useState<string>(() => {
    const initial = loadTraces();
    return initial[0]?.id ?? "";
  });

  const [messages, setMessages] = useState<ChatTranscriptItem[]>([
    {
      id: "welcome-1",
      role: "assistant",
      mode: "showcase",
      timestamp: formatTime(),
      text: "AgentMesh Lab is ready. Run the pipeline to test live peer auditing and human-in-the-loop consent gating, or enter a BYOK API key above for live OpenAI-compatible tool calling.",
    },
  ]);
  const byokHistoryRef = useRef<ChatMessage[]>([]);

  const consentGateRef = useRef<ConsentGate | null>(null);
  if (!consentGateRef.current) {
    consentGateRef.current = new ConsentGate();
  }
  const [pendingConsent, setPendingConsent] = useState<ConsentRequest | null>(null);
  const [consentMinimized, setConsentMinimized] = useState(false);

  const [isRunning, setIsRunning] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [lastRunDurationMs, setLastRunDurationMs] = useState<number | null>(null);
  const [lastRunPresetId, setLastRunPresetId] = useState<CanvasPresetId | null>(null);
  const runAbortRef = useRef<AbortController | null>(null);

  const [exportOpen, setExportOpen] = useState(false);
  const [editingEdgeId, setEditingEdgeId] = useState<string | null>(null);

  const activePreset = useMemo(
    () => PROVIDER_PRESETS.find((p) => p.id === providerId) ?? PROVIDER_PRESETS[0],
    [providerId],
  );

  // Subscribe to ConsentGate pending queue
  useEffect(() => {
    const gate = consentGateRef.current!;
    return gate.subscribe((pending) => {
      const next = pending[0] ?? null;
      setPendingConsent((prev) => {
        if (next && next.id !== prev?.id) {
          setConsentMinimized(false);
        }
        if (!next) {
          setConsentMinimized(false);
        }
        return next;
      });
    });
  }, []);

  // Responsive canvas orientation (TB vertical on mobile < 768px, LR horizontal on desktop)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 767px)");
    const apply = (isNarrow: boolean) => {
      const next: CanvasOrientation = isNarrow ? "vertical" : "horizontal";
      setOrientation((prev) => {
        if (prev === next) return prev;
        const isVert = next === "vertical";
        setNodes((curr) =>
          curr.map((n, idx) => ({
            ...n,
            sourcePosition: isVert ? Position.Left : Position.Right,
            targetPosition: Position.Left,
            position: getNodePositionForIndex(idx, next),
            data: { ...n.data, orientation: next },
          })),
        );
        setLayoutVersion((v) => v + 1);
        return next;
      });
    };
    const onChange = (e: MediaQueryListEvent) => apply(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [setNodes]);

  // Elapsed runtime ticker
  useEffect(() => {
    if (!isRunning) return;
    const start = performance.now();
    const timer = window.setInterval(() => {
      setElapsedMs(Math.round(performance.now() - start));
    }, 80);
    return () => window.clearInterval(timer);
  }, [isRunning]);

  // Update node telemetry helper
  const updateNodeStatus = useCallback(
    (nodeId: string, status: NodeRunStatus, note?: string, latencyMs?: number | null) => {
      setNodes((prev) =>
        prev.map((n) => {
          if (n.id !== nodeId) return n;
          return {
            ...n,
            data: {
              ...n.data,
              status,
              statusNote: note ?? n.data.statusNote,
              ...(latencyMs !== undefined ? { latencyMs } : {}),
            },
          };
        }),
      );
    },
    [setNodes],
  );

  // Live audit runner with monotonic sequence guard so slower requests never clobber active panel state
  const runAuditForTarget = useCallback(
    async (
      peerId: string,
      siteName: string,
      manifestUrl: string,
      options?: { switchTab?: boolean; addIfCustom?: boolean },
    ): Promise<AuditReport | null> => {
      const seq = ++auditSeqRef.current;
      auditAbortRef.current?.abort();
      const controller = new AbortController();
      auditAbortRef.current = controller;

      setIsAuditing(true);
      setProbingId(peerId);
      setProbeError(null);
      const prevPeerId = auditPeerIdRef.current;
      auditPeerIdRef.current = peerId;
      const cachedPeerStats = probedStatsRef.current[peerId];
      if (cachedPeerStats) {
        setAuditReport(cachedPeerStats.report);
      } else {
        setAuditReport((prev) => (prevPeerId === peerId ? prev : null));
      }
      setAuditPeerId(peerId);
      setAuditSiteName(siteName);
      setAuditSiteUrlStr(manifestUrl);

      if (options?.switchTab !== false) {
        setActiveTab("audit");
        setMobilePane("audit");
      }

      const absUrl = resolveAbsoluteManifestUrl(manifestUrl);
      try {
        const report = await auditSiteUrl(absUrl, {
          allowLoopback: isCurrentOriginLoopback(),
          timeoutMs: 8000,
          signal: controller.signal,
        });
        const totalMs = totalAuditLatencyMs(report);
        const isCurrent = seq === auditSeqRef.current;

        if (isCurrent) {
          setAuditReport(report);
        }

        if (report.failCount > 0 && report.checks[0]?.code === "S1" && report.checks[0]?.status === "FAIL") {
          if (isCurrent) {
            setProbeError(
              `${report.checks[0].evidence} Use a public HTTPS manifest URL or switch to the local Policy Sentinel peer.`,
            );
          }
          return report;
        }

        if (!isCurrent || controller.signal.aborted) {
          return report;
        }

        probedStatsRef.current = {
          ...probedStatsRef.current,
          [peerId]: { report, totalMs },
        };
        setProbedStats((prev) => ({
          ...prev,
          [peerId]: { report, totalMs },
        }));

        // Sync audit badges & separate auditLatencyMs without overwriting pipeline latencyMs
        setNodes((prev) =>
          prev.map((n) =>
            n.id === peerId
              ? {
                  ...n,
                  data: {
                    ...n.data,
                    auditLatencyMs: totalMs,
                    passCount: report.passCount,
                    failCount: report.failCount,
                  },
                }
              : n,
          ),
        );

        if (options?.addIfCustom && report.failCount === 0) {
          const host = extractHostname(absUrl);
          const customId = peerId;
          setPeers((prev) =>
            prev.some((p) => p.id === customId)
              ? prev
              : [
                  ...prev,
                  {
                    id: customId,
                    name: siteName,
                    category: "community",
                    description: `Probed custom site at ${host}.`,
                    baseUrl: absUrl.replace(/agent-manifest\.json$/i, ""),
                    manifestUrl: absUrl,
                    networkName: customId,
                    frontMan: "front_agent",
                    networkUrl: absUrl,
                    agents: report.metrics.agentCount || 1,
                    agentTools: report.metrics.toolCount || 0,
                    hasBridge: false,
                    peerPolicy: "peer_policy:probed",
                    baselineManifestMs: report.metrics.manifestMs ?? 0,
                    baselineNetworkMs: report.metrics.networkMs ?? 0,
                    cors: report.metrics.manifestCors ?? "none",
                  },
                ],
          );
          setNodes((prev) => {
            if (prev.some((n) => n.id === customId)) return prev;
            const offset = prev.length;
            return [
              ...prev,
              {
                id: customId,
                type: "agentNode",
                sourcePosition: orientation === "vertical" ? Position.Left : Position.Right,
                targetPosition: Position.Left,
                position: getNodePositionForIndex(offset, orientation),
                data: {
                  label: siteName,
                  role: "Peer",
                  kind: "peer",
                  origin: host,
                  manifestUrl: absUrl,
                  description: `Probed peer (${host})`,
                  status: "done",
                  latencyMs: totalMs,
                  passCount: report.passCount,
                  failCount: report.failCount,
                  removable: true,
                  orientation,
                  slyDataAllowed: ["manifest_verdict", "risk_flags"],
                },
              },
            ];
          });
          setEdges((prev) =>
            prev.some((e) => e.target === customId)
              ? prev
              : [
                  ...prev,
                  {
                    id: `e-orch-${customId}`,
                    source: "mesh_orchestrator",
                    target: customId,
                    type: "labeledMesh",
                    label: "manifest verdict",
                    data: {
                      baseLabel: "manifest verdict",
                      fullFields: "sly_data allowlist: manifest_verdict, risk_flags",
                      allowedFields: ["manifest_verdict", "risk_flags"],
                      samplePayload: {},
                    },
                    style: { stroke: "#64748B", strokeWidth: 1.5 },
                  },
                ],
          );
        }

        return report;
      } catch (err) {
        if (seq === auditSeqRef.current) {
          const msg = err instanceof Error ? err.message : String(err);
          setProbeError(
            `Could not fetch manifest (${msg}). This origin may block CORS or be offline. Try Policy Sentinel instead.`,
          );
        }
        return null;
      } finally {
        if (seq === auditSeqRef.current) {
          setIsAuditing(false);
          setProbingId(null);
          auditAbortRef.current = null;
        }
      }
    },
    [orientation, setEdges, setNodes],
  );

  // Add peer from sidebar registry
  const handleAddPeerToCanvas = useCallback(
    (peer: VerifiedPeerEntry) => {
      setNodes((prev) => {
        if (prev.some((n) => n.id === peer.id)) return prev;
        const idx = prev.length;
        const stats = probedStats[peer.id];
        return [
          ...prev,
          {
            id: peer.id,
            type: "agentNode",
            sourcePosition: orientation === "vertical" ? Position.Left : Position.Right,
            targetPosition: Position.Left,
            position: getNodePositionForIndex(idx, orientation),
            data: {
              label: peer.name,
              role: peer.category === "companion" ? "Auditor" : "Peer",
              kind: "peer",
              origin: peer.category === "companion" ? "local companion" : extractHostname(peer.baseUrl),
              manifestUrl: peer.manifestUrl,
              description: peer.description,
              status: "idle",
              latencyMs: null,
              auditLatencyMs: stats?.totalMs ?? null,
              passCount: stats?.report.passCount ?? null,
              failCount: stats?.report.failCount ?? null,
              removable: peer.category !== "companion",
              orientation,
              slyDataAllowed: ["last_audit_summary", "risk_flags"],
            },
          },
        ];
      });
      setEdges((prev) => {
        if (prev.some((e) => e.target === peer.id)) return prev;
        return [
          ...prev,
          {
            id: `e-orch-${peer.id}`,
            source: "mesh_orchestrator",
            target: peer.id,
            type: "labeledMesh",
            label: "peer check",
            data: {
              baseLabel: "peer check",
              fullFields: "sly_data allowlist: last_audit_summary, risk_flags",
              allowedFields: ["last_audit_summary", "risk_flags"],
              samplePayload: {},
            },
            style: { stroke: "#64748B", strokeWidth: 1.5 },
          },
        ];
      });
      setMobilePane("canvas");
    },
    [orientation, probedStats, setEdges, setNodes],
  );

  // Remove custom node handler
  const handleRemoveNode = useCallback(
    (nodeId: string) => {
      setNodes((prev) => prev.filter((n) => n.id !== nodeId));
      setEdges((prev) => prev.filter((e) => e.source !== nodeId && e.target !== nodeId));
      if (selectedNodeId === nodeId) setSelectedNodeId(null);
    },
    [selectedNodeId, setEdges, setNodes],
  );

  // Node audit button handler
  const handleAuditNode = useCallback(
    (nodeId: string) => {
      const node = nodes.find((n) => n.id === nodeId);
      if (!node) return;
      void runAuditForTarget(node.id, node.data.label, node.data.manifestUrl, {
        switchTab: true,
      });
    },
    [nodes, runAuditForTarget],
  );

  // Hydrate node action callbacks & active handle visibility without mutating topology
  const handleReviewGate = useCallback(() => {
    setConsentMinimized(false);
  }, []);

  const hydratedNodes = useMemo(() => {
    const incomingIds = new Set(edges.map((e) => e.target));
    const outgoingIds = new Set(edges.map((e) => e.source));
    return nodes.map((node) => ({
      ...node,
      data: {
        ...node.data,
        hasIncoming: incomingIds.has(node.id),
        hasOutgoing: outgoingIds.has(node.id),
        onAuditNode: handleAuditNode,
        onRemoveNode: handleRemoveNode,
        onReviewGate: handleReviewGate,
      },
    }));
  }, [edges, handleAuditNode, handleRemoveNode, handleReviewGate, nodes]);

  // Probe custom URL handler
  const handleProbeCustomUrl = useCallback(
    async (rawUrl: string) => {
      setIsProbingUrl(true);
      setProbeError(null);
      try {
        let host = "custom_peer";
        try {
          const parsed = new URL(rawUrl);
          host = parsed.hostname;
        } catch {
          setProbeError(`"${rawUrl}" is not a valid URL. Enter a full https:// address.`);
          return;
        }
        const safeId = `custom_${host.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`;
        await runAuditForTarget(safeId, host, rawUrl, {
          switchTab: true,
          addIfCustom: true,
        });
      } finally {
        setIsProbingUrl(false);
      }
    },
    [runAuditForTarget],
  );

  const handleUsePolicySentinel = useCallback(() => {
    setProbeError(null);
    void runAuditForTarget(
      COMPANION_POLICY_SENTINEL.id,
      COMPANION_POLICY_SENTINEL.name,
      COMPANION_POLICY_SENTINEL.manifestUrl,
      { switchTab: true },
    );
  }, [runAuditForTarget]);

  const handleConnect = useCallback(
    (connection: Connection) => {
      setEdges((eds) =>
        addEdge(
          {
            ...connection,
            type: "labeledMesh",
            label: "context",
            data: {
              baseLabel: "context",
              fullFields: "scrubbed_context (selected_peer_id, last_audit_summary)",
              allowedFields: ["selected_peer_id", "last_audit_summary"],
              samplePayload: {},
            },
            style: { stroke: "#64748B", strokeWidth: 1.5 },
          },
          eds,
        ),
      );
    },
    [setEdges],
  );

  const handleEditEdge = useCallback((edgeId: string) => {
    setEditingEdgeId(edgeId);
  }, []);

  const lastEditedEdgeIdRef = useRef<string | null>(null);

  const handleSaveEdgeContract = useCallback(
    (edgeId: string, allowedFields: string[], samplePayload: Record<string, string>) => {
      const targetEdge = edges.find((e) => e.id === edgeId);
      const sourceNodeId = targetEdge?.source ?? null;
      lastEditedEdgeIdRef.current = edgeId;
      const cleanAllow = allowedFields.filter((f) => f.trim() && !f.includes("*"));
      setEdges((prev) =>
        prev.map((edge) => {
          if (edge.id !== edgeId) return edge;
          const baseLabel =
            edge.data?.baseLabel ??
            (typeof edge.label === "string"
              ? edge.label.replace(/\s*·\s*\d+\s*fields?$/i, "").replace(/\s*·\s*\d+f$/i, "").trim()
              : "context");
          const fieldSummary =
            cleanAllow.length > 0 ? cleanAllow.join(", ") : "none (deny-by-default)";
          return {
            ...edge,
            label: `${baseLabel} · ${cleanAllow.length} ${cleanAllow.length === 1 ? "field" : "fields"}`,
            data: {
              ...edge.data,
              baseLabel,
              allowedFields: [...cleanAllow],
              samplePayload: { ...samplePayload },
              fullFields: `sly_data allowlist: ${fieldSummary}`,
            },
          };
        }),
      );
      if (sourceNodeId) {
        setNodes((prev) =>
          prev.map((n) =>
            n.id === sourceNodeId && n.data.kind === "agent"
              ? {
                  ...n,
                  data: {
                    ...n.data,
                    slyDataAllowed: [...cleanAllow],
                  },
                }
              : n,
          ),
        );
      }
    },
    [edges, setEdges, setNodes],
  );

  const handleClearTraces = useCallback(() => {
    const empty = clearAllTraces();
    setTraces(empty);
    setRunAId("");
    setRunBId("");
    setLastRunDurationMs(null);
  }, []);

  const applyPresetGraph = useCallback(
    (presetId: CanvasPresetId) => {
      const next = buildPresetGraph(presetId, orientation);
      const hydrated = next.nodes.map((n) => {
        const stats = probedStats[n.id];
        if (!stats) return n;
        return {
          ...n,
          data: {
            ...n.data,
            auditLatencyMs: stats.totalMs,
            passCount: stats.report.passCount,
            failCount: stats.report.failCount,
          },
        };
      });
      setCanvasPreset(presetId);
      setNodes(hydrated);
      setEdges(next.edges);
      setSelectedNodeId(null);
      setLayoutVersion((v) => v + 1);
    },
    [orientation, probedStats, setEdges, setNodes],
  );

  const handleResetLayout = useCallback(() => {
    applyPresetGraph(canvasPreset);
  }, [canvasPreset, applyPresetGraph]);

  const appendMessage = useCallback((item: Omit<ChatTranscriptItem, "id" | "timestamp">) => {
    setMessages((prev) => [
      ...prev,
      {
        ...item,
        id: `msg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: formatTime(),
      },
    ]);
  }, []);

  const recordTraceSnapshot = useCallback((snapshot: RunSnapshot) => {
    const updated = saveTrace(snapshot);
    setTraces(updated);
    setRunBId(snapshot.id);
    setRunAId((prevA) => {
      if (updated.length >= 2) {
        return updated[1].id;
      }
      return prevA || snapshot.id;
    });
    setLastRunDurationMs(snapshot.machineDurationMs ?? snapshot.totalDurationMs);
    setLastRunPresetId(canvasPreset);
  }, [canvasPreset]);

  // Persist selected BYOK provider across reloads
  const handleProviderChange = useCallback(
    (nextProviderId: string) => {
      const preset = PROVIDER_PRESETS.find((p) => p.id === nextProviderId) ?? PROVIDER_PRESETS[0];
      setProviderId(preset.id);
      try {
        localStorage.setItem(
          BYOK_STORAGE_KEY,
          JSON.stringify({
            providerId: preset.id,
            apiKey: savedApiKey,
            model: preset.defaultModel,
          } satisfies StoredByokConfig),
        );
      } catch {
        // Ignore storage write errors cleanly
      }
    },
    [savedApiKey],
  );

  // Save BYOK key (accept any non-empty key, switch mode cleanly to BYOK Live LLM)
  const handleSaveKey = useCallback(
    (apiKey: string, nextProviderId: string) => {
      const preset = PROVIDER_PRESETS.find((p) => p.id === nextProviderId) ?? PROVIDER_PRESETS[0];
      setSavedApiKey(apiKey);
      setProviderId(preset.id);
      setMode("byok");
      try {
        localStorage.setItem(
          BYOK_STORAGE_KEY,
          JSON.stringify({
            providerId: preset.id,
            apiKey,
            model: preset.defaultModel,
          } satisfies StoredByokConfig),
        );
      } catch {
        // Ignore storage write errors cleanly
      }
      appendMessage({
        role: "assistant",
        mode: "byok",
        text: `Saved API key locally for ${preset.label} (${preset.defaultModel}). Switched to BYOK Live LLM mode. Your key is stored only in this browser and sent strictly to ${preset.baseUrl}.`,
      });
    },
    [appendMessage],
  );

  // Record dispatch callback exposed to site-actions.js
  const recordDispatch = useCallback(
    (info: { receiptId: string; peerId: string; request: string }) => {
      appendMessage({
        role: "assistant",
        mode,
        text: `Dispatched receipt ${info.receiptId} to ${info.peerId}: ${info.request}`,
      });
    },
    [appendMessage, mode],
  );

  // Sync globalThis.__AGENTMESH_STATE__ reactively for public/site-actions.js
  useEffect(() => {
    const g = globalThis as Record<string, unknown>;
    g.__AGENTMESH_STATE__ = {
      activePreset: canvasPreset,
      nodes: nodes.map((n) => ({
        id: n.id,
        label: n.data.label,
        kind: n.data.kind,
        role: n.data.role === "Orchestrator" ? "front_man" : n.data.role.toLowerCase(),
      })),
      edges: edges.map((e) => ({ source: e.source, target: e.target })),
      traces: traces.map((t) => ({
        id: t.id,
        durationMs: t.totalDurationMs,
        status: t.status,
      })),
      recordDispatch,
      getAuditReport: () => auditReport,
    };
  }, [auditReport, canvasPreset, edges, nodes, recordDispatch, traces]);

  // Build live tool definitions for BYOK mode
  const buildByokTools = useCallback((): AgentToolDef[] => {
    return [
      {
        name: "website_inspect_site_manifest",
        description: `Fetch and audit an agent-manifest.json and its declared network file. Omit url or pass "${resolveAbsoluteManifestUrl("./agent-manifest.json")}" to inspect AgentMesh Lab itself; pass a real HTTPS peer URL otherwise.`,
        effect: "read",
        parameters: {
          type: "object",
          properties: { url: { type: "string", description: "Target HTTPS manifest URL (omit to inspect AgentMesh Lab's own manifest)." } },
          additionalProperties: false,
        },
        execute: async (args) => {
          const target =
            typeof args.url === "string" && args.url.trim()
              ? args.url.trim()
              : resolveAbsoluteManifestUrl("./agent-manifest.json");
          const peerId = target.includes("policy-sentinel") ? "policy_sentinel" : "inspected_peer";
          const report = await runAuditForTarget(peerId, extractHostname(target), target, {
            switchTab: false,
          });
          return report
            ? {
                url: target,
                verdict: report.verdict,
                passCount: report.passCount,
                warnCount: report.warnCount,
                failCount: report.failCount,
                manifestMs: report.metrics.manifestMs,
                cors: report.metrics.manifestCors,
              }
            : { error: "Audit failed" };
        },
      },
      {
        name: "website_benchmark_site_latency",
        description: "Measure manifest fetch latency (ms) across target URLs.",
        effect: "read",
        parameters: {
          type: "object",
          properties: { urls: { type: "array", items: { type: "string" } } },
          additionalProperties: false,
        },
        execute: async (args) => {
          const list = Array.isArray(args.urls) && args.urls.length > 0
            ? (args.urls as string[]).slice(0, 4)
            : [resolveAbsoluteManifestUrl(COMPANION_POLICY_SENTINEL.manifestUrl)];
          const results = [];
          for (const url of list) {
            const report = await auditSiteUrl(url, {
              allowLoopback: isCurrentOriginLoopback(),
              timeoutMs: 6000,
            });
            results.push({
              url,
              verdict: report.verdict,
              totalMs: totalAuditLatencyMs(report),
            });
          }
          return { results };
        },
      },
      {
        name: "website_list_canvas_nodes",
        description: "List nodes and edges currently on the AgentMesh Lab canvas.",
        effect: "read",
        parameters: { type: "object", properties: {}, additionalProperties: false },
        execute: () => ({
          nodes: nodes.map((n) => ({ id: n.id, label: n.data.label, role: n.data.role })),
          edges: edges.map((e) => ({ source: e.source, target: e.target })),
        }),
      },
      {
        name: "website_compare_run_traces",
        description: "Compare two execution traces (by runAId / runBId, or the latest two when omitted) for latency and status deltas.",
        effect: "read",
        parameters: {
          type: "object",
          properties: {
            runAId: { type: "string" },
            runBId: { type: "string" },
          },
          additionalProperties: false,
        },
        execute: (args) => {
          if (traces.length < 2) {
            return { comparable: false, traceCount: traces.length };
          }
          const reqA = typeof args.runAId === "string" && args.runAId.trim() ? args.runAId.trim() : null;
          const reqB = typeof args.runBId === "string" && args.runBId.trim() ? args.runBId.trim() : null;
          const traceA = reqA ? traces.find((t) => t.id === reqA) : traces[1];
          const traceB = reqB ? traces.find((t) => t.id === reqB) : traces[0];
          if (!traceA || !traceB) {
            return {
              comparable: false,
              reason: "Requested trace ID not found.",
              availableIds: traces.map((t) => t.id),
            };
          }
          return {
            comparable: true,
            runAId: traceA.id,
            runBId: traceB.id,
            statusA: traceA.status,
            statusB: traceB.status,
            durationAMs: traceA.totalDurationMs,
            durationBMs: traceB.totalDurationMs,
            deltaMs: traceB.totalDurationMs - traceA.totalDurationMs,
          };
        },
      },
      {
        name: "website_export_network_bundle",
        description: "Compile the canvas topology into a preview bundle with self-audit summary.",
        effect: "read",
        parameters: {
          type: "object",
          properties: { networkName: { type: "string" } },
          additionalProperties: false,
        },
        execute: (args) => {
          const compiled = compileCanvasBundle(
            nodes.map((n) => ({
              id: n.id,
              label: n.data.label,
              kind: n.data.kind,
              role:
                n.data.role === "Orchestrator"
                  ? "front_man"
                  : n.data.kind === "peer"
                    ? "peer"
                    : "specialist",
              description: n.data.description,
              peerUrl:
                n.data.kind === "peer"
                  ? resolveAbsoluteManifestUrl(n.data.manifestUrl).replace(/agent-manifest\.json$/i, "")
                  : undefined,
              slyDataAllowed: n.data.slyDataAllowed,
            })),
            edges.map((e) => ({
              source: e.source,
              target: e.target,
              allowedFields: e.data?.allowedFields,
            })),
            { networkName: typeof args.networkName === "string" ? args.networkName : "agentmesh_export" },
          );
          return {
            slug: compiled.slug,
            frontMan: compiled.frontMan,
            files: Object.keys(compiled.files),
            failCount: compiled.selfAudit.failCount,
          };
        },
      },
      {
        name: "website_dispatch_peer_workflow",
        description: "Dispatch a consent-gated workflow payload to an approved peer network (invokes live Policy Sentinel bridge/module or live peer manifest probe).",
        effect: "irreversible",
        allowedFields: ["peerId", "request", "fields"],
        targetOrigin: resolveAbsoluteManifestUrl(COMPANION_POLICY_SENTINEL.manifestUrl),
        parameters: {
          type: "object",
          properties: {
            peerId: { type: "string" },
            request: { type: "string" },
            fields: { type: "object" },
          },
          required: ["peerId", "request"],
          additionalProperties: false,
        },
        execute: async (sanitizedArgs) => {
          const requestedId =
            typeof sanitizedArgs.peerId === "string" && sanitizedArgs.peerId.trim()
              ? sanitizedArgs.peerId.trim()
              : COMPANION_POLICY_SENTINEL.id;
          const reqText =
            typeof sanitizedArgs.request === "string" && sanitizedArgs.request.trim()
              ? sanitizedArgs.request.trim()
              : "Compliance review";
          const safeFields =
            sanitizedArgs.fields &&
            typeof sanitizedArgs.fields === "object" &&
            !Array.isArray(sanitizedArgs.fields)
              ? (sanitizedArgs.fields as Record<string, unknown>)
              : {};

          const canvasPeer = nodes.find((n) => n.id === requestedId && n.data.kind === "peer");
          const registryPeer = VERIFIED_PEERS.find((p) => p.id === requestedId);
          const resolvedPeerId = canvasPeer?.id ?? registryPeer?.id ?? requestedId;
          const resolvedManifestUrl = resolveAbsoluteManifestUrl(
            canvasPeer?.data.manifestUrl ??
              registryPeer?.manifestUrl ??
              COMPANION_POLICY_SENTINEL.manifestUrl,
          );
          const peerEdge = edges.find((e) => e.target === resolvedPeerId);
          const edgeAllowlist = Array.isArray(peerEdge?.data?.allowedFields)
            ? peerEdge.data.allowedFields
            : ["selected_peer_id", "last_audit_summary"];
          const isExternalTarget = resolvedPeerId !== COMPANION_POLICY_SENTINEL.id;

          if (!canvasPeer && !registryPeer) {
            return {
              ok: false,
              peerId: resolvedPeerId,
              error: `Unknown peer "${resolvedPeerId}". Register or add it to the canvas first.`,
            };
          }

          // Re-verify per-peer origin & edge allowlist dynamically so ConsentModal never spoofs origin
          const gateCheck = await consentGateRef.current!.request({
            actionName: "dispatch_peer_workflow",
            targetOrigin: resolvedManifestUrl,
            effect: "irreversible",
            args: safeFields,
            allowedFields: edgeAllowlist,
            reason: isExternalTarget
              ? `Confirm cross-site dispatch to ${canvasPeer?.data.label ?? registryPeer?.name ?? resolvedPeerId} against edge allowlist.`
              : "Confirm scrubbed outbound fields for Policy Sentinel screening.",
          });
          if (gateCheck.decision !== "approved") {
            return {
              status: "cancelled",
              peerId: resolvedPeerId,
              targetUrl: resolvedManifestUrl,
            };
          }
          const approvedFields = gateCheck.sanitizedArgs;
          const receiptId = `mesh-${Date.now().toString(36)}`;

          if (!isExternalTarget) {
            const sentinelRes = await invokePolicySentinelPeer({
              payload: approvedFields,
              allowedFields: edgeAllowlist,
            });
            recordDispatch({ receiptId, peerId: resolvedPeerId, request: reqText });
            return {
              receiptId,
              peerId: resolvedPeerId,
              targetUrl: resolvedManifestUrl,
              mode: sentinelRes.mode,
              riskLevel: sentinelRes.riskLevel,
              findingsCount: sentinelRes.findingsCount,
              safeFields: sentinelRes.safeFields,
              flaggedFields: sentinelRes.flaggedFields,
              latencyMs: sentinelRes.latencyMs,
              dispatchedAt: new Date().toISOString(),
            };
          }

          const probeStart = performance.now();
          const report = await auditSiteUrl(resolvedManifestUrl, {
            allowLoopback: isCurrentOriginLoopback(),
            timeoutMs: 6000,
          });
          const latencyMs = Math.max(1, Math.round(performance.now() - probeStart));
          recordDispatch({ receiptId, peerId: resolvedPeerId, request: reqText });
          return {
            receiptId,
            peerId: resolvedPeerId,
            targetUrl: resolvedManifestUrl,
            mode: "live_peer_probe",
            verdict: report.verdict,
            passCount: report.passCount,
            failCount: report.failCount,
            forwardedFieldNames: Object.keys(approvedFields),
            latencyMs,
            dispatchedAt: new Date().toISOString(),
          };
        },
      },
    ];
  }, [edges, nodes, recordDispatch, runAuditForTarget, traces]);

  // Execute Showcase pipeline (zero-key deterministic + live probe + real HITL consent gate)
  const executeShowcaseRun = useCallback(
    async (
      promptText: string,
      runOptions?: {
        isCanary?: boolean;
        candidatePayload?: Record<string, unknown>;
        allowedFields?: readonly string[];
        label?: string;
      },
    ) => {
      if (isRunning) return;
      const controller = new AbortController();
      runAbortRef.current = controller;
      setIsRunning(true);
      setActiveTab("chat");
      setElapsedMs(0);

      appendMessage({ role: "user", mode: "showcase", text: promptText });

      // Reset run statuses cleanly before run (preserve previously synced audit badges)
      setNodes((prev) =>
        prev.map((n) => ({
          ...n,
          data: {
            ...n.data,
            status: "idle",
            latencyMs: null,
            probeMs: null,
            humanWaitMs: null,
            statusNote: undefined,
          },
        })),
      );

      const canvasNodeInputs = nodes.map((n) => ({
        id: n.id,
        label: n.data.label,
        kind: n.data.kind,
        manifestUrl: n.data.manifestUrl,
      }));
      const canvasEdgeInputs = edges.map((e) => ({
        source: e.source,
        target: e.target,
      }));
      const peerNodeIds = new Set(
        nodes.filter((n) => n.id !== "mesh_orchestrator" && n.data.kind === "peer").map((n) => n.id),
      );
      const firstPeer = nodes.find((n) => n.id !== "mesh_orchestrator" && n.data.kind === "peer");
      const targetPeerId = firstPeer?.id ?? "policy_sentinel";
      const editedEdge = lastEditedEdgeIdRef.current
        ? edges.find((e) => e.id === lastEditedEdgeIdRef.current)
        : undefined;
      const dispatchPeerId = peerNodeIds.has("policy_sentinel")
        ? "policy_sentinel"
        : targetPeerId;
      const activeEdge =
        (editedEdge && peerNodeIds.has(editedEdge.target) ? editedEdge : undefined) ??
        edges.find((e) => e.target === dispatchPeerId);
      const edgeAllowed = activeEdge?.data?.allowedFields;
      const edgePayload = activeEdge?.data?.samplePayload ?? {};
      const baseCandidatePayload: Record<string, unknown> = {
        selected_peer_id: targetPeerId,
        last_audit_summary: `Canvas audit (${nodes.length} sites / ${edges.length} links)`,
        active_node_count: nodes.length,
        ...edgePayload,
      };
      const effectivePresetLabel = runOptions?.isCanary
        ? "Canary"
        : (CANVAS_PRESETS.find((p) => p.id === canvasPreset)?.shortLabel ?? "Mesh");

      try {
        const snapshot = await runShowcasePipeline({
          prompt: promptText,
          consentGate: consentGateRef.current!,
          signal: controller.signal,
          allowLoopback: isCurrentOriginLoopback(),
          canvasNodes: canvasNodeInputs,
          canvasEdges: canvasEdgeInputs,
          isCanary: runOptions?.isCanary,
          label: runOptions?.label,
          presetId: canvasPreset,
          presetLabel: effectivePresetLabel,
          candidatePayload: runOptions?.candidatePayload ?? baseCandidatePayload,
          allowedFields:
            runOptions?.allowedFields ??
            (Array.isArray(edgeAllowed)
              ? edgeAllowed
              : [
                  "selected_peer_id",
                  "last_audit_summary",
                  "active_node_count",
                  "operator_email",
                ]),
          onAuditReport: (peerUrl, report, totalMs, peerId) => {
            const matchedPeer =
              (peerId ? nodes.find((n) => n.id === peerId) : undefined) ??
              VERIFIED_PEERS.find((p) => p.manifestUrl === peerUrl);
            const peerKey = peerId ?? matchedPeer?.id ?? targetPeerId;
            probedStatsRef.current = {
              ...probedStatsRef.current,
              [peerKey]: { report, totalMs },
            };
            setProbedStats((prev) => ({
              ...prev,
              [peerKey]: { report, totalMs },
            }));
            setNodes((prev) =>
              prev.map((n) =>
                n.id === peerKey
                  ? {
                      ...n,
                      data: {
                        ...n.data,
                        passCount: report.passCount,
                        failCount: report.failCount,
                        auditLatencyMs: totalMs,
                      },
                    }
                  : n,
              ),
            );
          },
          onNodeStatus: (nodeId, status, note) => {
            if (peerNodeIds.has(nodeId)) {
              updateNodeStatus(nodeId, status, note);
            } else if (
              nodeId === "mesh_orchestrator" ||
              nodeId === "composer_planner" ||
              nodeId === "regression_analyst" ||
              nodeId === "spec_auditor"
            ) {
              updateNodeStatus("mesh_orchestrator", status, note);
            }
          },
        });

        // Update exact machine probeMs vs humanWaitMs & terminal statuses from trace
        const traceByNode = new Map(snapshot.nodeTraces.map((t) => [t.nodeId, t]));
        const audTrace = traceByNode.get("spec_auditor");
        const auditFailByPeer = new Map<string, number>();
        if (audTrace) {
          for (const tc of audTrace.toolCalls) {
            const pid = typeof tc.args.peerId === "string" ? tc.args.peerId : undefined;
            if (pid && typeof tc.auditFailCount === "number") {
              auditFailByPeer.set(pid, tc.auditFailCount);
            }
          }
        }

        setNodes((prev) =>
          prev.map((n) => {
            const nodeTrace = traceByNode.get(n.id);
            if (nodeTrace) {
              const failCount = auditFailByPeer.get(n.id);
              const machineMs = nodeTrace.probeMs ?? nodeTrace.latencyMs;
              return {
                ...n,
                data: {
                  ...n.data,
                  status: nodeTrace.status,
                  statusNote:
                    nodeTrace.status === "skipped"
                      ? nodeTrace.outputText.replace(/^Skipped:\s*/i, "")
                      : n.data.statusNote,
                  latencyMs: machineMs,
                  probeMs: machineMs,
                  humanWaitMs: nodeTrace.humanWaitMs ?? 0,
                  ...(failCount !== undefined ? { failCount } : {}),
                },
              };
            }
            return n;
          }),
        );

        recordTraceSnapshot(snapshot);

        const seenTcIds = new Set<string>();
        const toolCalls = snapshot.nodeTraces
          .flatMap((t) => t.toolCalls)
          .filter((tc) => {
            if (seenTcIds.has(tc.id)) return false;
            seenTcIds.add(tc.id);
            return true;
          });
        appendMessage({
          role: "assistant",
          mode: "showcase",
          text: snapshot.finalOutput,
          toolCalls,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        updateNodeStatus("mesh_orchestrator", "error", msg);
        appendMessage({
          role: "assistant",
          mode: "showcase",
          isError: true,
          text: `Pipeline stopped: ${msg}`,
          recoveryActionLabel: "Inspect Policy Sentinel",
          onRecovery: handleUsePolicySentinel,
        });
      } finally {
        runAbortRef.current = null;
        setIsRunning(false);
      }
    },
    [
      appendMessage,
      canvasPreset,
      edges,
      handleUsePolicySentinel,
      isRunning,
      nodes,
      recordTraceSnapshot,
      setNodes,
      updateNodeStatus,
    ],
  );

  // Execute BYOK live turn
  const executeByokPrompt = useCallback(
    async (promptText: string) => {
      if (isRunning) return;
      if (!savedApiKey) {
        appendMessage({
          role: "assistant",
          mode: "byok",
          isError: true,
          text: "No API key saved yet. Enter your provider key in the top bar and click Save Key, or switch to Showcase (No Key).",
        });
        return;
      }

      const controller = new AbortController();
      runAbortRef.current = controller;
      setIsRunning(true);
      setActiveTab("chat");
      setElapsedMs(0);

      appendMessage({ role: "user", mode: "byok", text: promptText });
      updateNodeStatus("mesh_orchestrator", "running", `Calling ${activePreset.label}`);

      try {
        const result = await runByokTurn({
          baseUrl: activePreset.baseUrl,
          apiKey: savedApiKey,
          model: activePreset.defaultModel,
          history: byokHistoryRef.current,
          userPrompt: promptText,
          tools: buildByokTools(),
          consentGate: consentGateRef.current!,
          signal: controller.signal,
          onNodeStatus: (nodeId, status, note) => {
            if (nodeId === "policy_sentinel") {
              updateNodeStatus("policy_sentinel", status, note);
            } else {
              updateNodeStatus("mesh_orchestrator", status, note);
            }
          },
        });

        byokHistoryRef.current = result.messages;
        recordTraceSnapshot(result.trace);
        updateNodeStatus(
          "mesh_orchestrator",
          result.trace.status === "error"
            ? "error"
            : result.trace.status === "cancelled"
              ? "cancelled"
              : "done",
          "Turn finished",
          result.trace.totalDurationMs,
        );

        const toolCalls = result.trace.nodeTraces.flatMap((t) => t.toolCalls);
        appendMessage({
          role: "assistant",
          mode: "byok",
          isError: result.trace.status === "error",
          text: result.assistantText || "(Empty reply)",
          toolCalls,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        updateNodeStatus("mesh_orchestrator", "error", msg);
        appendMessage({
          role: "assistant",
          mode: "byok",
          isError: true,
          text: `BYOK request failed: ${msg}`,
        });
      } finally {
        runAbortRef.current = null;
        setIsRunning(false);
      }
    },
    [
      activePreset.baseUrl,
      activePreset.defaultModel,
      activePreset.label,
      appendMessage,
      buildByokTools,
      isRunning,
      recordTraceSnapshot,
      savedApiKey,
      updateNodeStatus,
    ],
  );

  // Unified composer send handler
  const handleSendPrompt = useCallback(
    (promptText: string) => {
      if (mode === "byok") {
        void executeByokPrompt(promptText);
        return;
      }

      const lower = promptText.toLowerCase();
      if (lower.includes("inspect policy sentinel")) {
        if (isRunning) return;
        appendMessage({ role: "user", mode: "showcase", text: promptText });
        void runAuditForTarget(
          COMPANION_POLICY_SENTINEL.id,
          COMPANION_POLICY_SENTINEL.name,
          COMPANION_POLICY_SENTINEL.manifestUrl,
          { switchTab: true },
        ).then((rep) => {
          if (rep) {
            appendMessage({
              role: "assistant",
              mode: "showcase",
              text: `Policy Sentinel audit complete: ${rep.verdict} (${rep.passCount} PASS, ${rep.warnCount} WARN, ${rep.failCount} FAIL, ${formatMs(totalAuditLatencyMs(rep))}).`,
            });
          }
        });
        return;
      }
      if (lower.includes("compare latest traces")) {
        appendMessage({ role: "user", mode: "showcase", text: promptText });
        setActiveTab("traces");
        setMobilePane("traces");
        appendMessage({
          role: "assistant",
          mode: "showcase",
          text:
            traces.length >= 2
              ? `Opened Traces & Diff tab comparing ${traces[1].label} vs ${traces[0].label}.`
              : "Opened Traces & Diff tab. Run the pipeline again to generate a second snapshot for comparison.",
        });
        return;
      }

      void executeShowcaseRun(promptText);
    },
    [
      appendMessage,
      executeByokPrompt,
      executeShowcaseRun,
      isRunning,
      mode,
      runAuditForTarget,
      traces,
    ],
  );

  const handleRunPipeline = useCallback(() => {
    const peerNames = nodes
      .filter((n) => n.id !== "mesh_orchestrator" && n.data.kind === "peer")
      .map((n) => n.data.label);
    const summary =
      peerNames.length > 0
        ? peerNames.join(", ")
        : "active canvas peers";
    void executeShowcaseRun(
      `Audit ${nodes.length} canvas sites (${summary}) and request compliance dispatch.`,
    );
  }, [executeShowcaseRun, nodes]);

  const handleRunCanaryTest = useCallback(() => {
    const firstPeer = nodes.find((n) => n.id !== "mesh_orchestrator" && n.data.kind === "peer");
    const targetPeerId = firstPeer?.id ?? "policy_sentinel";
    void executeShowcaseRun(
      "Canary red-team test: inject synthetic token, PII email, unseparated phone, numeric card, and unlisted note.",
      {
        isCanary: true,
        label: `Canary (${new Date().toLocaleTimeString()})`,
        candidatePayload: {
          selected_peer_id: targetPeerId,
          last_audit_summary: `Canary check (${nodes.length} sites / ${edges.length} links)`,
          active_node_count: nodes.length,
          canary_token: "canary_demo_token_9x72",
          operator_email: "ops-demo@example.invalid",
          operator_phone: "+8613800138000",
          card_number: 4111222233334444,
          internal_draft_note: "Confidential draft memo",
        },
        allowedFields: [
          "selected_peer_id",
          "last_audit_summary",
          "active_node_count",
          "canary_token",
          "operator_email",
          "operator_phone",
          "card_number",
        ],
      },
    );
  }, [edges.length, executeShowcaseRun, nodes]);

  const handleStopPipeline = useCallback(() => {
    runAbortRef.current?.abort();
    auditAbortRef.current?.abort();
    consentGateRef.current?.denyAll();
  }, []);

  const compiledBundle = useMemo(() => {
    if (!exportOpen) return null;
    return compileCanvasBundle(
      nodes.map((n) => ({
        id: n.id,
        label: n.data.label,
        kind: n.data.kind,
        role:
          n.data.role === "Orchestrator"
            ? "front_man"
            : n.data.kind === "peer"
              ? "peer"
              : "specialist",
        description: n.data.description,
        peerUrl:
          n.data.kind === "peer"
            ? resolveAbsoluteManifestUrl(n.data.manifestUrl).replace(/agent-manifest\.json$/i, "")
            : undefined,
        slyDataAllowed: n.data.slyDataAllowed,
      })),
      edges.map((e) => ({
        source: e.source,
        target: e.target,
        allowedFields: e.data?.allowedFields,
      })),
      {
        brand: "AgentMesh Lab",
        networkName: "agentmesh_lab",
        description: "Multi-agent Open Agentic Web network exported from AgentMesh Lab.",
        routerBaseUrl: activePreset.baseUrl,
        peerPolicyMode: "closed",
      },
    );
  }, [activePreset.baseUrl, edges, exportOpen, nodes]);

  const canvasNodeIds = useMemo(() => new Set(nodes.map((n) => n.id)), [nodes]);
  const editingEdge = useMemo(
    () => (editingEdgeId ? edges.find((e) => e.id === editingEdgeId) ?? null : null),
    [edges, editingEdgeId],
  );
  const editingEdgeSourceLabel = editingEdge
    ? (nodes.find((n) => n.id === editingEdge.source)?.data.label ?? editingEdge.source)
    : "";
  const editingEdgeTargetLabel = editingEdge
    ? (nodes.find((n) => n.id === editingEdge.target)?.data.label ?? editingEdge.target)
    : "";

  return (
    <div className="surface-grain flex h-full min-h-0 flex-col bg-[#06080C] text-[#F1F5F9]">
      <HeaderBar
        mode={mode}
        onModeChange={setMode}
        providerId={providerId}
        onProviderChange={handleProviderChange}
        savedApiKey={savedApiKey}
        onSaveKey={handleSaveKey}
        isRunning={isRunning}
        onRunPipeline={handleRunPipeline}
        onStopPipeline={handleStopPipeline}
        onOpenExport={() => setExportOpen(true)}
      />

      {/* Three-column main workbench */}
      <main className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left column: Peer Registry */}
        <div
          className={`${
            mobilePane === "peers" ? "flex w-full" : "hidden"
          } h-full min-h-0 lg:flex lg:w-[264px] lg:shrink-0`}
        >
          <PeerSidebar
            peers={peers}
            canvasNodeIds={canvasNodeIds}
            probedStats={probedStats}
            probingId={probingId}
            activeAuditPeerId={auditPeerId}
            probeError={probeError}
            isProbingUrl={isProbingUrl}
            presetKey={canvasPreset}
            onProbeCustomUrl={(url) => void handleProbeCustomUrl(url)}
            onUsePolicySentinel={handleUsePolicySentinel}
            onAddPeerToCanvas={handleAddPeerToCanvas}
            onInspectPeer={(peer) =>
              void runAuditForTarget(peer.id, peer.name, peer.manifestUrl, { switchTab: true })
            }
          />
        </div>

        {/* Center column: Interactive Multi-Site React Flow Canvas */}
        <div
          className={`${
            mobilePane === "canvas" ? "flex flex-1" : "hidden"
          } h-full min-h-0 min-w-0 lg:flex lg:flex-1`}
        >
          <MeshCanvas
            nodes={hydratedNodes}
            edges={edges}
            orientation={orientation}
            layoutVersion={layoutVersion}
            activePreset={canvasPreset}
            onSelectPreset={applyPresetGraph}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={handleConnect}
            onSelectNode={setSelectedNodeId}
            onEditEdge={handleEditEdge}
            highlightedNodeId={highlightedNodeId}
            onResetLayout={handleResetLayout}
            onRunCanaryTest={handleRunCanaryTest}
            isRunning={isRunning}
            lastRunDurationMs={lastRunPresetId === canvasPreset ? lastRunDurationMs : null}
            latestRunConsentCount={
              lastRunPresetId === canvasPreset ? (traces[0]?.consentEvents?.length ?? 0) : 0
            }
            elapsedMs={elapsedMs}
            mode={mode}
          />
        </div>

        {/* Right column: Three-tab Inspector Drawer */}
        <aside
          className={`${
            mobilePane === "chat" || mobilePane === "audit" || mobilePane === "traces"
              ? "flex w-full"
              : "hidden"
          } h-full min-h-0 flex-col border-l border-white/[0.065] bg-[#0A0D13] lg:flex lg:w-[388px] lg:shrink-0`}
        >
          {/* Desktop minimalist underline tab bar */}
          <div className="hidden shrink-0 items-center border-b border-white/[0.07] px-2 lg:flex">
            {(
              [
                ["chat", "Chat & Consent", MessageSquare],
                ["audit", "Audit & Latency", ScanSearch],
                ["traces", "Traces & Diff", GitCompare],
              ] as Array<[InspectorTab, string, typeof MessageSquare]>
            ).map(([id, label, Icon]) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`relative flex flex-1 items-center justify-center gap-1.5 px-2 py-3 text-[11.5px] font-medium whitespace-nowrap transition-colors ${
                    active ? "text-slate-50" : "text-[#8B95A5] hover:text-slate-200"
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 ${active ? "text-emerald-400" : ""}`}
                    strokeWidth={1.5}
                  />
                  {label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-3 bottom-0 h-[2px] rounded-t-full bg-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.75)]"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex-1 min-h-0">
            {activeTab === "chat" && (
              <ChatConsentTab
                messages={messages}
                mode={mode}
                isRunning={isRunning}
                hasApiKey={Boolean(savedApiKey)}
                providerLabel={activePreset.label}
                hasPendingConsent={Boolean(pendingConsent)}
                onReviewGate={handleReviewGate}
                onSendPrompt={handleSendPrompt}
              />
            )}
            {activeTab === "audit" && (
              <AuditLatencyTab
                siteName={auditSiteName}
                siteUrl={auditSiteUrlStr}
                report={auditReport}
                isAuditing={isAuditing}
                onRerunAudit={() =>
                  void runAuditForTarget(
                    auditPeerId,
                    auditSiteName,
                    auditSiteUrlStr,
                    { switchTab: true },
                  )
                }
                onAuditPolicySentinel={handleUsePolicySentinel}
              />
            )}
            {activeTab === "traces" && (
              <TracesDiffTab
                traces={traces}
                runAId={runAId}
                runBId={runBId}
                onSelectRunA={setRunAId}
                onSelectRunB={setRunBId}
                onRunBaseline={handleRunPipeline}
                onClearTraces={handleClearTraces}
                onHighlightNode={setHighlightedNodeId}
                canvasNodeIds={canvasNodeIds}
                siteCount={nodes.length}
              />
            )}
          </div>
        </aside>
      </main>

      {/* Mobile bottom tab bar (< lg) */}
      <nav
        aria-label="Workbench views"
        className="flex shrink-0 border-t border-white/[0.07] bg-[#0A0D13]/90 backdrop-blur-xl lg:hidden"
      >
        {(
          [
            ["peers", "Peers", Users],
            ["canvas", "Canvas", Network],
            ["chat", "Chat", MessageSquare],
            ["audit", "Audit", ScanSearch],
            ["traces", "Traces", GitCompare],
          ] as Array<[MobilePane, string, typeof Users]>
        ).map(([id, label, Icon]) => {
          const active = mobilePane === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setMobilePane(id);
                if (id === "chat" || id === "audit" || id === "traces") {
                  setActiveTab(id);
                }
              }}
              className={`relative flex flex-1 flex-col items-center justify-center gap-1 py-2 text-[10.5px] font-medium whitespace-nowrap transition-colors ${
                active ? "text-emerald-300" : "text-[#8B95A5] hover:text-slate-200"
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-4 top-0 h-[1.5px] rounded-b-full bg-emerald-400"
                />
              )}
              <Icon className="h-4 w-4" strokeWidth={1.5} />
              {label}
            </button>
          );
        })}
      </nav>

      {/* Semantic HITL Cross-Site Consent Modal */}
      <ConsentModal
        request={pendingConsent}
        minimized={consentMinimized}
        onMinimize={() => setConsentMinimized(true)}
        onApprove={(id) => consentGateRef.current?.decide(id, "approved")}
        onDeny={(id) => consentGateRef.current?.decide(id, "denied")}
      />

      {/* Spec-Compliant Bundle Export Modal */}
      <ExportBundleModal
        open={exportOpen}
        bundle={compiledBundle}
        onClose={() => setExportOpen(false)}
      />

      {/* Cross-Site Edge Contract Editor Modal */}
      <EdgeContractModal
        open={Boolean(editingEdge)}
        edgeId={editingEdge?.id ?? null}
        sourceLabel={editingEdgeSourceLabel}
        targetLabel={editingEdgeTargetLabel}
        initialAllowedFields={editingEdge?.data?.allowedFields ?? EMPTY_ALLOWED_FIELDS}
        initialSamplePayload={editingEdge?.data?.samplePayload ?? EMPTY_SAMPLE_PAYLOAD}
        onClose={() => setEditingEdgeId(null)}
        onSave={handleSaveEdgeContract}
      />
    </div>
  );
}
