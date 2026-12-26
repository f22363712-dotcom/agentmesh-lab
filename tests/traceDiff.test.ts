import { describe, expect, it } from "vitest";
import {
  clearAllTraces,
  computeLineDiff,
  computeTraceDiff,
  deleteTrace,
  loadTraces,
  MAX_STORED_TRACES,
  saveTrace,
  TRACE_STORAGE_KEY,
  type RunSnapshot,
} from "../src/core/traceDiff";

function makeSnapshot(overrides: Partial<RunSnapshot> = {}): RunSnapshot {
  return {
    id: "run-a",
    label: "Run A",
    mode: "showcase",
    prompt: "Audit peer",
    status: "completed",
    startedAt: "2026-12-26T00:00:00.000Z",
    endedAt: "2026-12-26T00:00:01.000Z",
    totalDurationMs: 1000,
    finalOutput: "line 1\nline 2\nline 3",
    nodeTraces: [
      {
        nodeId: "spec_auditor",
        label: "Spec Auditor",
        status: "done",
        startedAt: "2026-12-26T00:00:00.000Z",
        latencyMs: 250,
        outputText: "PASS",
        toolCalls: [],
      },
      {
        nodeId: "policy_sentinel",
        label: "Policy Sentinel",
        status: "done",
        startedAt: "2026-12-26T00:00:00.300Z",
        latencyMs: 500,
        outputText: "approved",
        toolCalls: [],
      },
    ],
    consentEvents: [
      {
        id: "c1",
        actionName: "dispatch_peer_workflow",
        targetOrigin: "https://example.org",
        effect: "irreversible",
        decision: "approved",
        passedFields: ["peerId"],
        blockedFields: [],
        decidedAt: "2026-12-26T00:00:00.500Z",
      },
    ],
    ...overrides,
  };
}

function makeMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

