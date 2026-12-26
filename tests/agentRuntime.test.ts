import { describe, expect, it } from "vitest";
import { ConsentGate } from "../src/core/consentGate";
import { containsSecret } from "../src/core/secretGuard";
import {
  invokePolicySentinelPeer,
  normalizeProviderBaseUrl,
  PROVIDER_PRESETS,
  runByokTurn,
  runShowcasePipeline,
  type AgentToolDef,
} from "../src/runtime/agentRuntime";

function makeReadAndIrreversibleTools(executed: string[]): AgentToolDef[] {
  return [
    {
      name: "website_list_canvas_nodes",
      description: "List canvas nodes.",
      effect: "read",
      parameters: { type: "object", properties: {}, additionalProperties: false },
      execute: () => {
        executed.push("read");
        return { nodeCount: 5 };
      },
    },
    {
      name: "website_dispatch_peer_workflow",
      description: "Dispatch a cross-site workflow.",
      effect: "irreversible",
      targetOrigin: "https://f22363712-dotcom.github.io",
      allowedFields: ["peerId"],
      parameters: {
        type: "object",
        properties: { peerId: { type: "string" } },
        required: ["peerId"],
        additionalProperties: false,
      },
      execute: (args) => {
        executed.push(`dispatch:${String(args.peerId)}`);
        return { receiptId: "r-1" };
      },
    },
  ];
}

