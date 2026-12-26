/**
 * Policy Sentinel — Read-only Action Bridge.
 */
import { ACTION_DEFINITIONS } from "../site-actions.js";

export const BRIDGE_PROTOCOL = "agentmesh-action-bridge/v1";

export const ALLOWED_CALLER_ORIGINS = [
  "https://f22363712-dotcom.github.io",
];

function isOriginAllowed(origin) {
  if (!origin || origin === "null") return false;
  if (typeof window !== "undefined" && origin === window.location.origin) return true;
  if (ALLOWED_CALLER_ORIGINS.includes(origin)) return true;
  if (/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(origin)) return true;
  return false;
}

export function registerActions(registry) {
  if (!registry || typeof registry.register !== "function") return;
  for (const def of ACTION_DEFINITIONS) {
    registry.register({
      ...def,
      availability: "bridge",
      callerOrigins: ALLOWED_CALLER_ORIGINS,
    });
  }
}

export async function serveBridge() {
  if (typeof window === "undefined") return;
  const actionMap = new Map(ACTION_DEFINITIONS.map((a) => [a.name, a]));

  window.addEventListener("message", async (event) => {
    if (window.parent && window.parent !== window && event.source !== window.parent) return;
    if (!isOriginAllowed(event.origin)) return;
    const msg = event.data;
    if (!msg || typeof msg !== "object" || msg.protocol !== BRIDGE_PROTOCOL) return;
    const replyTarget = event.ports && event.ports[0] ? event.ports[0] : event.source;
    const postReply = (payload) => {
      if (!replyTarget || typeof replyTarget.postMessage !== "function") return;
      if (event.ports && event.ports[0]) {
        replyTarget.postMessage(payload);
      } else if (event.origin && event.origin !== "*" && event.origin !== "null") {
        replyTarget.postMessage(payload, event.origin);
      }
    };

    if (msg.type === "list") {
      postReply({
        protocol: BRIDGE_PROTOCOL,
        id: msg.id,
        ok: true,
        actions: ACTION_DEFINITIONS.map(({ name, effect, description }) => ({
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
          error: `Unknown bridge action: ${String(msg.action)}`,
        });
        return;
      }
      try {
        const result = await action.execute(msg.args || {});
        postReply({ protocol: BRIDGE_PROTOCOL, id: msg.id, ok: true, result });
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
          actions: ACTION_DEFINITIONS.map((a) => a.name),
        },
        targetOrigin,
      );
    }
  }
}
