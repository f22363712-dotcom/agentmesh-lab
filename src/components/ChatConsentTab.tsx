import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  AlertTriangle,
  Bot,
  ChevronDown,
  ChevronRight,
  Loader2,
  RotateCcw,
  Send,
  ShieldAlert,
  User,
  Wrench,
} from "lucide-react";
import type { ChatTranscriptItem, WorkbenchMode } from "../types/workbench";

interface ChatConsentTabProps {
  messages: ChatTranscriptItem[];
  mode: WorkbenchMode;
  isRunning: boolean;
  hasApiKey: boolean;
  providerLabel: string;
  onSendPrompt: (prompt: string) => void;
}

const SAMPLE_PROMPTS = [
  "Inspect Policy Sentinel",
  "Dispatch peer review",
  "Compare latest traces",
];

export function ChatConsentTab({
  messages,
  mode,
  isRunning,
  hasApiKey,
  providerLabel,
  onSendPrompt,
}: ChatConsentTabProps) {
  const [input, setInput] = useState("");
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({});
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, isRunning]);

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
    <div className="flex h-full min-h-0 flex-col">
      {/* Compact mode banner */}
      <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-[11px] text-[#475569]">
        <span>
          {mode === "byok" && hasApiKey
            ? `BYOK Live · ${providerLabel}`
            : mode === "byok" && !hasApiKey
              ? "BYOK mode · enter an API key above"
              : "Showcase mode · deterministic + live probe"}
        </span>
        <span className="inline-flex items-center gap-1 text-[#B45309] font-medium">
          <ShieldAlert className="h-3 w-3" strokeWidth={1.5} />
          HITL gated
        </span>
      </div>

      {/* Transcript */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3">
        {messages.map((msg) => {
          const isUser = msg.role === "user";
          return (
            <div
              key={msg.id}
              className={`rounded-lg border p-2.5 text-[12.5px] leading-relaxed ${
                isUser
                  ? "ml-6 border-[#CBD5E1] bg-[#F8FAFC]"
                  : msg.isError
                    ? "mr-2 border-[#FECACA] bg-[#FEF2F2]"
                    : "mr-2 border-[#E2E8F0] bg-white"
              }`}
            >
              <div className="mb-1 flex items-center justify-between gap-2 text-[10.5px] font-medium text-[#64748B]">
                <span className="inline-flex items-center gap-1">
                  {isUser ? (
                    <>
                      <User className="h-3 w-3" strokeWidth={1.5} />
                      You
                    </>
                  ) : msg.isError ? (
                    <>
                      <AlertTriangle className="h-3 w-3 text-[#B91C1C]" strokeWidth={1.5} />
                      <span className="text-[#B91C1C]">Error</span>
                    </>
                  ) : (
                    <>
                      <Bot className="h-3 w-3 text-[#0F5C4D]" strokeWidth={1.5} />
                      <span className="text-[#0F5C4D]">AgentMesh</span>
                    </>
                  )}
                </span>
                <span className="tabular-nums font-mono text-[10px]">
                  {msg.mode === "byok" ? "BYOK" : "Showcase"} · {msg.timestamp}
                </span>
              </div>

              {/* Render exact verbatim text so conformance markers remain visible */}
              <div className="whitespace-pre-wrap break-words text-[#0F172A]">{msg.text}</div>

              {msg.toolCalls && msg.toolCalls.length > 0 && (
                <div className="mt-2 space-y-1">
                  {msg.toolCalls.map((tc) => {
                    const key = `${msg.id}-${tc.id}`;
                    const open = Boolean(expandedTools[key]);
                    const hasAuditFail =
                      tc.status === "succeeded" &&
                      typeof tc.auditFailCount === "number" &&
                      tc.auditFailCount > 0;
                    const statusLabel = hasAuditFail
                      ? `${tc.auditFailCount} fail`
                      : tc.status === "succeeded"
                        ? "OK"
                        : tc.status === "cancelled"
                          ? "DENIED"
                          : "ERR";
                    return (
                      <div
                        key={key}
                        className="rounded border border-[#E2E8F0] bg-[#F8FAFC] text-[11px]"
                      >
                        <button
                          type="button"
                          onClick={() => toggleTool(key)}
                          className="flex w-full items-center justify-between gap-2 px-2 py-1 text-left hover:bg-[#F1F5F9]"
                        >
                          <span className="flex min-w-0 items-center gap-1.5 font-mono text-[#334155]">
                            {open ? (
                              <ChevronDown className="h-3 w-3 shrink-0" strokeWidth={1.5} />
                            ) : (
                              <ChevronRight className="h-3 w-3 shrink-0" strokeWidth={1.5} />
                            )}
                            <Wrench className="h-3 w-3 shrink-0 text-[#64748B]" strokeWidth={1.5} />
                            <span className="truncate">{tc.toolName}</span>
                          </span>
                          <span className="flex shrink-0 items-center gap-1.5 tabular-nums font-mono text-[10px]">
                            <span className="text-[#64748B]">{tc.latencyMs} ms</span>
                            <span
                              className={`rounded px-1 py-0.5 font-semibold ${
                                hasAuditFail
                                  ? "bg-[#FEF2F2] text-[#B91C1C]"
                                  : tc.status === "succeeded"
                                    ? "bg-[#ECFDF5] text-[#0F5C4D]"
                                    : tc.status === "cancelled"
                                      ? "bg-[#FFFBEB] text-[#B45309]"
                                      : "bg-[#FEF2F2] text-[#B91C1C]"
                              }`}
                            >
                              {statusLabel}
                            </span>
                          </span>
                        </button>
                        {open && (
                          <div className="border-t border-[#E2E8F0] px-2.5 py-2 font-mono text-[10.5px] text-[#475569] space-y-1">
                            <div>
                              <span className="font-semibold text-[#334155]">effect:</span> {tc.effect}
                            </div>
                            <div className="break-words">
                              <span className="font-semibold text-[#334155]">result:</span>{" "}
                              {tc.resultSummary}
                            </div>
                            {tc.status === "cancelled" && (
                              <div className="font-sans text-[10px] text-[#64748B]">
                                Note: tool wire JSON returns{" "}
                                <code className="font-mono text-[#334155]">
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
                  className="mt-2 inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-medium text-[#0F172A] hover:border-[#0F5C4D] hover:bg-[#ECFDF5] hover:text-[#0F5C4D]"
                >
                  <RotateCcw className="h-3 w-3" strokeWidth={1.5} />
                  {msg.recoveryActionLabel}
                </button>
              )}
            </div>
          );
        })}

        {messages.length <= 1 && !isRunning && (
          <div className="mr-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-2">
            <div className="text-[10.5px] font-semibold uppercase tracking-wide text-[#475569]">
              Quick Start Workflow
            </div>
            <div className="space-y-1.5 text-[11.5px] text-[#334155]">
              {[
                {
                  step: "1",
                  title: "Inspect peer",
                  desc: "Check live manifest, CORS, and latency",
                  prompt: "Inspect Policy Sentinel",
                },
                {
                  step: "2",
                  title: "Run cross-site flow",
                  desc: "Scrub private fields and hit consent gate",
                  prompt: "Dispatch peer review",
                },
                {
                  step: "3",
                  title: "Approve & diff",
                  desc: "Compare node steps and latency deltas",
                  prompt: "Compare latest traces",
                },
              ].map((item) => (
                <button
                  key={item.step}
                  type="button"
                  onClick={() => onSendPrompt(item.prompt)}
                  className="flex w-full items-center gap-2.5 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-2 text-left transition-colors hover:border-[#0F5C4D] hover:bg-[#ECFDF5]/40"
                >
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[#A7F3D0] bg-[#ECFDF5] font-mono text-[10px] font-semibold text-[#0F5C4D]">
                    {item.step}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-[#0F172A]">{item.title}</span>
                    <span className="block text-[10.5px] text-[#64748B]">{item.desc}</span>
                  </span>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#94A3B8]" strokeWidth={1.5} />
                </button>
              ))}
            </div>
          </div>
        )}

        {isRunning && (
          <div className="flex items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-[12px] text-[#475569]">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0F5C4D]" strokeWidth={1.5} />
            Running orchestrator turn...
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Quick prompt chips (shown when transcript is short) */}
      {messages.length <= 2 && (
        <div className="flex flex-wrap gap-1.5 border-t border-[#F1F5F9] bg-white px-3 pt-2">
          {SAMPLE_PROMPTS.map((sample) => (
            <button
              key={sample}
              type="button"
              disabled={isRunning}
              onClick={() => onSendPrompt(sample)}
              className="rounded-full border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-medium text-[#334155] transition-colors hover:border-[#0F5C4D] hover:bg-[#ECFDF5] hover:text-[#0F5C4D] disabled:opacity-50"
            >
              {sample}
            </button>
          ))}
        </div>
      )}

      {/* Composer */}
      <div className="border-t border-[#E2E8F0] bg-white p-3">
        <div className="flex items-end gap-2">
          <textarea
            data-agent-check="input"
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask AgentMesh to audit a peer, dispatch review, or compare traces..."
            aria-label="Message AgentMesh Lab"
            className="flex-1 resize-none rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-2 text-[12.5px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0F5C4D] focus:bg-white focus:outline-none"
          />
          <button
            type="button"
            data-agent-check="send"
            disabled={isRunning || !input.trim()}
            onClick={submitMessage}
            className="inline-flex h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-md bg-[#0F5C4D] px-3.5 text-[12px] font-medium text-white transition-colors hover:bg-[#0B473C] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600"
          >
            <Send className="h-3.5 w-3.5" strokeWidth={1.5} />
            Send
          </button>
        </div>
        <div className="mt-1.5 flex items-center justify-between text-[10.5px] text-[#64748B]">
          <span>Enter or Ctrl/⌘+Enter · Shift+Enter newline</span>
          <span className="font-mono">6 live tools</span>
        </div>
      </div>
    </div>
  );
}
