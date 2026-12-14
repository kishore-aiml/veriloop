import { useState } from 'react';
import { Columns2, FileText, Loader2 } from 'lucide-react';
import type { LiveIterationDraft } from '../hooks/useEvaluationRunner.ts';
import { COMPONENT_EXPLANATIONS } from '../shared/scenarios.ts';

interface PrimaryAgentPanelProps {
  iterations: LiveIterationDraft[];
  selectedIterationIdx: number;
  onSelectIteration: (idx: number) => void;
  isGenerating: boolean;
  evaluatorMode: boolean;
}

export function PrimaryAgentPanel({
  iterations,
  selectedIterationIdx,
  onSelectIteration,
  isGenerating,
  evaluatorMode,
}: PrimaryAgentPanelProps) {
  const [compareMode, setCompareMode] = useState(false);

  const current = iterations[selectedIterationIdx] ?? null;
  const initial = iterations[0] ?? null;
  const latest = iterations[iterations.length - 1] ?? null;
  const canCompare =
    iterations.length > 1 && Boolean(initial?.primaryAgent) && Boolean(latest?.primaryAgent);
  const initialMeanScore = initial?.aggregatedFeedback?.averageScore;
  const latestMeanScore = latest?.aggregatedFeedback?.averageScore;
  const hasScoreComparison =
    iterations.length >= 2 &&
    typeof initialMeanScore === 'number' &&
    Number.isFinite(initialMeanScore) &&
    typeof latestMeanScore === 'number' &&
    Number.isFinite(latestMeanScore);
  const scoreDelta = hasScoreComparison
    ? Math.round((latestMeanScore - initialMeanScore) * 10) / 10
    : 0;
  const formattedScoreDelta = scoreDelta > 0 ? `+${scoreDelta}` : String(scoreDelta);

  return (
    <section
      aria-label="Primary AI Agent"
      className="rounded-lg border border-[#1E2A40] bg-[#101726] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#1A2438]">
        <div>
          <h2 className="text-base font-semibold text-[#F1F5FB]">
            Primary AI Agent Output
          </h2>
          <p className="mt-0.5 text-xs text-[#8C9BB5]">
            {current?.primaryAgent
              ? `${current.primaryAgent.isRevision ? 'Revised response' : 'Initial response'} · Gemini API (${current.primaryAgent.model}) · ${current.primaryAgent.latencyMs}ms`
              : 'Waiting for task execution'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {iterations.length > 1 && (
            <div
              role="tablist"
              aria-label="Select iteration response"
              className="flex items-center gap-1 rounded-md bg-[#0A0F1A] p-1 border border-[#1D283E]"
            >
              {iterations.map((it, idx) => (
                <button
                  key={it.iterationNumber}
                  type="button"
                  role="tab"
                  aria-selected={!compareMode && selectedIterationIdx === idx}
                  onClick={() => {
                    setCompareMode(false);
                    onSelectIteration(idx);
                  }}
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    !compareMode && selectedIterationIdx === idx
                      ? 'bg-[#1D2B44] text-white'
                      : 'text-[#8C9BB5] hover:text-[#E6EDF7]'
                  }`}
                >
                  {idx === 0 ? 'Iter 1 (Initial)' : `Iter ${it.iterationNumber} (Revised)`}
                </button>
              ))}
            </div>
          )}

          {canCompare && (
            <button
              type="button"
              onClick={() => setCompareMode((v) => !v)}
              aria-pressed={compareMode}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                compareMode
                  ? 'border-blue-500/70 bg-blue-500/15 text-blue-300'
                  : 'border-[#25344F] bg-[#141D30] text-[#CBD5E7] hover:bg-[#1B2740]'
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Compare Initial vs Revised</span>
            </button>
          )}
        </div>
      </div>

      {hasScoreComparison && latest && (
        <div
          aria-label="Revision score improvement summary"
          className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#1E2E4A] bg-[#0B101B] px-3.5 py-2.5 text-xs font-mono tabular-nums"
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[#CBD5E7]">
            <span>Iteration 1: {initialMeanScore}/100</span>
            <span>
              Iteration {latest.iterationNumber}: {latestMeanScore}/100
            </span>
          </div>
          <span
            className={`font-semibold ${
              scoreDelta > 0
                ? 'text-emerald-400'
                : scoreDelta < 0
                  ? 'text-red-400'
                  : 'text-[#9AA9C2]'
            }`}
          >
            {scoreDelta < 0 ? 'Score Change' : 'Improvement'}: {formattedScoreDelta}{' '}
            {Math.abs(scoreDelta) === 1 ? 'point' : 'points'}
          </span>
        </div>
      )}

      {evaluatorMode && (
        <p className="mt-3 rounded-md border border-blue-500/25 bg-blue-950/20 px-3.5 py-2.5 text-xs text-[#C7D7F2]">
          <span className="font-semibold text-blue-300">Primary Agent Role: </span>
          {COMPONENT_EXPLANATIONS.primaryAgent}
        </p>
      )}

      {!current?.primaryAgent && isGenerating ? (
        <div className="mt-5 flex items-center gap-3 rounded-md border border-[#1C273D] bg-[#0B101B] p-6 text-sm text-[#9FB0CA]">
          <Loader2 className="h-4 w-4 animate-spin text-blue-400" aria-hidden="true" />
          <span>
            Primary AI Agent is generating {iterations.length > 1 ? `Iteration ${iterations.length} revised response` : 'initial candidate response'} via Gemini API...
          </span>
        </div>
      ) : !current?.primaryAgent ? (
        <div className="mt-5 flex flex-col items-center justify-center rounded-md border border-dashed border-[#22304A] bg-[#0B101B] py-10 text-center">
          <FileText className="h-6 w-6 text-[#4D5E7D]" aria-hidden="true" />
          <p className="mt-2.5 text-sm font-medium text-[#C8D4E8]">
            No response generated yet
          </p>
          <p className="mt-1 max-w-md text-xs text-[#7D8EA9]">
            Select Scenario A, B, or C above—or enter your own prompt—and click Run Evaluation to observe the Primary Agent and four independent reviewers.
          </p>
        </div>
      ) : compareMode && canCompare ? (
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-md border border-[#22304A] bg-[#0B101B] p-4">
            <div className="flex items-center justify-between border-b border-[#192338] pb-2.5 text-xs">
              <span className="font-semibold text-amber-300">
                Iteration 1 — Initial Response
              </span>
              <span className="font-mono text-[#7D8EA9] tabular-nums">
                Mean {initial?.aggregatedFeedback?.averageScore ?? '—'}/100
              </span>
            </div>
            <div className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-[#D8E2F2] max-h-[380px] overflow-y-auto pr-1">
              {initial?.primaryAgent?.response}
            </div>
          </div>

          <div className="rounded-md border border-emerald-500/35 bg-[#0B101B] p-4">
            <div className="flex items-center justify-between border-b border-[#192338] pb-2.5 text-xs">
              <span className="font-semibold text-emerald-400">
                Iteration {latest?.iterationNumber} — Final Revised Response
              </span>
              <span className="font-mono text-emerald-300 tabular-nums">
                Mean {latest?.aggregatedFeedback?.averageScore ?? '—'}/100
              </span>
            </div>
            <div className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-[#EDF2FA] max-h-[380px] overflow-y-auto pr-1">
              {latest?.primaryAgent?.response}
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          {current.primaryAgent.draftModeNote && (
            <p className="rounded-md border border-amber-500/30 bg-amber-950/20 px-3.5 py-2 text-xs text-amber-200">
              <span className="font-semibold">Transparency Note: </span>
              {current.primaryAgent.draftModeNote}
            </p>
          )}

          <div className="rounded-md border border-[#1C273D] bg-[#0B101B] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#172135] text-xs text-[#8C9BB5]">
              <span className="font-semibold text-[#E6EDF7]">
                {current.primaryAgent.isRevision
                  ? `Revised Candidate Response (Iteration ${current.iterationNumber})`
                  : 'Initial Candidate Response (Iteration 1)'}
              </span>
              <span className="font-mono tabular-nums">
                {current.primaryAgent.response.length} chars · {current.primaryAgent.latencyMs}ms · Gemini API
              </span>
            </div>
            <div className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-[#E2EAF7] max-h-[360px] overflow-y-auto pr-1">
              {current.primaryAgent.response}
            </div>
          </div>

          <div className="rounded-md border border-[#1A253A] bg-[#0D1320] px-4 py-3">
            <p className="text-xs font-semibold text-[#A9B8D0]">
              Agent Execution Approach Summary
            </p>
            <p className="mt-1 text-xs leading-relaxed text-[#8C9BB5]">
              {current.primaryAgent.approachSummary}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
