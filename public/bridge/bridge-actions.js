/**
 * AgentMesh Lab — Read-only cross-origin Action Bridge.
 * Exposes safe public/read-only actions over postMessage / MessageChannel to peers.
 */
import {
  inspectSiteManifest,
  listCanvasNodes,
  compareRunTraces,
} from "../site-actions.js";

export const BRIDGE_PROTOCOL = "agentmesh-action-bridge/v1";

export const SHARED_ACTIONS = [
  {
    name: "inspect_site_manifest",
    effect: "read",
    availability: "bridge",
    description: "Inspect a published agent-manifest.json for conformance and latency.",
    execute: (args) => inspectSiteManifest(args),
  },
  {
    name: "list_canvas_nodes",
    effect: "read",
    availability: "bridge",
    description: "List the topology nodes and edges in AgentMesh Lab.",
    execute: () => listCanvasNodes(),
  },
  {
    name: "compare_run_traces",
    effect: "read",
    availability: "bridge",
    description: "Compare two recorded run snapshots for regressions.",
    execute: (args) => compareRunTraces(args),
  },
];

export const ALLOWED_CALLER_ORIGINS = [
  "https://f22363712-dotcom.github.io",
  "https://montbaga.github.io",
  "https://cocvn157.github.io",
  "https://shutdown-clerk.pages.dev",
  "https://deadline-desk-agent.pages.dev",
];

function isOriginAllowed(origin) {
  if (!origin || origin === "null") return false;
  if (ALLOWED_CALLER_ORIGINS.includes(origin)) return true;
  if (/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(origin)) return true;
  return false;
}

export function registerActions(registry) {
  if (!registry || typeof registry.register !== "function") return;
  for (const action of SHARED_ACTIONS) {
    registry.register({
      ...action,
      callerOrigins: ALLOWED_CALLER_ORIGINS,
    });
  }
}

export async function serveBridge() {
  if (typeof window === "undefined") return;
  const actionMap = new Map(SHARED_ACTIONS.map((a) => [a.name, a]));

  window.addEventListener("message", async (event) => {
    if (window.parent && window.parent !== window && event.source !== window.parent) return;
    if (!isOriginAllowed(event.origin)) return;
    const msg = event.data;
    if (!msg || typeof msg !== "object" || msg.protocol !== BRIDGE_PROTOCOL) return;

    const replyTarget = event.ports && event.ports[0] ? event.ports[0] : event.source;
    const postReply = (payload) => {
      if (!replyTarget) return;
      if (typeof replyTarget.postMessage === "function") {
        if (event.ports && event.ports[0]) {
          replyTarget.postMessage(payload);
        } else if (event.origin && event.origin !== "*" && event.origin !== "null") {
          replyTarget.postMessage(payload, event.origin);
        }
      }
    };

    if (msg.type === "list") {
      postReply({
        protocol: BRIDGE_PROTOCOL,
        id: msg.id,
        ok: true,
        actions: SHARED_ACTIONS.map(({ name, effect, description }) => ({
          name,
          effect,
          description,
        })),
      });
      return;
    }

    if (msg.type === "call") {
      const action = actionMap.get(msg.action);
      if (!action) {
        postReply({
          protocol: BRIDGE_PROTOCOL,
          id: msg.id,
          ok: false,
          error: `Action not shared on bridge: ${String(msg.action)}`,
        });
        return;
      }
      try {
        const result = await action.execute(msg.args || {});
        postReply({
          protocol: BRIDGE_PROTOCOL,
          id: msg.id,
          ok: true,
          result,
        });
      } catch (err) {
        postReply({
          protocol: BRIDGE_PROTOCOL,
          id: msg.id,
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  });

  if (window.parent && window.parent !== window) {
    let parentOrigin = "";
    try {
      if (document.referrer) parentOrigin = new URL(document.referrer).origin;
    } catch {
      parentOrigin = "";
    }
    const targetOrigin =
      parentOrigin && isOriginAllowed(parentOrigin)
        ? parentOrigin
        : window.location.origin && window.location.origin !== "null"
          ? window.location.origin
          : ALLOWED_CALLER_ORIGINS[0];
    if (targetOrigin && targetOrigin !== "*" && targetOrigin !== "null") {
      window.parent.postMessage(
        {
          protocol: BRIDGE_PROTOCOL,
          type: "ready",
          actions: SHARED_ACTIONS.map((a) => a.name),
        },
        targetOrigin,
      );
    }
  }
}
