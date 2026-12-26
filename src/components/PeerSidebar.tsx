import { useEffect, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Plus,
  RotateCcw,
  ScanSearch,
} from "lucide-react";
import type { VerifiedPeerEntry } from "../data/verifiedPeers";
import {
  extractHostname,
  formatMs,
  LIVE_CI_ACTIONS_URL,
  type ProbedPeerStats,
} from "../types/workbench";

interface PeerSidebarProps {
  peers: readonly VerifiedPeerEntry[];
  canvasNodeIds: ReadonlySet<string>;
  probedStats: Record<string, ProbedPeerStats>;
  probingId: string | null;
  activeAuditPeerId?: string | null;
  probeError: string | null;
  isProbingUrl: boolean;
  presetKey?: string;
  onProbeCustomUrl: (url: string) => void;
  onUsePolicySentinel: () => void;
  onAddPeerToCanvas: (peer: VerifiedPeerEntry) => void;
  onInspectPeer: (peer: VerifiedPeerEntry) => void;
}

export function PeerSidebar({
  peers,
  canvasNodeIds,
  probedStats,
  probingId,
  activeAuditPeerId,
  probeError,
  isProbingUrl,
  presetKey,
  onProbeCustomUrl,
  onUsePolicySentinel,
  onAddPeerToCanvas,
  onInspectPeer,
}: PeerSidebarProps) {
  const [urlInput, setUrlInput] = useState("");

  // Clear stale invalid probe text (e.g., http://10.0.0.1/) when switching topology presets
  useEffect(() => {
    setUrlInput("");
  }, [presetKey]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    onProbeCustomUrl(trimmed);
  };

  return (
    <aside className="flex h-full w-full flex-col border-r border-white/[0.065] bg-[#0A0D13] lg:w-[264px] lg:shrink-0">
      {/* Top URL Probe Well */}
      <div className="shrink-0 border-b border-white/[0.06] px-3.5 py-3">
        <div className="flex items-center justify-between">
          <h2 className="spec-label">Peer Registry</h2>
          <span className="tabular-nums font-mono text-[10px] text-[#8B95A5]">
            {peers.length} peers
          </span>
        </div>

        <form onSubmit={handleSubmit} className="mt-2.5 space-y-2">
          <div className="obsidian-well flex items-center gap-2 rounded-lg px-3 py-2">
            <ScanSearch className="h-3.5 w-3.5 shrink-0 text-slate-400" strokeWidth={1.5} />
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://peer-node.example.dev"
              aria-label="Custom site manifest URL"
              className="min-w-0 flex-1 bg-transparent pl-0.5 font-mono text-[11px] text-slate-100 placeholder:text-[#8B95A5] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={isProbingUrl || !urlInput.trim()}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-white/[0.06] px-3 py-1.5 text-[11.5px] font-medium text-slate-200 transition-colors hover:bg-emerald-500/20 hover:text-emerald-200 disabled:cursor-not-allowed disabled:bg-white/[0.03] disabled:text-slate-400"
          >
            {isProbingUrl ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
                Probing…
              </>
            ) : (
              <>
                Inspect &amp; Add
                <ArrowRight className="h-3 w-3" strokeWidth={1.5} />
              </>
            )}
          </button>
        </form>

        {probeError && (
          <div
            role="alert"
            className="mt-2.5 rounded-lg border border-rose-500/25 bg-rose-500/[0.07] p-2.5 text-[11px]"
          >
            <div className="flex items-start gap-1.5">
              <AlertTriangle
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400"
                strokeWidth={1.5}
              />
              <div className="min-w-0 leading-snug">
                <div className="font-semibold text-rose-300">Probe blocked</div>
                <p className="mt-0.5 break-words text-rose-200/80">{probeError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onUsePolicySentinel}
              className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-white/[0.07] px-2 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:bg-emerald-500/20 hover:text-emerald-200"
            >
              <RotateCcw className="h-3 w-3" strokeWidth={1.5} />
              Use Policy Sentinel
            </button>
          </div>
        )}
      </div>

      {/* Borderless flat peer rows separated by hairlines */}
      <div className="relative min-h-0 flex-1">
        <div className="h-full overflow-y-auto pb-8">
          {peers.map((peer) => {
            const isCompanion = peer.category === "companion";
            const onCanvas = canvasNodeIds.has(peer.id);
            const stats = probedStats[peer.id];
            const isProbing = probingId === peer.id;
            const isInspected = activeAuditPeerId === peer.id;
            const hasFail = stats && stats.report.failCount > 0;
            const ledClass = hasFail
              ? "bg-rose-500 shadow-[0_0_8px_rgba(239,68,68,0.8)]"
              : onCanvas || (stats && stats.report.failCount === 0)
                ? "bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.75)]"
                : "bg-slate-600";

            // Distinct trust-tier micro-labels replacing repetitive `BRIDGE` spam
            const trustLabel = isCompanion
              ? "LOCAL"
              : stats && stats.report.failCount === 0
                ? "VERIFIED"
                : "COMMUNITY";
            const trustClass = isCompanion
              ? "text-sky-400/90"
              : stats && stats.report.failCount === 0
                ? "text-emerald-400/90"
                : "text-[#8B95A5]";

            return (
              <div
                key={peer.id}
                className={`group relative border-b border-white/[0.05] px-3.5 py-2.5 transition-all hover:bg-white/[0.03] ${
                  isInspected
                    ? "bg-white/[0.045] border-l-2 border-l-sky-400"
                    : onCanvas
                      ? "border-l-2 border-l-emerald-400/80"
                      : "border-l-2 border-l-transparent opacity-85 hover:opacity-100"
                }`}
              >
                {/* Line 1: LED + Peer name + trust-tier label */}
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 shrink-0 rounded-full transition-shadow ${ledClass}`}
                  />
                  <span
                    title={peer.name}
                    className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-slate-100"
                  >
                    {peer.name}
                  </span>
                  <span
                    className={`shrink-0 font-mono text-[8.5px] uppercase tracking-[0.1em] ${trustClass}`}
                  >
                    {trustLabel}
                  </span>
                </div>

                {/* Line 2: Hostname + right-aligned tabular-nums telemetry */}
                <div className="mt-1 flex items-center justify-between gap-2 pl-3.5">
                  <span
                    title={peer.description}
                    className="min-w-0 truncate font-mono text-[10px] text-[#8B95A5]"
                  >
                    {isCompanion ? "Local companion" : extractHostname(peer.baseUrl)}
                  </span>

                  {stats ? (
                    <span
                      className={`shrink-0 tabular-nums font-mono text-[10px] ${
                        hasFail ? "text-rose-400" : "text-emerald-400"
                      }`}
                    >
                      {hasFail
                        ? `${stats.report.failCount} FAIL · ${formatMs(stats.totalMs)}`
                        : `${stats.report.passCount} PASS · ${formatMs(stats.totalMs)}`}
                    </span>
                  ) : (
                    <span className="shrink-0 tabular-nums font-mono text-[10px] text-[#8B95A5]">
                      {peer.agents} {peer.agents === 1 ? "agent" : "agents"} · {peer.agentTools}{" "}
                      {peer.agentTools === 1 ? "tool" : "tools"}
                    </span>
                  )}
                </div>

                {/* Line 3: Featherlight text-style ghost actions */}
                <div className="mt-1.5 flex items-center justify-between pl-3.5">
                  <button
                    type="button"
                    disabled={onCanvas}
                    onClick={() => onAddPeerToCanvas(peer)}
                    className={`inline-flex items-center gap-1 text-[11px] font-medium transition-colors ${
                      onCanvas
                        ? "cursor-default text-emerald-400/90"
                        : "text-[#8B95A5] hover:text-slate-100 group-hover:text-slate-200"
                    }`}
                  >
                    {onCanvas ? (
                      <>
                        <Check className="h-3 w-3" strokeWidth={2} />
                        Active
                      </>
                    ) : (
                      <>
                        <Plus className="h-3 w-3" strokeWidth={1.5} />
                        Add
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={isProbing}
                    onClick={() => onInspectPeer(peer)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#8B95A5] transition-colors hover:text-emerald-300 group-hover:text-slate-200 disabled:opacity-50"
                  >
                    {isProbing ? (
                      <Loader2 className="h-3 w-3 animate-spin text-emerald-400" strokeWidth={1.5} />
                    ) : (
                      <ScanSearch className="h-3 w-3" strokeWidth={1.5} />
                    )}
                    Inspect
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-7 bg-gradient-to-t from-[#0A0D13] via-[#0A0D13]/85 to-transparent"
        />
      </div>

      {/* Hairline CI Proof Footer with explicit scope */}
      <div className="shrink-0 border-t border-white/[0.06] px-3.5 py-2.5">
        <a
          href={LIVE_CI_ACTIONS_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex w-full items-center justify-between gap-1.5 text-[11px] font-medium text-slate-300 transition-colors hover:text-emerald-300"
        >
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" strokeWidth={1.5} />
            <span className="tabular-nums">27 Official CI · Verified</span>
          </span>
          <ExternalLink className="h-3 w-3 shrink-0 text-[#8B95A5]" strokeWidth={1.5} />
        </a>
      </div>
    </aside>
  );
}