describe("traceDiff", () => {
  it("computes exact latency deltas, status transitions, output line diff, and consent diff", () => {
    const runA = makeSnapshot();
    const runB = makeSnapshot({
      id: "run-b",
      label: "Run B",
      status: "cancelled",
      totalDurationMs: 1350,
      finalOutput: "line 1\nline 2 modified\nline 3",
      nodeTraces: [
        {
          nodeId: "spec_auditor",
          label: "Spec Auditor",
          status: "done",
          startedAt: "2026-12-26T00:01:00.000Z",
          latencyMs: 400,
          outputText: "PASS",
          toolCalls: [],
        },
        {
          nodeId: "policy_sentinel",
          label: "Policy Sentinel",
          status: "cancelled",
          startedAt: "2026-12-26T00:01:00.400Z",
          latencyMs: 200,
          outputText: "denied",
          toolCalls: [],
        },
      ],
      consentEvents: [
        {
          id: "c2",
          actionName: "dispatch_peer_workflow",
          targetOrigin: "https://example.org",
          effect: "irreversible",
          decision: "denied",
          passedFields: ["peerId"],
          blockedFields: [],
          decidedAt: "2026-12-26T00:01:00.600Z",
        },
      ],
    });

    const diff = computeTraceDiff(runA, runB);
    expect(diff.totalDurationDeltaMs).toBe(350);
    expect(diff.statusChanged).toBe(true);
    expect(diff.nodeDiffs.find((n) => n.nodeId === "spec_auditor")?.latencyDeltaMs).toBe(150);
    expect(diff.nodeDiffs.find((n) => n.nodeId === "policy_sentinel")?.statusChanged).toBe(true);
    expect(diff.consentDiffs[0]).toMatchObject({
      decisionA: "approved",
      decisionB: "denied",
      changed: true,
    });
    expect(diff.outputDiff.some((l) => l.kind === "removed" && l.text === "line 2")).toBe(true);
    expect(diff.outputDiff.some((l) => l.kind === "added" && l.text === "line 2 modified")).toBe(true);
  });

  it("computes exact machineDurationDeltaMs separately from wall-clock totalDurationMs", () => {
    const runA = makeSnapshot({
      id: "run-machine-a",
      totalDurationMs: 8210,
      machineDurationMs: 2322,
      humanWaitMs: 5888,
      status: "completed",
    });
    const runB = makeSnapshot({
      id: "run-machine-b",
      totalDurationMs: 775,
      machineDurationMs: 244,
      humanWaitMs: 531,
      status: "cancelled",
    });

    const diff = computeTraceDiff(runA, runB);
    expect(diff.machineDurationAMs).toBe(2322);
    expect(diff.machineDurationBMs).toBe(244);
    expect(diff.machineDurationDeltaMs).toBe(-2078);
    expect(diff.humanWaitAMs).toBe(5888);
    expect(diff.humanWaitBMs).toBe(531);
    expect(diff.humanWaitDeltaMs).toBe(-5357);
    expect(diff.summary).toContain("-2078ms");
    expect(diff.totalDurationDeltaMs).toBe(-7435);
  });

  it("handles identical lines cleanly in computeLineDiff", () => {
    const lines = computeLineDiff("a\nb", "a\nb");
    expect(lines.every((l) => l.kind === "same")).toBe(true);
  });

  it("persists, caps at 25 runs, deletes, and survives corrupt JSON", () => {
    const storage = makeMemoryStorage();
    storage.setItem(TRACE_STORAGE_KEY, "{broken json");
    expect(loadTraces(storage)).toEqual([]);

    for (let i = 0; i < 30; i += 1) {
      saveTrace(makeSnapshot({ id: `run-${i}`, label: `Run ${i}` }), storage);
    }
    const loaded = loadTraces(storage);
    expect(loaded).toHaveLength(25);
    expect(loaded[0].id).toBe("run-29");

    const afterDelete = deleteTrace("run-29", storage);
    expect(afterDelete.some((t) => t.id === "run-29")).toBe(false);
    expect(MAX_STORED_TRACES).toBe(25);

    const afterClear = clearAllTraces(storage);
    expect(afterClear).toEqual([]);
    expect(loadTraces(storage)).toEqual([]);
  });

  it("normalizes legacy V1 snapshots lacking consentEvents, finalOutput, or machineDurationMs", () => {
    const storage = makeMemoryStorage();
    storage.setItem(
      TRACE_STORAGE_KEY,
      JSON.stringify([
        {
          id: "legacy-v1",
          label: "Legacy",
          mode: "showcase",
          status: "completed",
          startedAt: "2026-12-25T00:00:00.000Z",
          endedAt: "2026-12-25T00:00:01.000Z",
          totalDurationMs: 1200,
          nodeTraces: [
            {
              nodeId: "policy_sentinel",
              label: "Policy Sentinel",
              status: "done",
              startedAt: "2026-12-25T00:00:00.000Z",
              latencyMs: 9000,
              probeMs: 320,
              outputText: "ok",
              toolCalls: [],
            },
          ],
        },
      ]),
    );
    const loaded = loadTraces(storage);
    expect(loaded).toHaveLength(1);
    expect(loaded[0].consentEvents).toEqual([]);
    expect(loaded[0].finalOutput).toBe("");
    expect(loaded[0].machineDurationMs).toBe(1200);

    const diff = computeTraceDiff(loaded[0], loaded[0]);
    // Per-node diff uses probeMs (320ms), NOT latencyMs (9000ms including human wait)
    expect(diff.nodeDiffs[0].latencyAMs).toBe(320);
  });

  it("preserves preset metadata and consentOutcome while staying backward-compatible with legacy snapshots", () => {
    const storage = makeMemoryStorage();
    const rich = makeSnapshot({
      id: "run-rich",
      presetId: "ecosystem",
      presetLabel: "Ecosystem",
      siteCount: 4,
      consentOutcome: "denied",
    });
    const legacy = makeSnapshot({ id: "run-legacy" });
    saveTrace(legacy, storage);
    saveTrace(rich, storage);

    const loaded = loadTraces(storage);
    expect(loaded[0]).toMatchObject({
      id: "run-rich",
      presetId: "ecosystem",
      presetLabel: "Ecosystem",
      siteCount: 4,
      consentOutcome: "denied",
    });
    expect(loaded[1].presetLabel).toBeUndefined();
    expect(loaded[1].consentOutcome).toBeUndefined();
  });
});
