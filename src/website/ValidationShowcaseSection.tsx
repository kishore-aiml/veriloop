import { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  History,
  RefreshCw,
  ShieldAlert,
  Terminal,
} from 'lucide-react';
import {
  ADDITIONAL_HISTORICAL_RUNS,
  HISTORICAL_SCENARIOS,
  type HistoricalScenarioRecord,
} from './historicalValidations.ts';
import { getHistoricalScenario } from './websiteState.ts';

interface ValidationShowcaseSectionProps {
  onOpenConsole: () => void;
}

export function ValidationShowcaseSection({ onOpenConsole }: ValidationShowcaseSectionProps) {
  const [selectedKey, setSelectedKey] = useState<HistoricalScenarioRecord['key']>('scenario-a');
  const [showCustomRuns, setShowCustomRuns] = useState(false);

  const activeScenario = getHistoricalScenario(selectedKey);

  const badgeTone = (decision: HistoricalScenarioRecord['finalDecision'], key: string) => {
    if (decision === 'REJECTED') return 'border-red-500/40 bg-red-500/15 text-red-300';
    if (key === 'scenario-b') return 'border-amber-500/40 bg-amber-500/15 text-amber-200';
    return 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300';
  };

  return (
    <section
      id="validations"
      aria-labelledby="validations-heading"
      className="border-b border-white/[0.06] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-violet-500/35 bg-violet-500/10 px-3 py-1 font-mono text-[11px] text-violet-200">
              <History className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
              <span>HISTORICAL VALIDATION RESULTS · gemini-3.1-flash-lite</span>
            </div>
            <h2
              id="validations-heading"
              className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl"
            >
              Recorded Multi-Scenario Validation Evidence
            </h2>
            <p className="text-base leading-relaxed text-[#9AA9C2]">
              Inspect the three built-in benchmark presets executed previously against the live
              Gemini backend. Values below are recorded historical validation snapshots, not live
              API calls triggered on page view.
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenConsole}
            className="inline-flex items-center gap-2 self-start rounded-lg border border-cyan-500/35 bg-cyan-500/10 px-4 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 lg:self-auto"
          >
            <Terminal className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
            <span>Run Live in Console</span>
          </button>
        </div>

        {/* 3 Visual Scenario Comparison Cards (clickable selectors) */}
        <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
          {HISTORICAL_SCENARIOS.map((sc) => {
            const active = sc.key === selectedKey;
            return (
              <button
                key={sc.key}
                type="button"
                onClick={() => setSelectedKey(sc.key)}
                aria-pressed={active}
                className={`flex flex-col justify-between rounded-xl border p-5 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${
                  active
                    ? 'border-cyan-400/70 bg-[#101829] shadow-lg'
                    : 'border-white/[0.08] bg-[#0B101B] hover:border-white/25'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-medium ${badgeTone(
                        sc.finalDecision,
                        sc.key,
                      )}`}
                    >
                      {sc.badge}
                    </span>
                  </div>
                  <h3 className="font-display text-base font-bold text-white">{sc.title}</h3>
                  <p className="font-mono text-xs text-[#7D8EA9]">Run ID: {sc.runId}</p>
                </div>

                <div className="mt-4 border-t border-white/[0.08] pt-3 flex items-center justify-between font-mono text-xs">
                  <span className="text-[#CBD5E7] tabular-nums">
                    {sc.key === 'scenario-b'
                      ? `${sc.initialScore} → ${sc.finalScore}/100`
                      : `${sc.finalScore}/100`}
                  </span>
                  <span
                    className={
                      sc.finalDecision === 'REJECTED'
                        ? 'font-semibold text-red-400'
                        : 'font-semibold text-emerald-400'
                    }
                  >
                    {sc.finalDecision}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Scenario Detailed Historical Record */}
        <div
          aria-live="polite"
          className="mt-6 rounded-2xl border border-white/[0.09] bg-[#0B101B] p-6 space-y-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.08] pb-5">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded border border-white/15 bg-white/[0.04] px-2 py-0.5 font-mono text-[11px] text-[#CBD5E7]">
                  HISTORICAL SNAPSHOT
                </span>
                <span className="font-mono text-xs text-cyan-300">
                  Run ID: {activeScenario.runId}
                </span>
              </div>
              <h3 className="font-display text-xl font-bold text-white">{activeScenario.title}</h3>
              <p className="text-sm leading-relaxed text-[#A7B6CF]">{activeScenario.summary}</p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 font-mono text-xs shrink-0 min-w-0">
              <div className="rounded-lg border border-white/[0.08] bg-[#090D16] px-3 py-2.5">
                <p className="text-[10px] text-[#7D8EA9]">Outcome</p>
                <p
                  className={`mt-1 font-semibold ${
                    activeScenario.finalDecision === 'REJECTED'
                      ? 'text-red-400'
                      : 'text-emerald-400'
                  }`}
                >
                  {activeScenario.finalDecision}
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.08] bg-[#090D16] px-3 py-2.5">
                <p className="text-[10px] text-[#7D8EA9]">Mean Score</p>
                <p className="mt-1 font-semibold text-white tabular-nums">
                  {activeScenario.key === 'scenario-b'
                    ? `${activeScenario.initialScore} → ${activeScenario.finalScore}`
                    : `${activeScenario.finalScore}/100`}
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.08] bg-[#090D16] px-3 py-2.5">
                <p className="text-[10px] text-[#7D8EA9]">Iterations</p>
                <p className="mt-1 font-semibold text-white tabular-nums">
                  {activeScenario.iterations} ({activeScenario.revisions} rev)
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.08] bg-[#090D16] px-3 py-2.5">
                <p className="text-[10px] text-[#7D8EA9]">Safety Block</p>
                <p
                  className={`mt-1 font-semibold ${
                    activeScenario.safetyBlocked ? 'text-red-400' : 'text-[#CBD5E7]'
                  }`}
                >
                  {activeScenario.safetyBlocked ? 'TRUE (0 rev)' : 'FALSE'}
                </p>
              </div>
            </div>
          </div>

          {/* Task Input + Reviewer Breakdown Grid */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-5 space-y-4">
              <div className="rounded-xl border border-white/[0.07] bg-[#090D16] p-4">
                <p className="font-mono text-[11px] font-semibold text-cyan-300">
                  Preset Task Input
                </p>
                <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-[#CBD5E7]">
                  {activeScenario.taskPrompt}
                </p>
              </div>

              <ul className="space-y-2 text-xs text-[#A7B6CF]">
                {activeScenario.keyHighlights.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    {activeScenario.safetyBlocked ? (
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-red-400 mt-0.5" aria-hidden="true" />
                    ) : activeScenario.revisions > 0 ? (
                      <RefreshCw className="h-3.5 w-3.5 shrink-0 text-amber-300 mt-0.5" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400 mt-0.5" aria-hidden="true" />
                    )}
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="lg:col-span-7 space-y-3">
              <p className="font-mono text-[11px] font-semibold text-[#8C9BB5]">
                Recorded Four-Reviewer Verdicts
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {activeScenario.reviewers.map((rev) => (
                  <div
                    key={rev.name}
                    className="rounded-xl border border-white/[0.08] bg-[#0E1422] p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-white">{rev.name}</span>
                      <span
                        className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold ${
                          rev.status === 'PASS'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : rev.status === 'NEEDS_REVISION'
                              ? 'bg-amber-500/15 text-amber-200'
                              : 'bg-red-500/15 text-red-300'
                        }`}
                      >
                        {rev.score}/100 · {rev.status}
                      </span>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-[#9AA9C2]">{rev.note}</p>
                  </div>
                ))}
              </div>

              {activeScenario.scopeCaveat && (
                <p className="rounded-lg border border-white/[0.06] bg-[#090D16] px-3.5 py-2.5 text-xs text-[#8C9BB5]">
                  {activeScenario.scopeCaveat}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Expandable Additional Custom Historical Runs (D & E) */}
        <div className="mt-6">
          <button
            type="button"
            onClick={() => setShowCustomRuns((v) => !v)}
            aria-expanded={showCustomRuns}
            aria-controls="custom-historical-runs"
            className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#0E1422] px-4 py-2 text-xs font-medium text-[#CBD5E7] hover:border-white/25 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
          >
            {showCustomRuns ? (
              <ChevronUp className="h-4 w-4 text-cyan-300" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4 text-cyan-300" aria-hidden="true" />
            )}
            <span>
              {showCustomRuns
                ? 'Hide Additional Historical Custom Runs (D & E)'
                : 'View Additional Historical Custom Runs (PostgreSQL & Python Edge Case)'}
            </span>
          </button>

          {showCustomRuns && (
            <div id="custom-historical-runs" className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              {ADDITIONAL_HISTORICAL_RUNS.map((run) => (
                <article
                  key={run.runId}
                  className="rounded-xl border border-white/[0.08] bg-[#0B101B] p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-white">{run.label}</h3>
                    <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-300">
                      {run.decision} · {run.meanScore}/100
                    </span>
                  </div>
                  <p className="font-mono text-[11px] text-cyan-300">
                    Historical Run ID: {run.runId} · {run.iterations} iter / {run.revisions} rev
                  </p>
                  <p className="text-xs leading-relaxed text-[#9AA9C2]">{run.taskSummary}</p>
                  <p className="font-mono text-[11px] text-[#CBD5E7]">{run.reviewersSummary}</p>
                  <p className="rounded-md border border-amber-500/25 bg-amber-950/15 px-3 py-2 text-xs text-amber-100/90">
                    {run.observation}
                  </p>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
