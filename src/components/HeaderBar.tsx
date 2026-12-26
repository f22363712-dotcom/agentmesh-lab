import { useState, type FormEvent } from "react";
import { Check, Download, KeyRound, Loader2, Play, Square } from "lucide-react";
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
    <header className="shrink-0 border-b border-white/[0.07] bg-[#090C12]/80 px-3 py-2 backdrop-blur-xl lg:h-[56px] lg:px-4 lg:py-0">
      <div className="flex h-full flex-wrap items-center justify-between gap-2 lg:flex-nowrap lg:gap-4">
        {/* Left: Sleek emerald-dot mark + AgentMesh Lab serif italic + subtle unboxed micro-tag */}
        <div className="flex shrink-0 items-center gap-2.5">
          <svg
            viewBox="0 0 24 24"
            className="h-5 w-5 shrink-0"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M6.5 6.5h11M6.5 6.5 12 17.5l5.5-11"
              stroke="rgba(148,163,184,0.45)"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="6.5" cy="6.5" r="2.2" fill="#10B981" />
            <circle cx="17.5" cy="6.5" r="2" fill="#0B0E14" stroke="#64748B" strokeWidth="1.4" />
            <circle cx="12" cy="17.5" r="2.4" fill="#10B981" />
            <circle cx="12" cy="17.5" r="4.8" fill="#10B981" fillOpacity="0.18" />
          </svg>
          <div className="flex items-baseline gap-1.5">
            <span className="text-[14.5px] font-semibold tracking-tight text-slate-100">
              AgentMesh
            </span>
            <span className="font-instrument text-[19px] leading-none text-emerald-400">
              Lab
            </span>
            <span className="ml-1 hidden font-mono text-[9.5px] uppercase tracking-[0.14em] text-[#8B95A5] md:inline">
              MVP 0.3
            </span>
          </div>
        </div>

        {/* Center: ONE single recessed .obsidian-well capsule combining mode + provider + key + Save Key */}
        <div className="order-3 w-full lg:order-2 lg:flex lg:w-auto lg:flex-1 lg:justify-center">
          <form
            onSubmit={handleKeySubmit}
            className="obsidian-well flex h-[34px] w-full items-center gap-1 rounded-full px-1 lg:w-auto lg:max-w-[540px]"
          >
            <div
              className="inline-flex shrink-0 items-center rounded-full p-0.5"
              role="group"
              aria-label="Execution mode"
            >
              <button
                type="button"
                onClick={() => onModeChange("showcase")}
                className={`rounded-full px-1.5 py-1 text-[10px] sm:px-2.5 sm:text-[11px] font-medium whitespace-nowrap transition-colors ${
                  mode === "showcase"
                    ? "bg-white/[0.11] text-slate-100"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <span className="sm:hidden">Demo</span>
                <span className="hidden sm:inline">Showcase</span>
              </button>
              <button
                type="button"
                onClick={() => onModeChange("byok")}
                className={`rounded-full px-1.5 py-1 text-[10px] sm:px-2.5 sm:text-[11px] font-medium whitespace-nowrap transition-colors ${
                  mode === "byok"
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                BYOK
              </button>
            </div>

            <span className="h-4 w-px shrink-0 bg-white/[0.08]" aria-hidden="true" />

            <KeyRound
              className="ml-1 hidden h-3 w-3 shrink-0 text-slate-400 sm:block"
              strokeWidth={1.5}
            />

            <select
              aria-label="LLM Provider"
              value={providerId}
              onChange={(e) => onProviderChange(e.target.value)}
              className="max-w-[66px] shrink-0 bg-transparent py-0.5 pl-0.5 pr-0.5 text-[10px] font-medium text-slate-300 focus:text-slate-100 focus:outline-none sm:max-w-none sm:pr-1 sm:text-[11px]"
            >
              {PROVIDER_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
            </select>

            <span className="h-4 w-px shrink-0 bg-white/[0.08]" aria-hidden="true" />

            <input
              type="password"
              data-agent-check="key"
              value={draftKey}
              onChange={(e) => setDraftKey(e.target.value)}
              placeholder="API key…"
              title={`Optional BYOK API key (${activePreset.label}: ${activePreset.keyPrefixHint})`}
              aria-label="API Key"
              autoComplete="off"
              spellCheck={false}
              className="min-w-[110px] flex-1 bg-transparent px-1.5 font-mono text-[11px] text-slate-100 placeholder:text-[#8B95A5] focus:outline-none sm:px-2 lg:w-[144px]"
            />

            {savedApiKey && (
              <span
                title="API key saved locally in this browser"
                className="hidden shrink-0 items-center text-emerald-400 xl:inline-flex"
              >
                <Check className="h-3 w-3" strokeWidth={2} />
              </span>
            )}

            <button
              type="submit"
              data-agent-check="key-save"
              className="shrink-0 rounded-full bg-white/[0.09] px-2 py-1 text-[10.5px] sm:px-2.5 sm:text-[11px] font-medium text-slate-100 whitespace-nowrap transition-colors hover:bg-emerald-500/25 hover:text-emerald-200"
            >
              Save<span className="hidden sm:inline"> Key</span>
            </button>
          </form>
        </div>

        {/* Right: Borderless ghost Export + single signature emerald primary CTA Run Pipeline */}
        <div className="order-2 flex shrink-0 items-center gap-1.5 sm:gap-2 lg:order-3">
          <button
            type="button"
            onClick={onOpenExport}
            aria-label="Export Spec"
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12px] font-medium text-slate-300 whitespace-nowrap transition-colors hover:bg-white/[0.06] hover:text-slate-100"
          >
            <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span className="hidden sm:inline">Export Spec</span>
            <span className="sm:hidden">Export</span>
          </button>

          <button
            type="button"
            disabled={isRunning}
            onClick={onRunPipeline}
            className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500 px-3.5 py-1.5 text-[12px] font-semibold text-slate-950 whitespace-nowrap shadow-[0_0_20px_-4px_rgba(16,185,129,0.55)] transition-all hover:bg-emerald-400 hover:shadow-[0_0_24px_-3px_rgba(16,185,129,0.7)] disabled:cursor-not-allowed disabled:opacity-65"
          >
            {isRunning ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2} />
            ) : (
              <Play className="h-3 w-3 fill-current" strokeWidth={1.5} />
            )}
            {isRunning ? "Running..." : "Run Pipeline"}
          </button>

          {isRunning && (
            <button
              type="button"
              onClick={onStopPipeline}
              aria-label="End current run"
              className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/10 px-3 py-1.5 text-[12px] font-medium text-rose-300 whitespace-nowrap transition-colors hover:bg-rose-500/20 hover:text-rose-200"
            >
              <Square className="h-2.5 w-2.5 fill-current" strokeWidth={1.5} />
              End run
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
