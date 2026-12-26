/**
 * Execution trace types, deterministic run-to-run diff engine, and resilient
 * localStorage persistence store (capped at 25 runs).
 */

import type { ConsentAuditEntry, ConsentDecision } from "./consentGate";

export type NodeRunStatus =
  | "idle"
  | "running"
  | "awaiting_consent"
  | "done"
  | "error"
  | "cancelled"
  | "skipped";
export type RunMode = "showcase" | "byok";
export type RunStatus = "running" | "completed" | "error" | "cancelled";

export interface ToolTrace {
  readonly id: string;
  readonly toolName: string;
  readonly effect: "read" | "write" | "irreversible";
  readonly args: Record<string, unknown>;
  readonly status: "succeeded" | "error" | "cancelled";
  readonly auditFailCount?: number;
  readonly resultSummary: string;
  readonly latencyMs: number;
  readonly timestamp: string;
}

export interface NodeTrace {
  readonly nodeId: string;
  readonly label: string;
  readonly status: NodeRunStatus;
  readonly startedAt: string;
  readonly endedAt?: string;
  readonly latencyMs: number;
  readonly probeMs?: number;
  readonly humanWaitMs?: number;
  readonly outputText: string;
  readonly error?: string;
  readonly toolCalls: ToolTrace[];
}

export interface RunSnapshot {
  readonly id: string;
  readonly label: string;
  readonly mode: RunMode;
  readonly prompt: string;
  readonly status: RunStatus;
  readonly startedAt: string;
  readonly endedAt: string;
  readonly totalDurationMs: number;
  readonly machineDurationMs?: number;
  readonly humanWaitMs?: number;
  readonly isCanary?: boolean;
  readonly presetId?: string;
  readonly presetLabel?: string;
  readonly siteCount?: number;
  readonly consentOutcome?: "approved" | "denied" | "none";
  readonly finalOutput: string;
  readonly nodeTraces: NodeTrace[];
  readonly consentEvents: ConsentAuditEntry[];
}

export interface OutputDiffLine {
  readonly kind: "same" | "added" | "removed";
  readonly text: string;
}

export interface NodeDiffEntry {
  readonly nodeId: string;
  readonly label: string;
  readonly statusA: NodeRunStatus | "missing";
  readonly statusB: NodeRunStatus | "missing";
  readonly statusChanged: boolean;
  readonly latencyAMs: number;
  readonly latencyBMs: number;
  readonly latencyDeltaMs: number;
  readonly outputDiff: OutputDiffLine[];
}

export interface ConsentDiffEntry {
  readonly actionName: string;
  readonly targetOrigin: string;
  readonly decisionA: ConsentDecision | "missing";
  readonly decisionB: ConsentDecision | "missing";
  readonly changed: boolean;
}

export interface TraceDiffResult {
  readonly runAId: string;
  readonly runBId: string;
  readonly totalDurationAMs: number;
  readonly totalDurationBMs: number;
  readonly totalDurationDeltaMs: number;
  readonly machineDurationAMs: number;
  readonly machineDurationBMs: number;
  readonly machineDurationDeltaMs: number;
  readonly humanWaitAMs: number;
  readonly humanWaitBMs: number;
  readonly humanWaitDeltaMs: number;
  readonly statusChanged: boolean;
  readonly statusA: RunStatus;
  readonly statusB: RunStatus;
  readonly nodeDiffs: NodeDiffEntry[];
  readonly consentDiffs: ConsentDiffEntry[];
  readonly outputDiff: OutputDiffLine[];
  readonly summary: string;
}

export const TRACE_STORAGE_KEY = "agentmesh_lab_traces_v1";
export const MAX_STORED_TRACES = 25;

/**
 * Deterministic LCS-based line diff (compact, predictable, zero external deps).
 */
