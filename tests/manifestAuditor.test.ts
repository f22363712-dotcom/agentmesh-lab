import { describe, expect, it } from "vitest";
import {
  auditLocalManifestAndNetwork,
  auditSiteUrl,
  isPrivateOrReservedHost,
} from "../src/core/manifestAuditor";

function validManifest() {
  return {
    brand: "Demo Mesh",
    networks: [
      {
        name: "demo_mesh",
        front_man: "orchestrator",
        hocon: "./demo_mesh.network.json",
      },
    ],
    llm_router: {
      base_url: "https://api.otari.ai/api/v1",
      byok_router: "https://api.otari.ai/api/v1",
      mock: false,
      publisher_funded: false,
    },
    allowed_peers: ["https://montbaga.github.io"],
    peer_policy: { mode: "closed", deny_origins: [] },
    actions: {
      version: 1,
      module: "./site-actions.js",
      agentTools: ["read_status"],
      effects: { read: ["read_status"] },
    },
  };
}

function validNetwork() {
  return {
    metadata: { description: "Demo mesh network" },
    tools: [
      {
        name: "orchestrator",
        function: {
          description: "Front agent",
          parameters: { type: "object", properties: { request: { type: "string" } } },
        },
        instructions: "Coordinate tasks using specialist.",
        allow: { to_downstream: { sly_data: ["topic"] } },
        tools: ["specialist", "website_read_status"],
      },
      {
        name: "specialist",
        function: {
          description: "Runs reads",
          parameters: { type: "object", properties: { request: { type: "string" } } },
        },
        instructions: "Execute website_read_status.",
        tools: ["website_read_status"],
      },
      {
        name: "website_read_status",
        toolbox: "website_read_status",
      },
    ],
  };
}

describe("manifestAuditor", () => {
  it("passes valid manifest and network with 0 FAIL", () => {
    const report = auditLocalManifestAndNetwork(validManifest(), validNetwork(), {
      targetUrl: "https://example.org/demo/agent-manifest.json",
      links: { version: 1, networks: { demo_mesh: {} } },
      manifestCors: "*",
      networkCors: "*",
      manifestMs: 120,
      networkMs: 80,
    });
    expect(report.verdict).toBe("PASS");
    expect(report.failCount).toBe(0);
    expect(report.metrics.agentCount).toBe(2);
    expect(report.metrics.reachableAgentCount).toBe(2);
  });

  it("fails when front_man does not match an agent", () => {
    const manifest = validManifest();
    manifest.networks[0].front_man = "website_read_status";
    const report = auditLocalManifestAndNetwork(manifest, validNetwork(), {
      targetUrl: "https://example.org/demo/agent-manifest.json",
    });
    expect(report.verdict).toBe("FAIL");
    expect(report.checks.find((c) => c.code === "N6")?.status).toBe("FAIL");
  });

  it("fails when network contains unresolved ${VAR} substitutions", () => {
    const network = validNetwork();
    network.metadata.description = "Points to ${API_HOST}";
    const report = auditLocalManifestAndNetwork(validManifest(), network, {
      targetUrl: "https://example.org/demo/agent-manifest.json",
    });
    expect(report.verdict).toBe("FAIL");
    expect(report.checks.find((c) => c.code === "N4")?.status).toBe("FAIL");
  });

  it("fails on wildcard '*' or boolean true in sly_data", () => {
    const netStar = validNetwork();
    netStar.tools[0].allow = { to_downstream: { sly_data: ["*"] } };
    const starReport = auditLocalManifestAndNetwork(validManifest(), netStar, {
      targetUrl: "https://example.org/demo/agent-manifest.json",
    });
    expect(starReport.checks.find((c) => c.code === "N11")?.status).toBe("FAIL");

    const netBool = validNetwork();
    (netBool.tools[0].allow as Record<string, unknown>).to_downstream = { sly_data: true };
    const boolReport = auditLocalManifestAndNetwork(validManifest(), netBool, {
      targetUrl: "https://example.org/demo/agent-manifest.json",
    });
    expect(boolReport.checks.find((c) => c.code === "N11")?.status).toBe("FAIL");
  });

  it("fails on non-loopback HTTP URL", () => {
    const report = auditLocalManifestAndNetwork(validManifest(), validNetwork(), {
      targetUrl: "http://example.org/demo/agent-manifest.json",
      allowLoopback: false,
    });
    expect(report.checks.find((c) => c.code === "S1")?.status).toBe("FAIL");
    expect(report.checks.find((c) => c.code === "S2")?.status).toBe("FAIL");
  });

  it("blocks private/reserved/loopback IPs against SSRF", () => {
    expect(isPrivateOrReservedHost("127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedHost("10.0.0.4")).toBe(true);
    expect(isPrivateOrReservedHost("192.168.1.1")).toBe(true);
    expect(isPrivateOrReservedHost("169.254.169.254")).toBe(true);
    expect(isPrivateOrReservedHost("172.16.5.9")).toBe(true);
    expect(isPrivateOrReservedHost("localhost")).toBe(true);
    expect(isPrivateOrReservedHost("::1")).toBe(true);
    expect(isPrivateOrReservedHost("montbaga.github.io")).toBe(false);

    const report = auditLocalManifestAndNetwork(validManifest(), validNetwork(), {
      targetUrl: "https://169.254.169.254/latest/meta-data/",
      allowLoopback: true,
    });
    expect(report.checks.find((c) => c.code === "S1")?.status).toBe("FAIL");
  });

  it("reports missing CORS header on remote manifest fetch", async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("agent-manifest.json")) {
        return new Response(JSON.stringify(validManifest()), { status: 200 });
      }
      if (url.endsWith("demo_mesh.network.json")) {
        return new Response(JSON.stringify(validNetwork()), {
          status: 200,
          headers: { "Access-Control-Allow-Origin": "*" },
        });
      }
      return new Response(JSON.stringify({ version: 1, networks: {} }), { status: 200 });
    };
    const report = await auditSiteUrl("https://example.org/demo/", { fetchImpl: mockFetch });
    expect(report.checks.find((c) => c.code === "M2")?.status).toBe("FAIL");
    expect(report.checks.find((c) => c.code === "N2")?.status).toBe("PASS");
    expect(report.metrics.manifestMs).not.toBeNull();
  });

  it("fails secret scan when a provider key pattern appears in manifest", () => {
    const fakeAnthropic = "sk-" + "ant-" + "X".repeat(24);
    const manifest = { ...validManifest(), note: fakeAnthropic };
    const report = auditLocalManifestAndNetwork(manifest, validNetwork(), {
      targetUrl: "https://example.org/demo/agent-manifest.json",
    });
    expect(report.checks.find((c) => c.code === "F1")?.status).toBe("FAIL");
  });

  it("marks M1/L1/N1 as SKIP with plain-English reason when SSRF guard blocks before fetch", async () => {
    let fetchCalled = false;
    const mockFetch: typeof fetch = async () => {
      fetchCalled = true;
      throw new Error("Should not fetch blocked private IP");
    };
    const report = await auditSiteUrl("http://10.0.0.1/", {
      allowLoopback: false,
      fetchImpl: mockFetch,
    });
    expect(fetchCalled).toBe(false);
    expect(report.checks.find((c) => c.code === "S1")?.status).toBe("FAIL");
    for (const code of ["M1", "L1", "N1"]) {
      const check = report.checks.find((c) => c.code === code);
      expect(check?.status).toBe("SKIP");
      expect(check?.summary).toBe("Skipped: blocked by HTTPS/private-address guard");
    }
  });
});