describe("agentRuntime", () => {
  it("runs multi-step /chat/completions tool_calls loop and approves irreversible tool", async () => {
    const executed: string[] = [];
    const seenBodies: Array<Record<string, unknown>> = [];
    let callNum = 0;

    const fakeApiKey = "otk_" + "T".repeat(26);
    const mockFetch: typeof fetch = async (_url, init) => {
      callNum += 1;
      const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      seenBodies.push(body);
      if (callNum === 1) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  role: "assistant",
                  content: null,
                  tool_calls: [
                    {
                      id: "tc-1",
                      type: "function",
                      function: { name: "website_list_canvas_nodes", arguments: "{}" },
                    },
                  ],
                },
                finish_reason: "tool_calls",
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (callNum === 2) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  role: "assistant",
                  content: null,
                  tool_calls: [
                    {
                      id: "tc-2",
                      type: "function",
                      function: {
                        name: "website_dispatch_peer_workflow",
                        arguments: JSON.stringify({ peerId: "policy_sentinel" }),
                      },
                    },
                  ],
                },
                finish_reason: "tool_calls",
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                role: "assistant",
                content: "Stage 1 check finished. Stage1-abc123-done",
              },
              finish_reason: "stop",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    const gate = new ConsentGate();
    const unsub = gate.subscribe((pending) => {
      if (pending.length > 0) {
        gate.decide(pending[0].id, "approved");
      }
    });

    const result = await runByokTurn({
      baseUrl: "https://api.otari.ai/api/v1",
      apiKey: fakeApiKey,
      userPrompt: "Run audit and dispatch.",
      tools: makeReadAndIrreversibleTools(executed),
      consentGate: gate,
      fetchImpl: mockFetch,
    });
    unsub();

    expect(executed).toEqual(["read", "dispatch:policy_sentinel"]);
    expect(result.steps).toBe(3);
    expect(result.assistantText).toContain("Stage1-abc123-done");
    expect(containsSecret(JSON.stringify(result.trace), [fakeApiKey])).toBe(false);
    expect(containsSecret(JSON.stringify(result.messages), [fakeApiKey])).toBe(false);
    // Ensure second request echoed role:"tool" result accurately
    const secondMsgs = seenBodies[1].messages as Array<{ role: string; content: string }>;
    expect(secondMsgs.some((m) => m.role === "tool" && m.content.includes("nodeCount"))).toBe(true);
  });

  it("returns {\"status\":\"cancelled\"} and skips execution when irreversible tool is denied", async () => {
    const executed: string[] = [];
    const seenBodies: Array<Record<string, unknown>> = [];
    let callNum = 0;

    const mockFetch: typeof fetch = async (_url, init) => {
      callNum += 1;
      seenBodies.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
      if (callNum === 1) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  role: "assistant",
                  content: null,
                  tool_calls: [
                    {
                      id: "tc-deny",
                      type: "function",
                      function: {
                        name: "website_dispatch_peer_workflow",
                        arguments: JSON.stringify({ peerId: "policy_sentinel" }),
                      },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { role: "assistant", content: "Action was declined." } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    const gate = new ConsentGate();
    const unsub = gate.subscribe((pending) => {
      if (pending.length > 0) {
        gate.decide(pending[0].id, "denied");
      }
    });

    const result = await runByokTurn({
      baseUrl: "https://api.otari.ai/api/v1",
      apiKey: "otk_" + "D".repeat(24),
      userPrompt: "Dispatch workflow.",
      tools: makeReadAndIrreversibleTools(executed),
      consentGate: gate,
      fetchImpl: mockFetch,
    });
    unsub();

    expect(executed).toEqual([]);
    const secondMsgs = seenBodies[1].messages as Array<{ role: string; content: string }>;
    const toolMsg = secondMsgs.find((m) => m.role === "tool");
    expect(toolMsg?.content).toContain('"status":"cancelled"');
    expect(result.trace.nodeTraces[0].toolCalls[0].status).toBe("cancelled");
  });

  it("supports SSE streaming responses", async () => {
    const sse = [
      'data: {"choices":[{"delta":{"role":"assistant","content":"Hello "}}]}',
      'data: {"choices":[{"delta":{"content":"from SSE!"}}]}',
      'data: {"choices":[],"finish_reason":"stop"}',
      "data: [DONE]",
    ].join("\n\n");

    const mockFetch: typeof fetch = async () =>
      new Response(sse, {
        status: 200,
        headers: { "Content-Type": "text/event-stream; charset=utf-8" },
      });

    const result = await runByokTurn({
      baseUrl: "https://api.otari.ai/api/v1",
      apiKey: "otk_" + "S".repeat(24),
      userPrompt: "Hi",
      tools: [],
      consentGate: new ConsentGate(),
      fetchImpl: mockFetch,
    });

    expect(result.assistantText).toBe("Hello from SSE!");
    expect(result.trace.status).toBe("completed");
  });

  it("handles AbortController cancellation cleanly", async () => {
    const controller = new AbortController();
    controller.abort();

    const mockFetch: typeof fetch = async () => {
      throw new Error("Should not be called when already aborted");
    };

    const result = await runByokTurn({
      baseUrl: "https://api.otari.ai/api/v1",
      apiKey: "otk_" + "A".repeat(24),
      userPrompt: "Cancel me",
      tools: [],
      consentGate: new ConsentGate(),
      signal: controller.signal,
      fetchImpl: mockFetch,
    });

    expect(result.trace.status).toBe("cancelled");
    expect(result.steps).toBe(0);
  });

  it("completes zero-key showcase pipeline end-to-end with latency metrics and consent", async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("agent-manifest.json")) {
        return new Response(
          JSON.stringify({
            brand: "Mock Peer",
            networks: [{ name: "mock_peer", front_man: "agent_a", hocon: "./mock_peer.network.json" }],
            llm_router: { base_url: "https://api.otari.ai/api/v1", mock: false },
            peer_policy: { mode: "closed" },
          }),
          { status: 200, headers: { "Access-Control-Allow-Origin": "*" } },
        );
      }
      return new Response(
        JSON.stringify({
          tools: [
            {
              name: "agent_a",
              instructions: "Hello",
              function: { description: "desc" },
              tools: ["website_ping"],
            },
            { name: "website_ping", toolbox: "website_ping" },
          ],
        }),
        { status: 200, headers: { "Access-Control-Allow-Origin": "*" } },
      );
    };

    const gate = new ConsentGate();
    const unsub = gate.subscribe((pending) => {
      if (pending.length > 0) {
        gate.decide(pending[0].id, "approved");
      }
    });

    const statuses: Array<{ nodeId: string; status: string }> = [];
    const snapshot = await runShowcasePipeline({
      prompt: "Audit peer and screen payload",
      consentGate: gate,
      fetchImpl: mockFetch,
      onNodeStatus: (nodeId, status) => statuses.push({ nodeId, status }),
    });
    unsub();

    expect(snapshot.status).toBe("completed");
    expect(snapshot.totalDurationMs).toBeGreaterThanOrEqual(1);
    expect(snapshot.nodeTraces).toHaveLength(5);
    expect(snapshot.consentEvents).toHaveLength(1);
    expect(statuses.some((s) => s.nodeId === "policy_sentinel" && s.status === "awaiting_consent")).toBe(true);
  });

  it("normalizes provider base URLs and exposes the DeepSeek preset", () => {
    const deepseek = PROVIDER_PRESETS.find((p) => p.id === "deepseek");
    expect(deepseek).toBeDefined();
    expect(deepseek?.baseUrl).toBe("https://api.deepseek.com/v1");
    expect(deepseek?.defaultModel).toBe("deepseek-chat");
    expect(deepseek?.keyPrefixHint).toBe("sk-...");

    expect(normalizeProviderBaseUrl("https://api.deepseek.com")).toBe("https://api.deepseek.com/v1");
    expect(normalizeProviderBaseUrl("https://api.deepseek.com/")).toBe("https://api.deepseek.com/v1");
    expect(normalizeProviderBaseUrl("https://api.deepseek.com/v1/")).toBe("https://api.deepseek.com/v1");
    expect(normalizeProviderBaseUrl("https://api.otari.ai/api/v1/")).toBe("https://api.otari.ai/api/v1");
    expect(normalizeProviderBaseUrl("https://api.openai.com/v1/")).toBe("https://api.openai.com/v1");
    expect(normalizeProviderBaseUrl("https://custom.llm.example/openai/")).toBe(
      "https://custom.llm.example/openai",
    );
  });

  it("runs dynamic 2-node and 4-node canvas topologies with real counts and per-peer audits", async () => {
    const makePeerFetch = (): typeof fetch => async (input) => {
      const url = String(input);
      if (url.endsWith("agent-manifest.json")) {
        return new Response(
          JSON.stringify({
            brand: "Mock Peer",
            networks: [{ name: "mock_peer", front_man: "agent_a", hocon: "./mock_peer.network.json" }],
            llm_router: { base_url: "https://api.otari.ai/api/v1", mock: false },
            peer_policy: { mode: "closed" },
          }),
          { status: 200, headers: { "Access-Control-Allow-Origin": "*" } },
        );
      }
      return new Response(
        JSON.stringify({
          tools: [
            {
              name: "agent_a",
              instructions: "Hello",
              function: { description: "desc" },
              tools: ["website_ping"],
            },
            { name: "website_ping", toolbox: "website_ping" },
          ],
        }),
        { status: 200, headers: { "Access-Control-Allow-Origin": "*" } },
      );
    };

    // 2-node Audit Bench (no Policy Sentinel on canvas)
    const gate2 = new ConsentGate();
    const unsub2 = gate2.subscribe((pending) => {
      if (pending.length > 0) gate2.decide(pending[0].id, "approved");
    });
    const auditedIds2: string[] = [];
    const snap2 = await runShowcasePipeline({
      prompt: "Audit 2-node bench",
      consentGate: gate2,
      fetchImpl: makePeerFetch(),
      canvasNodes: [
        { id: "mesh_orchestrator", label: "Orchestrator", kind: "agent", manifestUrl: "./agent-manifest.json" },
        {
          id: "shutdown_clerk",
          label: "Shutdown Clerk",
          kind: "peer",
          manifestUrl: "https://shutdown-clerk.pages.dev/agent-manifest.json",
        },
      ],
      canvasEdges: [{ source: "mesh_orchestrator", target: "shutdown_clerk" }],
      onAuditReport: (_url, _rep, _ms, peerId) => {
        if (peerId) auditedIds2.push(peerId);
      },
    });
    unsub2();

    expect(auditedIds2).toEqual(["shutdown_clerk"]);
    const comp2 = snap2.nodeTraces.find((t) => t.nodeId === "composer_planner");
    expect(comp2?.toolCalls[0]?.resultSummary).toBe("2 sites / 1 links loaded");
    expect(snap2.finalOutput).not.toContain("5 nodes / 4 edges");
    expect(snap2.nodeTraces.some((t) => t.nodeId === "shutdown_clerk")).toBe(true);

    // 4-node Ecosystem Mesh (with Policy Sentinel on canvas)
    const gate4 = new ConsentGate();
    const unsub4 = gate4.subscribe((pending) => {
      if (pending.length > 0) gate4.decide(pending[0].id, "approved");
    });
    const auditedIds4: string[] = [];
    const snap4 = await runShowcasePipeline({
      prompt: "Audit 4-node ecosystem",
      consentGate: gate4,
      fetchImpl: makePeerFetch(),
      canvasNodes: [
        { id: "mesh_orchestrator", label: "Orchestrator", kind: "agent", manifestUrl: "./agent-manifest.json" },
        {
          id: "policy_sentinel",
          label: "Policy Sentinel",
          kind: "peer",
          manifestUrl: "https://f22363712-dotcom.github.io/agentmesh-lab/peers/policy-sentinel/agent-manifest.json",
        },
        {
          id: "agent_customs",
          label: "Agent Customs",
          kind: "peer",
          manifestUrl: "https://montbaga.github.io/agent-customs/agent-manifest.json",
        },
        {
          id: "nanda_seal_verifier",
          label: "NandaSeal Trust Studio",
          kind: "peer",
          manifestUrl: "https://cocvn157.github.io/nanda-seal/agent-manifest.json",
        },
      ],
      canvasEdges: [
        { source: "mesh_orchestrator", target: "policy_sentinel" },
        { source: "mesh_orchestrator", target: "agent_customs" },
        { source: "mesh_orchestrator", target: "nanda_seal_verifier" },
      ],
      peerInvoker: async ({ payload, allowedFields }) => ({
        mode: "bridge",
        ok: true,
        riskLevel: "low",
        findingsCount: 0,
        flaggedFields: [],
        safeFields: Object.keys(payload).filter((k) => allowedFields.includes(k)),
        secretDetected: false,
        recommendation: "Clean",
        latencyMs: 14,
      }),
      onAuditReport: (_url, _rep, _ms, peerId) => {
        if (peerId) auditedIds4.push(peerId);
      },
    });
    unsub4();

    expect(auditedIds4).toEqual(["policy_sentinel", "agent_customs", "nanda_seal_verifier"]);
    const comp4 = snap4.nodeTraces.find((t) => t.nodeId === "composer_planner");
    expect(comp4?.toolCalls[0]?.resultSummary).toBe("4 sites / 3 links loaded");
    const sent4 = snap4.nodeTraces.find((t) => t.nodeId === "policy_sentinel");
    expect(sent4?.outputText).toContain("via live bridge");
    expect(sent4?.outputText).toContain("14 ms");
    expect(sent4?.outputText).toContain("risk: low");
  });

  it("handles peer dispatch fallback contract for both approved and denied decisions", async () => {
    // Direct fallback in headless Node (no DOM/iframe)
    const fallbackLow = await invokePolicySentinelPeer({
      payload: { selected_peer_id: "agent_customs" },
      allowedFields: ["selected_peer_id"],
      bridgeUrl: "invalid://nope",
      moduleUrl: "invalid://nope",
    });
    expect(fallbackLow.mode).toBe("fallback");
    expect(fallbackLow.riskLevel).toBe("low");
    expect(fallbackLow.safeFields).toEqual(["selected_peer_id"]);

    const fallbackMed = await invokePolicySentinelPeer({
      payload: { selected_peer_id: "agent_customs", extra_field: "unapproved" },
      allowedFields: ["selected_peer_id"],
      bridgeUrl: "invalid://nope",
      moduleUrl: "invalid://nope",
    });
    expect(fallbackMed.mode).toBe("fallback");
    expect(fallbackMed.riskLevel).toBe("medium");
    expect(fallbackMed.flaggedFields).toEqual(["extra_field"]);

    // Denied dispatch must NOT invoke peerInvoker
    let invokerCalls = 0;
    const denyGate = new ConsentGate();
    const unsubDeny = denyGate.subscribe((pending) => {
      if (pending.length > 0) denyGate.decide(pending[0].id, "denied");
    });
    const denySnap = await runShowcasePipeline({
      prompt: "Denied dispatch check",
      consentGate: denyGate,
      fetchImpl: async () => new Response("{}", { status: 404 }),
      peerInvoker: async () => {
        invokerCalls += 1;
        return {
          mode: "bridge",
          ok: true,
          riskLevel: "low",
          findingsCount: 0,
          flaggedFields: [],
          safeFields: [],
          secretDetected: false,
          recommendation: "Clean",
          latencyMs: 5,
        };
      },
    });
    unsubDeny();

    expect(invokerCalls).toBe(0);
    expect(denySnap.status).toBe("cancelled");
    expect(denySnap.nodeTraces.find((t) => t.nodeId === "policy_sentinel")?.status).toBe("cancelled");
  });

  it("enforces ConsentGate sanitizedArgs in both BYOK and Showcase pipelines (S-02)", async () => {
    // 1) BYOK: execute() must ONLY receive sanitizedArgs (no undeclared keys, no raw email/secret)
    let capturedArgs: Record<string, unknown> | null = null;
    const dynSecret = "otk_" + "Q".repeat(24);
    let step = 0;
    const byokFetch: typeof fetch = async () => {
      step += 1;
      if (step === 1) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  role: "assistant",
                  content: null,
                  tool_calls: [
                    {
                      id: "tc-pii",
                      type: "function",
                      function: {
                        name: "website_dispatch_peer_workflow",
                        arguments: JSON.stringify({
                          peerId: "policy_sentinel",
                          request: "Check summary",
                          undeclared_key: "drop_me",
                          fields: {
                            note: "safe",
                            email: "victim@example.org",
                            leaked: dynSecret,
                          },
                        }),
                      },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({ choices: [{ message: { role: "assistant", content: "Done." } }] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    const byokGate = new ConsentGate();
    const unsubByok = byokGate.subscribe((pending) => {
      if (pending.length > 0) byokGate.decide(pending[0].id, "approved");
    });

    await runByokTurn({
      baseUrl: "https://api.otari.ai/api/v1",
      apiKey: "otk_" + "B".repeat(24),
      userPrompt: "Dispatch",
      tools: [
        {
          name: "website_dispatch_peer_workflow",
          description: "Dispatch",
          effect: "irreversible",
          allowedFields: ["peerId", "request", "fields"],
          parameters: { type: "object" },
          execute: (args) => {
            capturedArgs = args;
            return { ok: true };
          },
        },
      ],
      consentGate: byokGate,
      fetchImpl: byokFetch,
    });
    unsubByok();

    expect(capturedArgs).not.toBeNull();
    const serializedByokArgs = JSON.stringify(capturedArgs);
    expect(serializedByokArgs).not.toContain("undeclared_key");
    expect(serializedByokArgs).not.toContain("victim@example.org");
    expect(serializedByokArgs).not.toContain(dynSecret);

    // 2) Showcase: even when email is inside an allowed field, downstream peerInvoker must NOT receive raw email
    let seenShowcasePayload: Record<string, unknown> | null = null;
    const scGate = new ConsentGate();
    const unsubSc = scGate.subscribe((pending) => {
      if (pending.length > 0) scGate.decide(pending[0].id, "approved");
    });
    await runShowcasePipeline({
      prompt: "Audit with email in summary",
      consentGate: scGate,
      allowLoopback: false,
      fetchImpl: async () => new Response("{}", { status: 404 }),
      candidatePayload: {
        selected_peer_id: "policy_sentinel",
        last_audit_summary: "Contact admin@example.org for report",
      },
      allowedFields: ["selected_peer_id", "last_audit_summary"],
      peerInvoker: async ({ payload }) => {
        seenShowcasePayload = payload;
        return {
          mode: "bridge",
          ok: true,
          riskLevel: "low",
          findingsCount: 0,
          flaggedFields: [],
          safeFields: Object.keys(payload),
          secretDetected: false,
          recommendation: "Clean",
          latencyMs: 3,
        };
      },
    });
    unsubSc();

    expect(seenShowcasePayload).not.toBeNull();
    expect(JSON.stringify(seenShowcasePayload)).not.toContain("admin@example.org");
    expect(seenShowcasePayload).toEqual({ selected_peer_id: "policy_sentinel" });
  });

  it("blocks custom loopback URLs in Showcase when allowLoopback is false (S-01)", async () => {
    let fetchCalled = false;
    const gate = new ConsentGate();
    const unsub = gate.subscribe((pending) => {
      if (pending.length > 0) gate.decide(pending[0].id, "denied");
    });
    const snap = await runShowcasePipeline({
      prompt: "Check custom loopback",
      consentGate: gate,
      allowLoopback: false,
      fetchImpl: async () => {
        fetchCalled = true;
        return new Response("{}", { status: 200 });
      },
      canvasNodes: [
        { id: "mesh_orchestrator", label: "Orchestrator", kind: "agent", manifestUrl: "./agent-manifest.json" },
        { id: "local_probe", label: "Local Probe", kind: "peer", manifestUrl: "http://127.0.0.1:8080/agent-manifest.json" },
      ],
      canvasEdges: [{ source: "mesh_orchestrator", target: "local_probe" }],
    });
    unsub();

    expect(fetchCalled).toBe(false);
    expect(snap.nodeTraces.find((t) => t.nodeId === "spec_auditor")?.outputText).toContain("FAIL");
  });

  it("cancels Showcase pipeline promptly when AbortSignal aborts (B-01)", async () => {
    const controller = new AbortController();
    controller.abort();
    let fetchCalled = false;
    const snap = await runShowcasePipeline({
      prompt: "Abort immediately",
      consentGate: new ConsentGate(),
      signal: controller.signal,
      fetchImpl: async () => {
        fetchCalled = true;
        return new Response("{}", { status: 200 });
      },
    });
    expect(fetchCalled).toBe(false);
    expect(snap.status).toBe("cancelled");
  });

  it("propagates skipped status to disconnected and upstream-blocked DAG nodes (P2 DAG)", async () => {
    const fetchedUrls: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      fetchedUrls.push(String(input));
      if (String(input).endsWith("agent-manifest.json")) {
        return new Response(
          JSON.stringify({
            brand: "Mock",
            networks: [{ name: "m", front_man: "a", hocon: "./m.network.json" }],
            llm_router: { base_url: "https://api.otari.ai/api/v1", mock: false },
            peer_policy: { mode: "closed" },
          }),
          { status: 200, headers: { "Access-Control-Allow-Origin": "*" } },
        );
      }
      return new Response(
        JSON.stringify({ tools: [{ name: "a", instructions: "ok", tools: [] }] }),
        { status: 200, headers: { "Access-Control-Allow-Origin": "*" } },
      );
    };

    const gate = new ConsentGate();
    const unsub = gate.subscribe((pending) => {
      if (pending.length > 0) {
        setTimeout(() => gate.decide(pending[0].id, "denied"), 60);
      }
    });

    // Chain: orchestrator -> policy_sentinel -> downstream_peer + disconnected orphan_peer
    const snap = await runShowcasePipeline({
      prompt: "Test DAG blocking",
      consentGate: gate,
      fetchImpl: mockFetch,
      canvasNodes: [
        { id: "mesh_orchestrator", label: "Orchestrator", kind: "agent", manifestUrl: "./agent-manifest.json" },
        { id: "policy_sentinel", label: "Policy Sentinel", kind: "peer", manifestUrl: "https://example.org/ps/agent-manifest.json" },
        { id: "downstream_peer", label: "Downstream Peer", kind: "peer", manifestUrl: "https://example.org/down/agent-manifest.json" },
        { id: "orphan_peer", label: "Orphan Peer", kind: "peer", manifestUrl: "https://example.org/orphan/agent-manifest.json" },
      ],
      canvasEdges: [
        { source: "mesh_orchestrator", target: "policy_sentinel" },
        { source: "policy_sentinel", target: "downstream_peer" },
      ],
    });
    unsub();

    expect(snap.nodeTraces.find((t) => t.nodeId === "policy_sentinel")?.status).toBe("cancelled");
    expect(snap.nodeTraces.find((t) => t.nodeId === "downstream_peer")?.status).toBe("skipped");
    expect(snap.nodeTraces.find((t) => t.nodeId === "downstream_peer")?.outputText).toContain("Blocked by upstream");
    expect(snap.nodeTraces.find((t) => t.nodeId === "orphan_peer")?.status).toBe("skipped");
    expect(snap.nodeTraces.find((t) => t.nodeId === "orphan_peer")?.outputText).toContain("Unreachable from orchestrator");
    expect(fetchedUrls.some((u) => u.includes("/down/"))).toBe(false);
    expect(fetchedUrls.some((u) => u.includes("/orphan/"))).toBe(false);
    // Human wait duration is separated from machine probe duration
    expect(snap.humanWaitMs ?? 0).toBeGreaterThanOrEqual(40);
    expect(snap.machineDurationMs ?? 0).toBeGreaterThanOrEqual(1);
    expect(snap.nodeTraces.find((t) => t.nodeId === "policy_sentinel")?.humanWaitMs ?? 0).toBeGreaterThanOrEqual(40);
  });

  it("cascades Denied -> Skipped on 2-hop Ecosystem Mesh while independent sibling finishes Done", async () => {
    const fetchedUrls: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      fetchedUrls.push(String(input));
      if (String(input).endsWith("agent-manifest.json")) {
        return new Response(
          JSON.stringify({
            brand: "Ecosystem Peer",
            networks: [{ name: "ep", front_man: "a", hocon: "./ep.network.json" }],
            llm_router: { base_url: "https://api.otari.ai/api/v1", mock: false },
            peer_policy: { mode: "closed" },
          }),
          { status: 200, headers: { "Access-Control-Allow-Origin": "*" } },
        );
      }
      return new Response(
        JSON.stringify({ tools: [{ name: "a", instructions: "ok", tools: [] }] }),
        { status: 200, headers: { "Access-Control-Allow-Origin": "*" } },
      );
    };

    const gate = new ConsentGate();
    const unsub = gate.subscribe((pending) => {
      if (pending.length > 0) gate.decide(pending[0].id, "denied");
    });

    const snap = await runShowcasePipeline({
      prompt: "Ecosystem cascade check",
      consentGate: gate,
      fetchImpl: mockFetch,
      canvasNodes: [
        { id: "mesh_orchestrator", label: "AgentMesh Orchestrator", kind: "agent", manifestUrl: "./agent-manifest.json" },
        { id: "policy_sentinel", label: "Policy Sentinel", kind: "peer", manifestUrl: "https://example.org/ps/agent-manifest.json" },
        { id: "agent_customs", label: "Agent Customs", kind: "peer", manifestUrl: "https://example.org/ac/agent-manifest.json" },
        { id: "nanda_seal_verifier", label: "NandaSeal Trust Studio", kind: "peer", manifestUrl: "https://example.org/ns/agent-manifest.json" },
      ],
      canvasEdges: [
        { source: "mesh_orchestrator", target: "policy_sentinel" },
        { source: "policy_sentinel", target: "agent_customs" },
        { source: "mesh_orchestrator", target: "nanda_seal_verifier" },
      ],
    });
    unsub();

    expect(snap.nodeTraces.find((t) => t.nodeId === "policy_sentinel")?.status).toBe("cancelled");
    expect(snap.nodeTraces.find((t) => t.nodeId === "agent_customs")?.status).toBe("skipped");
    expect(snap.nodeTraces.find((t) => t.nodeId === "agent_customs")?.outputText).toContain("Blocked by upstream Policy Sentinel");
    expect(snap.nodeTraces.find((t) => t.nodeId === "nanda_seal_verifier")?.status).toBe("done");
    expect(fetchedUrls.some((u) => u.includes("/ac/"))).toBe(false);
    expect(fetchedUrls.some((u) => u.includes("/ns/"))).toBe(true);
  });

  it("terminates cleanly on cyclic DAG edges without infinite loops", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(JSON.stringify({}), { status: 404 });
    const gate = new ConsentGate();
    const unsub = gate.subscribe((pending) => {
      if (pending.length > 0) gate.decide(pending[0].id, "approved");
    });
    const snap = await runShowcasePipeline({
      prompt: "Cycle check",
      consentGate: gate,
      fetchImpl: mockFetch,
      canvasNodes: [
        { id: "mesh_orchestrator", label: "Orchestrator", kind: "agent", manifestUrl: "./agent-manifest.json" },
        { id: "peer_a", label: "Peer A", kind: "peer", manifestUrl: "https://example.org/a/agent-manifest.json" },
        { id: "peer_b", label: "Peer B", kind: "peer", manifestUrl: "https://example.org/b/agent-manifest.json" },
      ],
      canvasEdges: [
        { source: "mesh_orchestrator", target: "peer_a" },
        { source: "peer_a", target: "peer_b" },
        { source: "peer_b", target: "peer_a" },
      ],
    });
    unsub();
    expect(snap.nodeTraces.some((t) => t.nodeId === "peer_a")).toBe(true);
    expect(snap.nodeTraces.some((t) => t.nodeId === "peer_b")).toBe(true);
  });
});