export function computeLineDiff(textA: string, textB: string): OutputDiffLine[] {
  const linesA = textA === "" ? [] : textA.split(/\r?\n/);
  const linesB = textB === "" ? [] : textB.split(/\r?\n/);
  const n = linesA.length;
  const m = linesB.length;

  // Guard against unexpectedly huge traces.
  if (n * m > 40_000) {
    if (textA === textB) return linesA.map((text) => ({ kind: "same", text }));
    return [
      ...linesA.map((text) => ({ kind: "removed" as const, text })),
      ...linesB.map((text) => ({ kind: "added" as const, text })),
    ];
  }

  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      if (linesA[i] === linesB[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const out: OutputDiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (linesA[i] === linesB[j]) {
      out.push({ kind: "same", text: linesA[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ kind: "removed", text: linesA[i] });
      i += 1;
    } else {
      out.push({ kind: "added", text: linesB[j] });
      j += 1;
    }
  }
  while (i < n) {
    out.push({ kind: "removed", text: linesA[i] });
    i += 1;
  }
  while (j < m) {
    out.push({ kind: "added", text: linesB[j] });
    j += 1;
  }
  return out;
}

function finiteNum(v: unknown, fallback = 0): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

/**
 * Compute structured diff between baseline runA and comparison runB.
 */
export function computeTraceDiff(runA: RunSnapshot, runB: RunSnapshot): TraceDiffResult {
  const tracesA = Array.isArray(runA.nodeTraces) ? runA.nodeTraces : [];
  const tracesB = Array.isArray(runB.nodeTraces) ? runB.nodeTraces : [];
  const nodesA = new Map(tracesA.map((n) => [n.nodeId, n]));
  const nodesB = new Map(tracesB.map((n) => [n.nodeId, n]));
  const allNodeIds = Array.from(new Set([...nodesA.keys(), ...nodesB.keys()]));

  const nodeDiffs: NodeDiffEntry[] = allNodeIds.map((nodeId) => {
    const a = nodesA.get(nodeId);
    const b = nodesB.get(nodeId);
    const statusA = a?.status ?? "missing";
    const statusB = b?.status ?? "missing";
    const latencyAMs = finiteNum(a?.probeMs, finiteNum(a?.latencyMs));
    const latencyBMs = finiteNum(b?.probeMs, finiteNum(b?.latencyMs));
    return {
      nodeId,
      label: b?.label ?? a?.label ?? nodeId,
      statusA,
      statusB,
      statusChanged: statusA !== statusB,
      latencyAMs,
      latencyBMs,
      latencyDeltaMs: Math.round((latencyBMs - latencyAMs) * 100) / 100,
      outputDiff: computeLineDiff(
        typeof a?.outputText === "string" ? a.outputText : "",
        typeof b?.outputText === "string" ? b.outputText : "",
      ),
    };
  });

  const indexConsent = (events: readonly ConsentAuditEntry[] | undefined) => {
    const map = new Map<string, ConsentAuditEntry>();
    const counts = new Map<string, number>();
    for (const e of Array.isArray(events) ? events : []) {
      const base = `${e.actionName}@${e.targetOrigin}`;
      const occ = counts.get(base) ?? 0;
      counts.set(base, occ + 1);
      map.set(`${base}#${occ}`, e);
    }
    return map;
  };
  const consentA = indexConsent(runA.consentEvents);
  const consentB = indexConsent(runB.consentEvents);
  const allConsentKeys = Array.from(new Set([...consentA.keys(), ...consentB.keys()]));

  const consentDiffs: ConsentDiffEntry[] = allConsentKeys.map((key) => {
    const a = consentA.get(key);
    const b = consentB.get(key);
    const decisionA = a?.decision ?? "missing";
    const decisionB = b?.decision ?? "missing";
    return {
      actionName: b?.actionName ?? a?.actionName ?? key,
      targetOrigin: b?.targetOrigin ?? a?.targetOrigin ?? "",
      decisionA,
      decisionB,
      changed: decisionA !== decisionB,
    };
  });

  const totalAMs = finiteNum(runA.totalDurationMs);
  const totalBMs = finiteNum(runB.totalDurationMs);
  const totalDurationDeltaMs = Math.round((totalBMs - totalAMs) * 100) / 100;
  const machineDurationAMs = finiteNum(runA.machineDurationMs, totalAMs);
  const machineDurationBMs = finiteNum(runB.machineDurationMs, totalBMs);
  const machineDurationDeltaMs =
    Math.round((machineDurationBMs - machineDurationAMs) * 100) / 100;
  const humanWaitAMs = finiteNum(runA.humanWaitMs);
  const humanWaitBMs = finiteNum(runB.humanWaitMs);
  const humanWaitDeltaMs = Math.round((humanWaitBMs - humanWaitAMs) * 100) / 100;
  const statusChanges = nodeDiffs.filter((d) => d.statusChanged).length;
  const consentChanges = consentDiffs.filter((d) => d.changed).length;
  const sign = machineDurationDeltaMs >= 0 ? "+" : "";
  const summary =
    `Machine ${sign}${machineDurationDeltaMs}ms · ` +
    `${statusChanges} node status change${statusChanges === 1 ? "" : "s"} · ` +
    `${consentChanges} consent change${consentChanges === 1 ? "" : "s"}`;

  return {
    runAId: runA.id,
    runBId: runB.id,
    totalDurationAMs: totalAMs,
    totalDurationBMs: totalBMs,
    totalDurationDeltaMs,
    machineDurationAMs,
    machineDurationBMs,
    machineDurationDeltaMs,
    humanWaitAMs,
    humanWaitBMs,
    humanWaitDeltaMs,
    statusChanged: runA.status !== runB.status,
    statusA: runA.status,
    statusB: runB.status,
    nodeDiffs,
    consentDiffs,
    outputDiff: computeLineDiff(
      typeof runA.finalOutput === "string" ? runA.finalOutput : "",
      typeof runB.finalOutput === "string" ? runB.finalOutput : "",
    ),
    summary,
  };
}

function getStorage(storage?: Pick<Storage, "getItem" | "setItem">): Pick<Storage, "getItem" | "setItem"> | null {
  if (storage) return storage;
  if (typeof globalThis !== "undefined" && "localStorage" in globalThis && globalThis.localStorage) {
    return globalThis.localStorage;
  }
  return null;
}

export function loadTraces(storage?: Pick<Storage, "getItem" | "setItem">): RunSnapshot[] {
  const store = getStorage(storage);
  if (!store) return [];
  try {
    const raw = store.getItem(TRACE_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is Record<string, unknown> =>
          item !== null &&
          typeof item === "object" &&
          typeof (item as { id?: unknown }).id === "string" &&
          Array.isArray((item as { nodeTraces?: unknown }).nodeTraces),
      )
      .map((raw) => {
        const item = raw as unknown as RunSnapshot;
        const total = finiteNum(item.totalDurationMs);
        return {
          ...item,
          totalDurationMs: total,
          machineDurationMs: finiteNum(item.machineDurationMs, total),
          humanWaitMs: finiteNum(item.humanWaitMs),
          finalOutput: typeof item.finalOutput === "string" ? item.finalOutput : "",
          consentEvents: Array.isArray(item.consentEvents) ? item.consentEvents : [],
        };
      });
  } catch {
    return [];
  }
}

export function saveTrace(
  trace: RunSnapshot,
  storage?: Pick<Storage, "getItem" | "setItem">,
): RunSnapshot[] {
  const existing = loadTraces(storage).filter((t) => t.id !== trace.id);
  const next = [trace, ...existing].slice(0, MAX_STORED_TRACES);
  const store = getStorage(storage);
  if (store) {
    try {
      store.setItem(TRACE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors cleanly; return in-memory list.
    }
  }
  return next;
}

export function deleteTrace(
  id: string,
  storage?: Pick<Storage, "getItem" | "setItem">,
): RunSnapshot[] {
  const next = loadTraces(storage).filter((t) => t.id !== id);
  const store = getStorage(storage);
  if (store) {
    try {
      store.setItem(TRACE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage write errors cleanly.
    }
  }
  return next;
}

export function clearAllTraces(
  storage?: Pick<Storage, "getItem" | "setItem" | "removeItem">,
): RunSnapshot[] {
  const store =
    storage ??
    (typeof globalThis !== "undefined" && "localStorage" in globalThis && globalThis.localStorage
      ? globalThis.localStorage
      : null);
  if (store) {
    try {
      if (typeof store.removeItem === "function") {
        store.removeItem(TRACE_STORAGE_KEY);
      } else {
        store.setItem(TRACE_STORAGE_KEY, "[]");
      }
    } catch {
      // Ignore storage write errors cleanly.
    }
  }
  return [];
}
