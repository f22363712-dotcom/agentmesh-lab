import { useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ExternalLink,
  Link2,
  Loader2,
  Plus,
  RotateCcw,
  ScanSearch,
  ShieldCheck,
} from "lucide-react";
import type { VerifiedPeerEntry } from "../data/verifiedPeers";
import {
  extractHostname,
  LIVE_CI_ACTIONS_URL,
  type ProbedPeerStats,
} from "../types/workbench";

interface PeerSidebarProps {
  peers: readonly VerifiedPeerEntry[];
  canvasNodeIds: ReadonlySet<string>;
  probedStats: Record<string, ProbedPeerStats>;
  probingId: string | null;
  probeError: string | null;
  isProbingUrl: boolean;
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
  probeError,
  isProbingUrl,
  onProbeCustomUrl,
  onUsePolicySentinel,
  onAddPeerToCanvas,
  onInspectPeer,
}: PeerSidebarProps) {
  const [urlInput, setUrlInput] = useState("");

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    onProbeCustomUrl(trimmed);
  };

  return (
    <aside className="flex h-full w-full flex-col border-r border-[#E2E8F0] bg-white lg:w-[248px] xl:w-[252px] lg:shrink-0">
      {/* URL Probe Box */}
      <div className="border-b border-[#E2E8F0] p-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[11.5px] font-semibold uppercase tracking-wide text-[#475569]">
            Peer Registry &amp; Probe
          </h2>
          <span className="tabular-nums font-mono text-[10.5px] text-[#64748B]">
            {peers.length} verified
          </span>
        </div>

        <form onSubmit={handleSubmit} className="mt-2 space-y-1.5">
          <input
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://site.example/"
            aria-label="Custom site manifest URL"
            className="w-full rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1.5 font-mono text-[11px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0F5C4D] focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={isProbingUrl || !urlInput.trim()}
            className="flex w-full items-center justify-center gap-1.5 rounded-md border border-[#0F5C4D] bg-[#0F5C4D] px-2.5 py-1.5 text-[12px] font-medium text-white transition-colors hover:bg-[#0B473C] disabled:cursor-not-allowed disabled:border-[#CBD5E1] disabled:bg-slate-200 disabled:text-slate-600"
          >
            {isProbingUrl ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
                Probing...
              </>
            ) : (
              <>
                <ScanSearch className="h-3.5 w-3.5" strokeWidth={1.5} />
                Inspect &amp; Add
              </>
            )}
          </button>
        </form>

        {probeError && (
          <div
            role="alert"
            className="mt-2.5 rounded-md border border-[#FECACA] bg-[#FEF2F2] p-2.5 text-[11.5px] text-[#991B1B]"
          >
            <div className="flex items-start gap-1.5">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B91C1C]" strokeWidth={1.5} />
              <div className="min-w-0 leading-snug">
                <div className="font-semibold text-[#B91C1C]">Probe blocked</div>
                <p className="mt-0.5 break-words text-[#7F1D1D]">{probeError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onUsePolicySentinel}
              className="mt-2 inline-flex w-full items-center justify-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-medium text-[#0F172A] transition-colors hover:border-[#0F5C4D] hover:bg-[#ECFDF5] hover:text-[#0F5C4D]"
            >
              <RotateCcw className="h-3 w-3" strokeWidth={1.5} />
              Use Policy Sentinel
            </button>
          </div>
        )}
      </div>

      {/* Built-in verified peer list */}
      <div className="relative flex-1 min-h-0">
        <div className="h-full overflow-y-auto p-2.5 pb-7 space-y-2">
        {peers.map((peer) => {
          const isCompanion = peer.category === "companion";
          const onCanvas = canvasNodeIds.has(peer.id);
          const stats = probedStats[peer.id];
          const isProbing = probingId === peer.id;

          return (
            <div
              key={peer.id}
              className={`rounded-lg border p-2.5 transition-colors ${
                isCompanion
                  ? "border-[#A7F3D0] bg-[#ECFDF5]/40"
                  : "border-[#E2E8F0] bg-white hover:border-[#CBD5E1]"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    {isCompanion && (
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#0F5C4D]" strokeWidth={1.5} />
                    )}
                    <span
                      title={peer.name}
                      className="truncate text-[12.5px] font-semibold text-[#0F172A]"
                    >
                      {peer.name}
                    </span>
                  </div>
                  <div
                    title={peer.description}
                    className="mt-0.5 truncate font-mono text-[10.5px] text-[#64748B]"
                  >
                    {isCompanion ? "Local companion" : extractHostname(peer.baseUrl)}
                  </div>
                </div>

                {peer.hasBridge && (
                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded border border-[#CBD5E1] bg-white px-1.5 py-0.5 text-[10px] font-medium text-[#334155]">
                    <Link2 className="h-2.5 w-2.5" strokeWidth={1.5} />
                    Bridge
                  </span>
                )}
              </div>

              <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                {stats ? (
                  <>
                    <span
                      className={`tabular-nums rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium ${
                        stats.report.failCount === 0
                          ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#0F5C4D]"
                          : "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]"
                      }`}
                    >
                      {stats.report.failCount > 0
                        ? `${stats.report.failCount} FAIL`
                        : `${stats.report.passCount} PASS`}
                    </span>
                    <span className="tabular-nums rounded border border-[#E2E8F0] bg-[#F8FAFC] px-1.5 py-0.5 font-mono text-[10px] text-[#475569]">
                      {stats.totalMs} ms
                    </span>
                  </>
                ) : (
                  <span className="tabular-nums text-[10.5px] text-[#64748B]">
                    {peer.agents} agent{peer.agents === 1 ? "" : "s"} · {peer.agentTools} tool
                    {peer.agentTools === 1 ? "" : "s"}
                  </span>
                )}
              </div>

              <div className="mt-2.5 flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={onCanvas}
                  onClick={() => onAddPeerToCanvas(peer)}
                  className={`inline-flex flex-1 items-center justify-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
                    onCanvas
                      ? "border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] cursor-default"
                      : "border-[#CBD5E1] bg-white text-[#0F172A] hover:border-[#0F5C4D] hover:bg-[#ECFDF5] hover:text-[#0F5C4D]"
                  }`}
                >
                  {onCanvas ? (
                    <Check className="h-3 w-3 text-[#0F5C4D]" strokeWidth={2} />
                  ) : (
                    <Plus className="h-3 w-3" strokeWidth={1.5} />
                  )}
                  {onCanvas ? "On Canvas" : "Add to Canvas"}
                </button>
                <button
                  type="button"
                  disabled={isProbing}
                  onClick={() => onInspectPeer(peer)}
                  className="inline-flex items-center justify-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-medium text-[#334155] transition-colors hover:border-[#0F5C4D] hover:text-[#0F5C4D] disabled:opacity-60"
                >
                  {isProbing ? (
                    <Loader2 className="h-3 w-3 animate-spin" strokeWidth={1.5} />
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
          className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-gradient-to-t from-white to-transparent"
        />
      </div>

      {/* Subtle CI Conformance proof footer */}
      <div className="shrink-0 border-t border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
        <a
          href={LIVE_CI_ACTIONS_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex w-full items-center justify-between gap-1.5 rounded text-[11px] font-medium text-[#0F5C4D] hover:underline"
        >
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
            Verified 27/27 on live CI
          </span>
          <ExternalLink className="h-3 w-3 shrink-0 text-[#64748B]" strokeWidth={1.5} />
        </a>
      </div>
    </aside>
  );
}
