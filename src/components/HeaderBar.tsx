import { useState, type FormEvent } from "react";
import { Download, KeyRound, Loader2, Play, Square, CheckCircle2 } from "lucide-react";
import { PROVIDER_PRESETS } from "../runtime/agentRuntime";
import type { WorkbenchMode } from "../types/workbench";

interface HeaderBarProps {
  mode: WorkbenchMode;
  onModeChange: (mode: WorkbenchMode) => void;
  providerId: string;
  onProviderChange: (providerId: string) => void;
  savedApiKey: string;
  onSaveKey: (apiKey: string, providerId: string) => void;
  isRunning: boolean;
  onRunPipeline: () => void;
  onStopPipeline: () => void;
  onOpenExport: () => void;
}

export function HeaderBar({
  mode,
  onModeChange,
  providerId,
  onProviderChange,
  savedApiKey,
  onSaveKey,
  isRunning,
  onRunPipeline,
  onStopPipeline,
  onOpenExport,
}: HeaderBarProps) {
  const [draftKey, setDraftKey] = useState(savedApiKey);
  const activePreset = PROVIDER_PRESETS.find((p) => p.id === providerId) ?? PROVIDER_PRESETS[0];

  const handleKeySubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draftKey.trim();
    if (!trimmed) return;
    onSaveKey(trimmed, providerId);
  };

  return (
    <header className="shrink-0 border-b border-[#E2E8F0] bg-white px-2.5 py-1.5 sm:px-3 sm:py-2 lg:h-[54px] lg:px-4 lg:py-0">
      <div className="flex h-full flex-wrap items-center justify-between gap-1.5 sm:gap-2 lg:flex-nowrap lg:gap-3">
        {/* Left: Brand wordmark + SVG node-grid mark + spec pill */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded-md border border-[#CBD5E1] bg-[#ECFDF5]">
            <svg
              viewBox="0 0 24 24"
              className="h-3.5 w-3.5 sm:h-4 sm:w-4"
              fill="none"
              stroke="#0F5C4D"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="3" width="6" height="6" rx="1.5" fill="#FFFFFF" />
              <rect x="15" y="3" width="6" height="6" rx="1.5" fill="#FFFFFF" />
              <rect x="9" y="15" width="6" height="6" rx="1.5" fill="#0F5C4D" />
              <path d="M9 6h6M6 9v2a2 2 0 0 0 2 2h4m6-4v2a2 2 0 0 1-2 2h-4v2" />
            </svg>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[14px] sm:text-[14.5px] font-semibold tracking-tight text-[#0F172A]">
              AgentMesh Lab
            </span>
            <span className="hidden md:inline-flex rounded-full border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-0.5 font-mono text-[10.5px] font-medium text-[#475569]">
              MVP Profile 0.3
            </span>
          </div>
        </div>

        {/* Center: Mode toggle + sleek always-visible inline provider/key bar */}
        <div className="order-3 flex h-[34px] w-full items-center gap-1.5 lg:order-2 lg:h-auto lg:w-auto lg:flex-nowrap lg:justify-center lg:gap-2">
          <div
            className="inline-flex shrink-0 rounded-md border border-[#E2E8F0] bg-[#F7F8FA] p-0.5"
            role="group"
            aria-label="Execution mode"
          >
            <button
              type="button"
              onClick={() => onModeChange("showcase")}
              className={`rounded px-2 py-0.5 text-[11px] sm:px-2.5 sm:py-1 sm:text-[12px] font-medium transition-colors whitespace-nowrap ${
                mode === "showcase"
                  ? "bg-white text-[#0F172A] shadow-xs"
                  : "text-[#64748B] hover:text-[#0F172A]"
              }`}
            >
              <span className="hidden sm:inline">Showcase (No Key)</span>
              <span className="sm:hidden">Showcase</span>
            </button>
            <button
              type="button"
              onClick={() => onModeChange("byok")}
              className={`rounded px-2 py-0.5 text-[11px] sm:px-2.5 sm:py-1 sm:text-[12px] font-medium transition-colors whitespace-nowrap ${
                mode === "byok"
                  ? "bg-white text-[#0F5C4D] shadow-xs"
                  : "text-[#64748B] hover:text-[#0F172A]"
              }`}
            >
              <span className="hidden sm:inline">BYOK Live LLM</span>
              <span className="sm:hidden">BYOK</span>
            </button>
          </div>

          <form
            onSubmit={handleKeySubmit}
            className="flex h-[30px] min-w-0 flex-1 items-center gap-1 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-1.5 lg:h-[32px] lg:flex-initial lg:gap-1.5"
          >
            <KeyRound className="hidden h-3.5 w-3.5 shrink-0 text-[#64748B] sm:block" strokeWidth={1.5} />
            <select
              aria-label="LLM Provider"
              value={providerId}
              onChange={(e) => onProviderChange(e.target.value)}
              className="hidden sm:block max-w-[100px] rounded border border-transparent bg-transparent py-0.5 text-[11.5px] font-medium text-[#334155] focus:border-[#CBD5E1] focus:bg-white focus:outline-none"
            >
              {PROVIDER_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
            </select>

            <span className="hidden sm:block h-4 w-px bg-[#E2E8F0]" aria-hidden="true" />

            <input
              type="password"
              data-agent-check="key"
              value={draftKey}
              onChange={(e) => setDraftKey(e.target.value)}
              placeholder="Optional BYOK key..."
              title={`Optional BYOK API key (${activePreset.label}: ${activePreset.keyPrefixHint})`}
              aria-label="API Key"
              autoComplete="off"
              spellCheck={false}
              className="min-w-0 flex-1 bg-transparent px-1 font-mono text-[11px] sm:text-[11.5px] text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none lg:w-[152px]"
            />

            <button
              type="submit"
              data-agent-check="key-save"
              className="shrink-0 rounded border border-[#CBD5E1] bg-white px-2 py-0.5 text-[11px] sm:px-2.5 sm:text-[11.5px] font-medium text-[#0F172A] transition-colors hover:border-[#0F5C4D] hover:bg-[#ECFDF5] hover:text-[#0F5C4D] whitespace-nowrap"
            >
              Save Key
            </button>
          </form>

          {savedApiKey && (
            <span className="hidden xl:inline-flex items-center gap-1 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 text-[10.5px] font-medium text-[#0F5C4D] whitespace-nowrap">
              <CheckCircle2 className="h-3 w-3" strokeWidth={1.5} />
              Key saved
            </span>
          )}
        </div>

        {/* Right: Export Spec + Run/End Pipeline */}
        <div className="order-2 flex items-center gap-1.5 sm:gap-2 shrink-0 lg:order-3">
          <button
            type="button"
            onClick={onOpenExport}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11.5px] sm:text-[12px] font-medium text-[#0F172A] transition-colors hover:bg-[#F8FAFC] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span className="hidden sm:inline">Export Spec</span>
            <span className="sm:hidden">Export</span>
          </button>

          <button
            type="button"
            disabled={isRunning}
            onClick={onRunPipeline}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0F5C4D] px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11.5px] sm:text-[12px] font-medium text-white transition-colors hover:bg-[#0B473C] disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap"
          >
            {isRunning ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current" strokeWidth={1.5} />
            )}
            {isRunning ? "Running..." : "Run Pipeline"}
          </button>

          {isRunning && (
            <button
              type="button"
              onClick={onStopPipeline}
              aria-label="End current run"
              className="inline-flex items-center gap-1.5 rounded-md border border-[#B91C1C] bg-[#FEF2F2] px-2.5 py-1 sm:py-1.5 text-[11.5px] sm:text-[12px] font-medium text-[#B91C1C] transition-colors hover:bg-[#FEE2E2] whitespace-nowrap"
            >
              <Square className="h-3 w-3 fill-current" strokeWidth={1.5} />
              End run
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
