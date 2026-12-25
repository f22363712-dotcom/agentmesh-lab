import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import {
  compileCanvasBundle,
  exportBundleZip,
  type CanvasEdgeSpec,
  type CanvasNodeSpec,
} from "../src/core/bundleExporter";

describe("bundleExporter", () => {
  const sampleNodes: CanvasNodeSpec[] = [
    {
      id: "mesh_orchestrator",
      label: "Mesh Orchestrator",
      kind: "agent",
      role: "front_man",
      description: "Primary orchestrator",
      instructions: "Route work to auditor and actions.",
      slyDataAllowed: ["selected_peer_id"],
    },
    {
      id: "spec_auditor",
      label: "Spec Auditor",
      kind: "agent",
      role: "specialist",
      description: "Checks manifests",
      instructions: "Run inspect_site_manifest.",
      slyDataAllowed: ["last_audit_summary"],
    },
    {
      id: "inspect_site_manifest",
      label: "Inspect Manifest",
      kind: "action",
      effect: "read",
      description: "Reads a published manifest.",
    },
    {
      id: "dispatch_peer_workflow",
      label: "Dispatch Workflow",
      kind: "action",
      effect: "irreversible",
      description: "Dispatches a consent-gated workflow.",
    },
    {
      id: "agent_customs",
      label: "Agent Customs",
      kind: "peer",
      peerUrl: "https://montbaga.github.io/agent-customs/agent_customs",
    },
  ];

  const sampleEdges: CanvasEdgeSpec[] = [
    { source: "mesh_orchestrator", target: "spec_auditor" },
    { source: "spec_auditor", target: "inspect_site_manifest" },
    { source: "spec_auditor", target: "agent_customs" },
    { source: "mesh_orchestrator", target: "dispatch_peer_workflow" },
  ];

  it("compiles a valid bundle that passes self-audit with 0 FAIL", () => {
    const bundle = compileCanvasBundle(sampleNodes, sampleEdges, {
      brand: "Custom Mesh",
      networkName: "custom_mesh",
    });

    expect(bundle.slug).toBe("custom_mesh");
    expect(bundle.frontMan).toBe("mesh_orchestrator");
    expect(bundle.selfAudit.verdict).toBe("PASS");
    expect(bundle.selfAudit.failCount).toBe(0);
    expect(bundle.files["agent-manifest.json"]).toContain('"custom_mesh"');
    expect(bundle.files["custom_mesh.network.json"]).toContain("mesh_orchestrator");
    expect(bundle.files["links.json"]).toContain("agent_customs");
  });

  it("produces a valid non-empty ZIP archive containing all expected files", async () => {
    const bundle = compileCanvasBundle(sampleNodes, sampleEdges, {
      networkName: "zip_test_net",
    });
    const blob = await exportBundleZip(bundle);
    expect(blob.size).toBeGreaterThan(200);

    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const names = Object.keys(zip.files);
    expect(names).toContain("agent-manifest.json");
    expect(names).toContain("zip_test_net.network.json");
    expect(names).toContain("links.json");
    expect(names).toContain("README.md");
    expect(names).toContain("index.html");
  });

  it("strips wildcard '*' from slyDataAllowed automatically", () => {
    const bundle = compileCanvasBundle(
      [
        {
          id: "solo_agent",
          label: "Solo",
          kind: "agent",
          role: "front_man",
          slyDataAllowed: ["*", "safe_key"],
        },
      ],
      [],
      { networkName: "safe_solo" },
    );
    expect(bundle.selfAudit.verdict).toBe("PASS");
    expect(bundle.files["safe_solo.network.json"]).not.toContain('"*"');
  });
});
