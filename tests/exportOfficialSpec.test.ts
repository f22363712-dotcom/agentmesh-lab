/**
 * Round-trip verification of compileCanvasBundle() outputs across ALL 3 canvas
 * presets against Open Agentic Web MVP Profile 0.3 invariants.
 */

import { describe, expect, it } from "vitest";
import { compileCanvasBundle } from "../src/core/bundleExporter";
import { scanSecrets } from "../src/core/secretGuard";
import { buildPresetGraph, CANVAS_PRESETS } from "../src/types/workbench";

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function containsTemplateSubstitution(value: unknown): boolean {
  if (typeof value === "string") return value.includes("${");
  if (Array.isArray(value)) return value.some(containsTemplateSubstitution);
  if (isPlainObject(value)) return Object.values(value).some(containsTemplateSubstitution);
  return false;
}

describe("exportOfficialSpec round-trip (all 3 presets)", () => {
  for (const preset of CANVAS_PRESETS) {
    it(`preset "${preset.id}" (${preset.label}) compiles to a valid MVP Profile 0.3 bundle`, () => {
      const { nodes, edges } = buildPresetGraph(preset.id, "horizontal");
      const bundle = compileCanvasBundle(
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
            n.data.kind === "peer" && /^https?:\/\//i.test(n.data.manifestUrl)
              ? n.data.manifestUrl.replace(/agent-manifest\.json$/i, "")
              : undefined,
          slyDataAllowed: n.data.slyDataAllowed,
        })),
        edges.map((e) => ({ source: e.source, target: e.target })),
        {
          brand: `AgentMesh ${preset.label}`,
          networkName: `agentmesh_${preset.id}`,
          routerBaseUrl: "https://api.otari.ai/api/v1",
          peerPolicyMode: "closed",
        },
      );

      // 1. Self-audit verdict must be PASS with 0 FAIL
      expect(bundle.selfAudit.verdict).toBe("PASS");
      expect(bundle.selfAudit.failCount).toBe(0);

      // 2. Every JSON artifact must parse cleanly
      const manifestRaw = bundle.files["agent-manifest.json"];
      const networkFileName = `${bundle.slug}.network.json`;
      const networkRaw = bundle.files[networkFileName];
      const linksRaw = bundle.files["links.json"];
      expect(manifestRaw).toBeTruthy();
      expect(networkRaw).toBeTruthy();
      expect(linksRaw).toBeTruthy();

      const manifest = JSON.parse(manifestRaw) as Record<string, unknown>;
      const network = JSON.parse(networkRaw) as Record<string, unknown>;
      const links = JSON.parse(linksRaw) as {
        version: number;
        networks: Record<string, Record<string, string>>;
      };

      // 3. No ${...} substitutions anywhere in network JSON
      expect(containsTemplateSubstitution(network)).toBe(false);

      // 4. Unique names in tools[] and front_man must resolve to an agent (not toolbox/coded)
      const tools = Array.isArray(network.tools) ? (network.tools as Record<string, unknown>[]) : [];
      expect(tools.length).toBeGreaterThanOrEqual(2);
      const seenNames = new Set<string>();
      const agents = new Map<string, Record<string, unknown>>();
      const toolboxTools = new Set<string>();
      for (const entry of tools) {
        const name = String(entry.name ?? "");
        expect(name.length).toBeGreaterThan(0);
        expect(seenNames.has(name)).toBe(false);
        seenNames.add(name);
        if (typeof entry.toolbox === "string") {
          toolboxTools.add(name);
        } else if (typeof entry.class !== "string") {
          agents.set(name, entry);
        }
      }

      const nets = manifest.networks as Array<{ name: string; front_man: string; hocon: string }>;
      expect(nets).toHaveLength(1);
      const primaryNet = nets[0];
      expect(agents.has(primaryNet.front_man)).toBe(true);
      expect(toolboxTools.has(primaryNet.front_man)).toBe(false);

      // 5. All agent tool references resolve & sly_data uses explicit arrays (never true / "*")
      const linkBindings = links.networks[primaryNet.name] ?? {};
      const manifestActions = (
        (manifest.actions as { agentTools?: string[] } | undefined)?.agentTools ?? []
      );
      const actionSet = new Set(manifestActions.map((a) => `website_${a}`));

      for (const [agentName, agent] of agents.entries()) {
        const allow = agent.allow as { to_downstream?: { sly_data?: unknown } } | undefined;
        const sly = allow?.to_downstream?.sly_data;
        expect(Array.isArray(sly), `${agentName} sly_data must be explicit array`).toBe(true);
        const slyArr = sly as unknown[];
        expect(slyArr.length).toBeGreaterThan(0);
        for (const field of slyArr) {
          expect(typeof field).toBe("string");
          expect(field).not.toBe("*");
        }

        const refs = Array.isArray(agent.tools) ? (agent.tools as string[]) : [];
        for (const ref of refs) {
          const resolved =
            agents.has(ref) ||
            toolboxTools.has(ref) ||
            actionSet.has(ref) ||
            Object.prototype.hasOwnProperty.call(linkBindings, ref);
          expect(resolved, `Unresolved tool ref "${ref}" on agent "${agentName}"`).toBe(true);
        }
      }

      // 6. All router, allowed_peers, and link binding URLs must use HTTPS
      const router = manifest.llm_router as { base_url?: string; byok_router?: string };
      expect(new URL(router.base_url ?? "").protocol).toBe("https:");
      expect(new URL(router.byok_router ?? "").protocol).toBe("https:");
      const allowedPeers = (manifest.allowed_peers as string[] | undefined) ?? [];
      for (const origin of allowedPeers) {
        expect(new URL(origin).protocol).toBe("https:");
        expect(origin.includes("*")).toBe(false);
      }
      for (const urlStr of Object.values(linkBindings)) {
        expect(new URL(urlStr).protocol).toBe("https:");
      }

      // 7. Zero secretGuard hits across every generated file
      for (const [filename, content] of Object.entries(bundle.files)) {
        expect(scanSecrets(content), `Secret hit in ${filename}`).toHaveLength(0);
      }

      // 8. Every file referenced in agent-manifest.json actually exists inside bundle.files (zero 404s)
      const actions = manifest.actions as { module?: string; bridge?: string; agentTools?: string[] } | undefined;
      expect(actions?.module).toBeTruthy();
      expect(actions?.bridge).toBeTruthy();
      const normalizeRef = (ref: string) => ref.replace(/^\.\//, "");
      expect(bundle.files[normalizeRef(primaryNet.hocon)]).toBeTruthy();
      expect(bundle.files[normalizeRef(actions!.module!)]).toBeTruthy();
      expect(bundle.files[normalizeRef(actions!.bridge!)]).toBeTruthy();
      expect(bundle.files["bridge/bridge-actions.js"]).toBeTruthy();
      expect(bundle.files["site-actions.js"]).toContain("export const ACTION_DEFINITIONS");
      expect(bundle.files["site-actions.js"]).toContain("export async function executeAction");
      expect(bundle.files["bridge/bridge-actions.js"]).toContain("isOriginAllowed(event.origin)");
      for (const toolName of actions?.agentTools ?? []) {
        expect(bundle.files["site-actions.js"]).toContain(`"${toolName}"`);
      }
    });
  }

  it("propagates custom edge allowedFields into exported network JSON and strips wildcards", () => {
    const { nodes } = buildPresetGraph("trio", "horizontal");
    const bundle = compileCanvasBundle(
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
          n.data.kind === "peer" && /^https?:\/\//i.test(n.data.manifestUrl)
            ? n.data.manifestUrl.replace(/agent-manifest\.json$/i, "")
            : undefined,
        slyDataAllowed: n.data.slyDataAllowed,
      })),
      [
        {
          source: "mesh_orchestrator",
          target: "policy_sentinel",
          allowedFields: ["custom_order_id", "risk_score", "*"],
        },
      ],
      {
        brand: "Custom Edge Test",
        networkName: "custom_edge_test",
        routerBaseUrl: "https://api.otari.ai/api/v1",
        peerPolicyMode: "closed",
      },
    );

    const network = JSON.parse(bundle.files["custom_edge_test.network.json"]) as {
      tools: Array<{ name: string; allow?: { to_downstream?: { sly_data?: string[] } } }>;
    };
    const orch = network.tools.find((t) => t.name === "mesh_orchestrator");
    expect(orch?.allow?.to_downstream?.sly_data).toEqual(["custom_order_id", "risk_score"]);
    expect(bundle.selfAudit.failCount).toBe(0);
  });

  it("preserves explicit empty allowlist [] (deny-by-default) instead of failing open", () => {
    const { nodes } = buildPresetGraph("trio", "horizontal");
    const bundle = compileCanvasBundle(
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
          n.data.kind === "peer" && /^https?:\/\//i.test(n.data.manifestUrl)
            ? n.data.manifestUrl.replace(/agent-manifest\.json$/i, "")
            : undefined,
        slyDataAllowed: [],
      })),
      [{ source: "mesh_orchestrator", target: "policy_sentinel", allowedFields: [] }],
      {
        brand: "Deny Test */ alert(1)",
        networkName: "deny_test",
        routerBaseUrl: "https://api.otari.ai/api/v1",
        peerPolicyMode: "closed",
      },
    );
    const network = JSON.parse(bundle.files["deny_test.network.json"]) as {
      tools: Array<{ name: string; allow?: { to_downstream?: { sly_data?: string[] } } }>;
    };
    const orch = network.tools.find((t) => t.name === "mesh_orchestrator");
    expect(orch?.allow?.to_downstream?.sly_data).toEqual([]);
    // Verify JS comment breakout and HTML escaping hardening
    expect(bundle.files["site-actions.js"]).not.toContain("Test */ alert(1)");
    expect(bundle.files["bridge/bridge-actions.js"]).toContain('postMessage(\n      {\n        protocol: BRIDGE_PROTOCOL,\n        type: "ready"');
  });

  it("buildPresetGraph produces exact site counts and vertical TB orientation positions", () => {
    for (const preset of CANVAS_PRESETS) {
      const h = buildPresetGraph(preset.id, "horizontal");
      const v = buildPresetGraph(preset.id, "vertical");
      expect(h.nodes).toHaveLength(preset.siteCount);
      expect(v.nodes).toHaveLength(preset.siteCount);
      // Every vertical node should stack strictly downward along y with x=0
      for (let i = 1; i < v.nodes.length; i += 1) {
        expect(v.nodes[i].position.x).toBe(0);
        expect(v.nodes[i].position.y).toBeGreaterThan(v.nodes[i - 1].position.y);
      }
    }
  });
});
