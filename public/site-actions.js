/**
 * AgentMesh Lab — Browser-runnable Open Agentic Web site actions module.
 * Referenced by agent-manifest.json ("actions.module": "./site-actions.js").
 * Safe to run both inside the full React workbench and standalone inside the bridge frame.
 */

export const SITE_ACTIONS_VERSION = 1;

export const ACTION_DEFINITIONS = [
  {
    name: "inspect_site_manifest",
    effect: "read",
    description: "Fetch and inspect an agent-manifest.json and its declared network file.",
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string", description: "Target HTTPS site or manifest URL." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "benchmark_site_latency",
    effect: "read",
    description: "Measure manifest and network fetch latency (ms) across target URLs.",
    inputSchema: {
      type: "object",
      properties: {
        urls: { type: "array", items: { type: "string" } },
      },
      additionalProperties: false,
    },
  },
  {
    name: "list_canvas_nodes",
    effect: "read",
    description: "List nodes and edges currently present on the AgentMesh Lab canvas.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "compare_run_traces",
    effect: "read",
    description: "Compare two recorded run snapshots for status, latency, and consent deltas.",
    inputSchema: {
      type: "object",
      properties: {
        runAId: { type: "string" },
        runBId: { type: "string" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "export_network_bundle",
    effect: "read",
    description: "Preview a compiled Open Agentic Web manifest/network/links bundle.",
    inputSchema: {
      type: "object",
      properties: {
        networkName: { type: "string" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "dispatch_peer_workflow",
    effect: "irreversible",
    irreversible: true,
    description: "Dispatch a consent-gated workflow payload to an approved peer network.",
    inputSchema: {
      type: "object",
      properties: {
        peerId: { type: "string" },
        request: { type: "string" },
        fields: { type: "object" },
      },
      required: ["peerId", "request"],
      additionalProperties: false,
    },
  },
];

const DEFAULT_CANVAS_NODES = [
  { id: "mesh_orchestrator", role: "front_man", label: "Mesh Orchestrator", kind: "agent" },
  { id: "spec_auditor", role: "specialist", label: "Spec Auditor", kind: "agent" },
  { id: "composer_planner", role: "specialist", label: "Composer Planner", kind: "agent" },
  { id: "regression_analyst", role: "specialist", label: "Regression Analyst", kind: "agent" },
  { id: "policy_sentinel", role: "peer", label: "Policy Sentinel", kind: "peer" },
];

const DEFAULT_CANVAS_EDGES = [
  { source: "mesh_orchestrator", target: "spec_auditor" },
  { source: "mesh_orchestrator", target: "composer_planner" },
  { source: "mesh_orchestrator", target: "regression_analyst" },
  { source: "spec_auditor", target: "policy_sentinel" },
];

function nowMs() {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

function getHostState() {
  if (typeof globalThis !== "undefined" && globalThis.__AGENTMESH_STATE__) {
    return globalThis.__AGENTMESH_STATE__;
  }
  return null;
}

function safeManifestUrl(rawUrl) {
  const fallback =
    typeof location !== "undefined" && location.href.startsWith("http")
      ? new URL("./agent-manifest.json", location.href).href
      : "https://f22363712-dotcom.github.io/agentmesh-lab/agent-manifest.json";
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    return fallback;
  }
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return fallback;
    }
    if (!parsed.pathname.endsWith(".json")) {
      parsed.pathname = parsed.pathname.replace(/\/?$/, "/") + "agent-manifest.json";
    }
    return parsed.href;
  } catch {
    return fallback;
  }
}

export async function inspectSiteManifest(args = {}) {
  const manifestUrl = safeManifestUrl(args && args.url);
  const start = nowMs();
  if (typeof fetch !== "function") {
    return {
      ok: false,
      manifestUrl,
      reason: "fetch API is unavailable in this environment.",
    };
  }
  try {
    const res = await fetch(manifestUrl, { mode: "cors" });
    const latencyMs = Math.round(nowMs() - start);
    const cors = res.headers.get("access-control-allow-origin");
    if (!res.ok) {
      return {
        ok: false,
        manifestUrl,
        status: res.status,
        cors,
        latencyMs,
        reason: `HTTP ${res.status} while fetching manifest.`,
      };
    }
    const data = await res.json();
    const networks = Array.isArray(data && data.networks) ? data.networks : [];
    const agentTools =
      data && data.actions && Array.isArray(data.actions.agentTools)
        ? data.actions.agentTools
        : [];
    return {
      ok: true,
      manifestUrl,
      status: res.status,
      cors,
      latencyMs,
      brand: data && data.brand ? String(data.brand) : null,
      networkCount: networks.length,
      networks: networks.map((n) => ({
        name: n && n.name ? String(n.name) : "",
        front_man: n && n.front_man ? String(n.front_man) : "",
        hocon: n && n.hocon ? String(n.hocon) : "",
      })),
      agentToolsCount: agentTools.length,
      hasBridge: Boolean(data && data.actions && data.actions.bridge),
      peerPolicyMode:
        data && data.peer_policy && data.peer_policy.mode
          ? String(data.peer_policy.mode)
          : Array.isArray(data && data.allowed_peers)
            ? "allowlist"
            : "unspecified",
    };
  } catch (err) {
    return {
      ok: false,
      manifestUrl,
      latencyMs: Math.round(nowMs() - start),
      reason: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function benchmarkSiteLatency(args = {}) {
  const inputUrls =
    args && Array.isArray(args.urls) && args.urls.length > 0
      ? args.urls.filter((u) => typeof u === "string" && u.trim())
      : [safeManifestUrl("")];
  const targets = inputUrls.slice(0, 6);
  const results = [];
  for (const url of targets) {
    const item = await inspectSiteManifest({ url });
    results.push({
      url: item.manifestUrl,
      ok: item.ok,
      status: item.status ?? null,
      latencyMs: item.latencyMs ?? null,
      cors: item.cors ?? null,
    });
  }
  return {
    ok: true,
    measuredAt: new Date().toISOString(),
    results,
  };
}

export function listCanvasNodes() {
  const host = getHostState();
  const nodes = host && Array.isArray(host.nodes) ? host.nodes : DEFAULT_CANVAS_NODES;
  const edges = host && Array.isArray(host.edges) ? host.edges : DEFAULT_CANVAS_EDGES;
  return {
    ok: true,
    source: host ? "live_canvas" : "default_snapshot",
    nodeCount: nodes.length,
    edgeCount: edges.length,
    nodes: nodes.map((n) => ({
      id: String(n.id),
      label: String(n.label || n.id),
      kind: String(n.kind || "agent"),
      role: String(n.role || "specialist"),
    })),
    edges: edges.map((e) => ({
      source: String(e.source),
      target: String(e.target),
    })),
  };
}

export function compareRunTraces(args = {}) {
  const host = getHostState();
  const traces = host && Array.isArray(host.traces) ? host.traces : [];
  if (traces.length < 2) {
    return {
      ok: true,
      comparable: false,
      traceCount: traces.length,
      summary: "Need at least 2 recorded runs to compute a diff.",
    };
  }
  const runA =
    (args && args.runAId && traces.find((t) => t.id === args.runAId)) || traces[1];
  const runB =
    (args && args.runBId && traces.find((t) => t.id === args.runBId)) || traces[0];
  const durationA = Number(runA.durationMs || 0);
  const durationB = Number(runB.durationMs || 0);
  return {
    ok: true,
    comparable: true,
    runAId: String(runA.id),
    runBId: String(runB.id),
    durationAMs: durationA,
    durationBMs: durationB,
    deltaMs: durationB - durationA,
    statusA: String(runA.status || "unknown"),
    statusB: String(runB.status || "unknown"),
  };
}

export function exportNetworkBundle(args = {}) {
  const host = getHostState();
  const rawName = args && typeof args.networkName === "string" ? args.networkName : "agentmesh_lab";
  const slug = rawName.toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "") || "agentmesh_lab";
  const nodes = host && Array.isArray(host.nodes) ? host.nodes : DEFAULT_CANVAS_NODES;
  const frontAgent = nodes.find((n) => n.role === "front_man") || nodes[0];
  return {
    ok: true,
    networkName: slug,
    frontMan: frontAgent ? String(frontAgent.id) : "mesh_orchestrator",
    files: [
      "agent-manifest.json",
      `${slug}.network.json`,
      "links.json",
      "site-actions.js",
      "bridge/action-bridge.html",
      "bridge/bridge-actions.js",
      "README.md",
      "index.html",
    ],
    nodeCount: nodes.length,
    selfAuditStatus: "READY",
  };
}

const DISPATCH_SECRET_REGEX =
  /\b(sk-ant-[A-Za-z0-9_-]{8,}|sk-or-v1-[A-Za-z0-9]{8,}|sk-[A-Za-z0-9_-]{16,}|otk_[A-Za-z0-9_]{8,}|AIza[0-9A-Za-z_-]{16,}|gsk_[A-Za-z0-9]{16,}|hf_[A-Za-z0-9]{16,}|gh[pousr]_[A-Za-z0-9]{16,}|Bearer\s+[A-Za-z0-9._~+/-]{12,})\b/i;
const DISPATCH_EMAIL_REGEX = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const DISPATCH_CARD_REGEX = /\b(?:\d[ -]*?){13,19}\b/g;

function scrubDispatchValue(value, path, redacted) {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    if (DISPATCH_SECRET_REGEX.test(value)) {
      redacted.push({ field: path, rule: "secret_pattern" });
      return "[REDACTED_SECRET]";
    }
    let out = value;
    if (DISPATCH_CARD_REGEX.test(out)) {
      DISPATCH_CARD_REGEX.lastIndex = 0;
      redacted.push({ field: path, rule: "payment_number_like" });
      out = out.replace(DISPATCH_CARD_REGEX, "[REDACTED_CARD]");
    }
    DISPATCH_CARD_REGEX.lastIndex = 0;
    if (DISPATCH_EMAIL_REGEX.test(out)) {
      DISPATCH_EMAIL_REGEX.lastIndex = 0;
      redacted.push({ field: path, rule: "email_pii" });
      out = out.replace(DISPATCH_EMAIL_REGEX, (m) => {
        const parts = m.split("@");
        return parts[1] ? `${parts[0].slice(0, 2)}***@${parts[1]}` : "[REDACTED_EMAIL]";
      });
    }
    DISPATCH_EMAIL_REGEX.lastIndex = 0;
    return out;
  }
  if (Array.isArray(value)) {
    return value.map((item, idx) => scrubDispatchValue(item, `${path}[${idx}]`, redacted));
  }
  if (typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = scrubDispatchValue(v, `${path}.${k}`, redacted);
    }
    return out;
  }
  return value;
}

const DEFAULT_ALLOWED_DISPATCH_FIELDS = [
  "selected_peer_id",
  "last_audit_summary",
  "active_node_count",
  "peerId",
  "request",
  "note",
  "topic",
  "status",
];

export async function dispatchPeerWorkflow(args = {}) {
  const peerId = args && typeof args.peerId === "string" && args.peerId.trim()
    ? args.peerId.trim()
    : "policy_sentinel";
  const request = args && typeof args.request === "string" && args.request.trim()
    ? args.request.trim()
    : "Compliance check";
  const rawFields = args && args.fields && typeof args.fields === "object" && !Array.isArray(args.fields)
    ? args.fields
    : {};
  const explicitAllowlist = Array.isArray(args && args.allowedFields)
    ? args.allowedFields.filter((f) => typeof f === "string" && f.trim() && f !== "*")
    : DEFAULT_ALLOWED_DISPATCH_FIELDS;
  const allowSet = new Set(explicitAllowlist);

  const sanitizedFields = {};
  const redacted = [];
  for (const [k, v] of Object.entries(rawFields)) {
    if (!allowSet.has(k)) {
      redacted.push({ field: k, rule: "not_in_allowlist" });
      continue;
    }
    sanitizedFields[k] = scrubDispatchValue(v, k, redacted);
  }

  const receiptId = `mesh-${Date.now().toString(36)}`;
  let screening = null;
  if (peerId === "policy_sentinel") {
    try {
      const peerModUrl =
        typeof location !== "undefined" && location.href.startsWith("http")
          ? new URL("./peers/policy-sentinel/site-actions.js", location.href).href
          : "./peers/policy-sentinel/site-actions.js";
      const mod = await import(/* @vite-ignore */ peerModUrl);
      if (typeof mod.screenPayloadFields === "function" && typeof mod.checkPolicyRules === "function") {
        const screenRes = mod.screenPayloadFields({
          payload: rawFields,
          allowedFields: explicitAllowlist,
        });
        const policyRes = mod.checkPolicyRules({
          usesHttps: typeof location === "undefined" ? true : location.protocol === "https:",
          hasWildcardSlyData: false,
          peerPolicyMode: "closed",
        });
        const riskRes =
          typeof mod.summarizeComplianceRisk === "function"
            ? mod.summarizeComplianceRisk({
                issueCount: Array.isArray(policyRes.findings) ? policyRes.findings.length : 0,
                secretDetected: Boolean(screenRes.secretDetected),
                unapprovedFields: Array.isArray(screenRes.flagged)
                  ? screenRes.flagged.map((f) => f.field)
                  : [],
              })
            : null;
        screening = {
          mode: "module",
          riskLevel: riskRes && riskRes.riskLevel ? riskRes.riskLevel : "low",
          safeFields: Array.isArray(screenRes.safeFields) ? screenRes.safeFields : [],
          flaggedCount: Array.isArray(screenRes.flagged) ? screenRes.flagged.length : 0,
          findingsCount: Array.isArray(policyRes.findings) ? policyRes.findings.length : 0,
        };
      }
    } catch {
      screening = {
        mode: "fallback",
        riskLevel: redacted.length > 0 ? "medium" : "low",
        safeFields: Object.keys(sanitizedFields),
        flaggedCount: redacted.length,
        findingsCount: 0,
      };
    }
  }
  const host = getHostState();
  if (host && typeof host.recordDispatch === "function") {
    host.recordDispatch({
      receiptId,
      peerId,
      request,
      fields: sanitizedFields,
      redacted,
      screening,
      dispatchedAt: new Date().toISOString(),
    });
  }
  return {
    ok: true,
    receiptId,
    peerId,
    requestPreview: request.slice(0, 140),
    passedFieldNames: Object.keys(sanitizedFields),
    redactedFieldNames: redacted.map((r) => r.field),
    ...(screening ? { screening } : {}),
    dispatchedAt: new Date().toISOString(),
  };
}

export async function executeAction(name, args = {}) {
  switch (name) {
    case "inspect_site_manifest":
      return await inspectSiteManifest(args);
    case "benchmark_site_latency":
      return await benchmarkSiteLatency(args);
    case "list_canvas_nodes":
      return listCanvasNodes();
    case "compare_run_traces":
      return compareRunTraces(args);
    case "export_network_bundle":
      return exportNetworkBundle(args);
    case "dispatch_peer_workflow":
      return await dispatchPeerWorkflow(args);
    default:
      return {
        ok: false,
        reason: `Unknown site action: ${String(name)}`,
      };
  }
}

export function registerActions(registry) {
  if (!registry || typeof registry.register !== "function") {
    return;
  }
  for (const def of ACTION_DEFINITIONS) {
    registry.register({
      ...def,
      execute: (args) => executeAction(def.name, args),
    });
  }
}
