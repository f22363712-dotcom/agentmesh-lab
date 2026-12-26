import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Loader2,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { formatMs, type ChatTranscriptItem, type WorkbenchMode } from "../types/workbench";

function formatToolTargetTag(args: Record<string, unknown>): string | null {
  const raw = typeof args.peerId === "string" && args.peerId.trim() ? args.peerId.trim() : null;
  if (!raw) return null;
  if (raw === "nanda_seal_verifier") return "nanda_seal";
  return raw;
}

interface ChatConsentTabProps {
  messages: ChatTranscriptItem[];
  mode: WorkbenchMode;
  isRunning: boolean;
  hasApiKey: boolean;
  providerLabel: string;
  hasPendingConsent?: boolean;
  onReviewGate?: () => void;
  onSendPrompt: (prompt: string) => void;
}

export function ChatConsentTab({
  messages,
  mode,
  isRunning,
  hasApiKey,
  providerLabel,
  hasPendingConsent = false,
  onReviewGate,
  onSendPrompt,
}: ChatConsentTabProps) {
  const [input, setInput] = useState("");
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({});
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, isRunning, hasPendingConsent]);

  const submitMessage = () => {
    const trimmed = input.trim();
    if (!trimmed || isRunning) return;
    setInput("");
    onSendPrompt(trimmed);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && (!e.shiftKey || e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      submitMessage();
    }
  };

  const toggleTool = (key: string) => {
    setExpandedTools((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0A0D13]">
      {/* Subtle unboxed status line */}
      <div className="flex shrink-0 items-center justify-between border-b border-white/[0.05] px-4 py-2 font-mono text-[10px] text-[#8B95A5]">
        <span className="truncate">
          {mode === "byok" && hasApiKey
            ? `BYOK LIVE · ${providerLabel.toUpperCase()}`
            : mode === "byok" && !hasApiKey
              ? "BYOK · ADD KEY ABOVE"
              : "SHOWCASE · LIVE PROBE"}
        </span>
        {hasPendingConsent ? (
          <span className="inline-flex shrink-0 items-center gap-1.5 text-amber-400">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse" />
            Awaiting approval
          </span>
        ) : (
          <span className="inline-flex shrink-0 items-center gap-1 text-emerald-300/90">
            <ShieldCheck className="h-3 w-3 text-emerald-400" strokeWidth={1.6} />
            Gate: Armed
          </span>
        )}
      </div>

      {/* Borderless Cursor/Linear-style editorial stream */}
      <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4">
        {messages.map((msg) => {
          const isUser = msg.role === "user";
          return (
            <div
              key={msg.id}
              className={`border-l-2 pl-3.5 text-[12.5px] leading-relaxed ${
                isUser
                  ? "border-slate-600/80 bg-white/[0.035] py-2 pr-3 rounded-r-md"
                  : msg.isError
                    ? "border-rose-500/80"
                    : "border-emerald-500/70"
              }`}
            >
              <div className="mb-1 flex items-center justify-between gap-2">
                <span
                  className={`font-mono text-[10px] uppercase tracking-[0.12em] ${
                    isUser
                      ? "text-slate-400"
                      : msg.isError
                        ? "text-rose-400"
                        : "text-emerald-400"
                  }`}
                >
                  {isUser ? "You" : msg.isError ? "Error" : "AgentMesh"}
                </span>
                <span className="tabular-nums font-mono text-[10px] text-[#8B95A5]">
                  {msg.timestamp}
                </span>
              </div>

              <div className="whitespace-pre-wrap break-words text-slate-200">{msg.text}</div>

              {/* Single-line monospace execution logs */}
              {msg.toolCalls && msg.toolCalls.length > 0 && (
                <div className="mt-3 space-y-1">
                  {msg.toolCalls.map((tc) => {
                    const key = `${msg.id}-${tc.id}`;
                    const open = Boolean(expandedTools[key]);
                    const hasAuditFail =
                      tc.status === "succeeded" &&
                      typeof tc.auditFailCount === "number" &&
                      tc.auditFailCount > 0;
                    const statusLabel = hasAuditFail
                      ? `${tc.auditFailCount} FAIL`
                      : tc.status === "succeeded"
                        ? "OK"
                        : tc.status === "cancelled"
                          ? "Denied"
                          : "ERR";
                    const statusColor = hasAuditFail
                      ? "text-rose-400"
                      : tc.status === "succeeded"
                        ? "text-emerald-400"
                        : tc.status === "cancelled"
                          ? "text-amber-400"
                          : "text-rose-400";

                    const targetTag = formatToolTargetTag(tc.args);

                    return (
                      <div key={key} className="font-mono text-[10.5px]">
                        <button
                          type="button"
                          onClick={() => toggleTool(key)}
                          className="w-full min-w-0 rounded py-1.5 pr-1.5 text-left text-slate-400 transition-colors hover:bg-white/[0.04] hover:text-slate-200"
                        >
                          <div className="flex w-full min-w-0 items-center gap-2 whitespace-nowrap">
                            {open ? (
                              <ChevronDown className="h-3 w-3 shrink-0 text-[#8B95A5]" strokeWidth={1.5} />
                            ) : (
                              <ChevronRight className="h-3 w-3 shrink-0 text-[#8B95A5]" strokeWidth={1.5} />
                            )}
                            <span
                              title={targetTag ? `${tc.toolName} @${targetTag}` : tc.toolName}
                              className="min-w-0 flex-1 truncate text-slate-200"
                            >
                              {tc.toolName}
                            </span>
                            <span className="shrink-0 tabular-nums text-[10px] text-[#8B95A5]">
                              {formatMs(tc.latencyMs)}
                            </span>
                            <span className={`shrink-0 text-[10px] font-semibold ${statusColor}`}>
                              {statusLabel}
                            </span>
                          </div>
                          <div className="ml-5 mt-0.5 flex flex-wrap items-center gap-1.5 text-[9.5px]">
                            {targetTag && (
                              <span className="rounded bg-white/[0.05] px-1.5 py-px text-emerald-300/90">
                                @{targetTag}
                              </span>
                            )}
                            {tc.effect === "irreversible" ? (
                              <span className="rounded bg-amber-500/15 px-1.5 py-px text-[9px] uppercase text-amber-300">
                                irreversible
                              </span>
                            ) : (
                              <span className="text-[#8B95A5]">{tc.effect}</span>
                            )}
                          </div>
                        </button>
                        {open && (
                          <div className="ml-4 mt-1 space-y-1 border-l border-white/[0.08] py-1 pl-3 text-[10.5px] text-slate-400">
                            <div>
                              <span className="text-[#8B95A5]">effect:</span>{" "}
                              <span className="text-slate-200">{tc.effect}</span>
                            </div>
                            <div className="break-words">
                              <span className="text-[#8B95A5]">result:</span>{" "}
                              <span className="text-slate-200">{tc.resultSummary}</span>
                            </div>
                            {tc.status === "cancelled" && (
                              <div className="font-sans text-[10px] text-[#8B95A5]">
                                Wire JSON returns{" "}
                                <code className="font-mono text-slate-200">
                                  {`{"status":"cancelled"}`}
                                </code>{" "}
                                per MVP Profile 0.3.
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {msg.recoveryActionLabel && msg.onRecovery && (
                <button
                  type="button"
                  onClick={msg.onRecovery}
                  className="mt-2.5 inline-flex items-center gap-1.5 rounded-md bg-white/[0.07] px-2.5 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:bg-emerald-500/20 hover:text-emerald-200"
                >
                  <RotateCcw className="h-3 w-3" strokeWidth={1.5} />
                  {msg.recoveryActionLabel}
                </button>
              )}
            </div>
          );
        })}

        {/* Single-source clickable Quick Start 01/02/03 cards (no duplicate chips below) */}
        {messages.length <= 1 && !isRunning && (
          <div className="pt-2">
            <div className="spec-label mb-2">Quick Start</div>
            <div className="divide-y divide-white/[0.05]">
              {[
                {
                  step: "01",
                  title: "Inspect peer",
                  desc: "Check live manifest, CORS, and latency",
                  prompt: "Inspect Policy Sentinel",
                },
                {
                  step: "02",
                  title: "Run cross-site flow",
                  desc: "Scrub private fields and hit consent gate",
                  prompt: "Dispatch peer review",
                },
                {
                  step: "03",
                  title: "Approve & diff",
                  desc: "Compare node steps and latency deltas",
                  prompt: "Compare latest traces",
                },
              ].map((item) => (
                <button
                  key={item.step}
                  type="button"
                  onClick={() => onSendPrompt(item.prompt)}
                  className="group -mx-1.5 flex w-full items-start gap-3 rounded-md px-1.5 py-2.5 text-left transition-colors hover:bg-white/[0.03]"
                >
                  <span className="mt-0.5 font-mono text-[10.5px] font-semibold text-emerald-400">
                    {item.step}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12.5px] font-medium text-slate-200 group-hover:text-white">
                      {item.title}
                    </span>
                    <span className="block text-[11px] text-[#8B95A5]">{item.desc}</span>
                  </span>
                  <ChevronRight
                    className="mt-1 h-3.5 w-3.5 shrink-0 text-[#8B95A5] transition-transform group-hover:translate-x-0.5 group-hover:text-emerald-400"
                    strokeWidth={1.5}
                  />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Inline Consent Gate recall row whenever a gate is waiting */}
        {hasPendingConsent && (
          <div className="rounded-xl border border-amber-400/30 bg-amber-500/[0.08] px-3.5 py-3 text-[12px]">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-medium text-amber-200">
                <ShieldAlert className="h-3.5 w-3.5 text-amber-400" strokeWidth={1.8} />
                Awaiting visitor approval
              </span>
              {onReviewGate && (
                <button
                  type="button"
                  onClick={onReviewGate}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-200 transition-colors hover:bg-amber-500/30"
                >
                  Review Gate
                  <ArrowRight className="h-3 w-3" strokeWidth={2} />
                </button>
              )}
            </div>
            <p className="mt-1 text-[11px] text-amber-200/75">
              Execution is paused until you approve or deny the outbound payload contract.
            </p>
          </div>
        )}

        {isRunning && !hasPendingConsent && (
          <div className="flex items-center gap-2 border-l-2 border-emerald-500/70 pl-3.5 text-[12px] text-emerald-300">
            <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
            Running orchestrator turn…
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Recessed .obsidian-well bottom composer */}
      <div className="shrink-0 border-t border-white/[0.05] px-3.5 pb-3.5 pt-2.5">
        <div className="obsidian-well flex items-end gap-2 rounded-xl p-2">
          <textarea
            data-agent-check="input"
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Audit a peer, dispatch review, or compare traces…"
            aria-label="Message AgentMesh Lab"
            className="min-w-0 flex-1 resize-none bg-transparent px-1.5 py-1 text-[12.5px] leading-snug text-slate-100 placeholder:text-[#8B95A5] focus:outline-none"
          />
          <button
            type="button"
            data-agent-check="send"
            disabled={isRunning || !input.trim()}
            onClick={submitMessage}
            className="inline-flex h-[34px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-[12px] font-semibold text-slate-950 shadow-[0_0_16px_-4px_rgba(16,185,129,0.5)] transition-all hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-white/[0.06] disabled:text-slate-400 disabled:shadow-none"
          >
            <Send className="h-3.5 w-3.5" strokeWidth={1.8} />
            Send
          </button>
        </div>
        <div className="mt-1.5 flex items-center justify-between px-1 font-mono text-[9.5px] uppercase tracking-[0.08em] text-[#8B95A5]">
          <span className="hidden md:inline">Enter to send · Shift+Enter newline</span>
          <span className="ml-auto md:ml-0">6 live tools</span>
        </div>
      </div>
    </div>
  );
}
