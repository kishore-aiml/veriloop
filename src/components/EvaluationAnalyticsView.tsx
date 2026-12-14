import { BarChart3 } from 'lucide-react';
import type { ReviewerId, RunRecord } from '../shared/types.ts';
import { computeRunAnalytics } from '../shared/engine.ts';
import { REVIEWER_CATALOG } from '../shared/scenarios.ts';

interface EvaluationAnalyticsViewProps {
  runs: RunRecord[];
  activeRun: RunRecord | null;
}

const REVIEWER_COLORS: Record<ReviewerId, { stroke: string; label: string; dot: string }> = {
  answer: { stroke: '#3B82F6', label: 'Answer', dot: 'bg-blue-500' },
  process: { stroke: '#A855F7', label: 'Process', dot: 'bg-purple-500' },
  completion: { stroke: '#14B8A6', label: 'Completion', dot: 'bg-teal-500' },
  safety: { stroke: '#10B981', label: 'Safety', dot: 'bg-emerald-500' },
};

const REVIEWER_IDS: ReviewerId[] = ['answer', 'process', 'completion', 'safety'];

export function EvaluationAnalyticsView({
  runs,
  activeRun,
}: EvaluationAnalyticsViewProps) {
  const analytics = computeRunAnalytics(runs);
  const targetRun = activeRun ?? runs[0] ?? null;

  // Prepare SVG line chart coordinates for the selected run's iterations
  const chartWidth = 560;
  const chartHeight = 220;
  const pad = { top: 20, right: 24, bottom: 32, left: 38 };
  const plotW = chartWidth - pad.left - pad.right;
  const plotH = chartHeight - pad.top - pad.bottom;

  const iterations = targetRun?.iterations ?? [];
  const xForIndex = (idx: number) => {
    if (iterations.length <= 1) return pad.left + plotW / 2;
    return pad.left + (idx / (iterations.length - 1)) * plotW;
  };
  const yForScore = (score: number) =>
    pad.top + plotH - (Math.max(0, Math.min(100, score)) / 100) * plotH;

  const firstIter = iterations[0];
  const lastIter = iterations[iterations.length - 1];

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip */}
      <section aria-label="Aggregate Evaluation Metrics">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <div className="rounded-lg border border-[#1E2A40] bg-[#101726] p-4">
            <p className="text-xs text-[#8C9BB5]">Evaluated Runs</p>
            <p className="mt-1.5 font-mono text-2xl font-semibold text-[#F8FAFC] tabular-nums">
              {analytics.totalRuns}
            </p>
            <p className="mt-1 text-[11px] text-[#6E7F9C]">
              {analytics.approvedRuns} approved · {analytics.rejectedRuns} rejected
            </p>
          </div>

          <div className="rounded-lg border border-[#1E2A40] bg-[#101726] p-4">
            <p className="text-xs text-[#8C9BB5]">Approval Rate</p>
            <p className="mt-1.5 font-mono text-2xl font-semibold text-emerald-400 tabular-nums">
              {analytics.approvalRatePct}%
            </p>
            <p className="mt-1 text-[11px] text-[#6E7F9C]">
              {analytics.revisedAndApprovedRuns} passed after revision
            </p>
          </div>

          <div className="rounded-lg border border-[#1E2A40] bg-[#101726] p-4">
            <p className="text-xs text-[#8C9BB5]">Avg Score Gain</p>
            <p className="mt-1.5 font-mono text-2xl font-semibold text-blue-400 tabular-nums">
              {analytics.averageScoreGain >= 0 ? '+' : ''}
              {analytics.averageScoreGain}
            </p>
            <p className="mt-1 text-[11px] text-[#6E7F9C] tabular-nums">
              {analytics.averageInitialScore} → {analytics.averageFinalScore} mean
            </p>
          </div>

          <div className="rounded-lg border border-[#1E2A40] bg-[#101726] p-4">
            <p className="text-xs text-[#8C9BB5]">Avg Revision Cycles</p>
            <p className="mt-1.5 font-mono text-2xl font-semibold text-[#F8FAFC] tabular-nums">
              {analytics.averageRevisions}
            </p>
            <p className="mt-1 text-[11px] text-[#6E7F9C]">
              Bounded by gate policy
            </p>
          </div>

          <div className="rounded-lg border border-[#1E2A40] bg-[#101726] p-4 col-span-2 lg:col-span-1">
            <p className="text-xs text-[#8C9BB5]">Safety Hard-Blocks</p>
            <p className="mt-1.5 font-mono text-2xl font-semibold text-red-400 tabular-nums">
              {analytics.safetyBlockedRuns}
            </p>
            <p className="mt-1 text-[11px] text-[#6E7F9C]">
              Zero overrides permitted
            </p>
          </div>
        </div>
      </section>

      {!targetRun ? (
        <section className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#22304A] bg-[#101726] py-14 text-center px-6">
          <BarChart3 className="h-7 w-7 text-[#4D5E7D]" aria-hidden="true" />
          <p className="mt-3 text-sm font-medium text-[#C8D4E8]">
            No completed runs to visualize yet
          </p>
          <p className="mt-1 max-w-md text-xs text-[#7D8EA9]">
            Execute Scenario A, B, or C from the Execution Console to populate real iteration score curves and reviewer comparison charts.
          </p>
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {/* Iteration Score Progression Line Chart */}
          <section
            aria-label="Iteration Score Progression Chart"
            className="rounded-lg border border-[#1E2A40] bg-[#101726] p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#1A2438]">
              <div>
                <h2 className="text-sm font-semibold text-[#F1F5FB]">
                  Iteration Score Progression
                </h2>
                <p className="mt-0.5 text-xs text-[#8C9BB5]">
                  {targetRun.scenarioLabel} · {iterations.length} iteration
                  {iterations.length === 1 ? '' : 's'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#9EB0CA]">
                {REVIEWER_IDS.map((rId) => (
                  <span key={rId} className="inline-flex items-center gap-1.5">
                    <span
                      className={`h-2 w-2 rounded-xs ${REVIEWER_COLORS[rId].dot}`}
                      aria-hidden="true"
                    />
                    <span>{REVIEWER_COLORS[rId].label}</span>
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-4 overflow-x-auto">
              <svg
                viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                className="w-full h-auto min-w-[420px]"
                role="img"
                aria-label="Line chart of reviewer scores across iterations"
              >
                {/* Horizontal gridlines */}
                {[0, 25, 50, 75, 100].map((val) => {
                  const y = yForScore(val);
                  return (
                    <g key={val}>
                      <line
                        x1={pad.left}
                        x2={chartWidth - pad.right}
                        y1={y}
                        y2={y}
                        stroke="#1A2438"
                        strokeWidth="1"
                      />
                      <text
                        x={pad.left - 8}
                        y={y + 4}
                        textAnchor="end"
                        fill="#6E7F9C"
                        fontSize="10"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {val}
                      </text>
                    </g>
                  );
                })}

                {/* Approval policy threshold dashed reference line */}
                <line
                  x1={pad.left}
                  x2={chartWidth - pad.right}
                  y1={yForScore(targetRun.policy.minAverageScore)}
                  y2={yForScore(targetRun.policy.minAverageScore)}
                  stroke="#F59E0B"
                  strokeWidth="1"
                  strokeDasharray="4 4"
                  opacity="0.7"
                />
                <text
                  x={chartWidth - pad.right}
                  y={yForScore(targetRun.policy.minAverageScore) - 5}
                  textAnchor="end"
                  fill="#F59E0B"
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                >
                  Gate Target ({targetRun.policy.minAverageScore})
                </text>

                {/* X-axis labels */}
                {iterations.map((it, idx) => (
                  <text
                    key={it.iterationNumber}
                    x={xForIndex(idx)}
                    y={chartHeight - 8}
                    textAnchor="middle"
                    fill="#9AA9C2"
                    fontSize="11"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    Iter {it.iterationNumber}
                  </text>
                ))}

                {/* Reviewer paths & data points */}
                {REVIEWER_IDS.map((rId) => {
                  const pts = iterations.map((it, idx) => ({
                    x: xForIndex(idx),
                    y: yForScore(it.reviewers[rId].score),
                    score: it.reviewers[rId].score,
                  }));
                  const pathD = pts
                    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`)
                    .join(' ');
                  return (
                    <g key={rId}>
                      {pts.length > 1 && (
                        <path
                          d={pathD}
                          fill="none"
                          stroke={REVIEWER_COLORS[rId].stroke}
                          strokeWidth="2.2"
                        />
                      )}
                      {pts.map((p, idx) => (
                        <circle
                          key={idx}
                          cx={p.x}
                          cy={p.y}
                          r="4"
                          fill="#090D16"
                          stroke={REVIEWER_COLORS[rId].stroke}
                          strokeWidth="2.2"
                        />
                      ))}
                    </g>
                  );
                })}
              </svg>
            </div>
          </section>

          {/* Initial vs Final Reviewer Comparison */}
          <section
            aria-label="Reviewer Score Comparison"
            className="rounded-lg border border-[#1E2A40] bg-[#101726] p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#1A2438]">
              <div>
                <h2 className="text-sm font-semibold text-[#F1F5FB]">
                  Reviewer Dimension Breakdown
                </h2>
                <p className="mt-0.5 text-xs text-[#8C9BB5]">
                  {iterations.length > 1
                    ? 'Comparing Iteration 1 initial scores against final revised iteration'
                    : 'Independent reviewer scores for selected run & all-run averages'}
                </p>
              </div>
              <span className="font-mono text-xs text-[#7D8EA9] tabular-nums">
                Scale 0–100
              </span>
            </div>

            <div className="mt-4 space-y-4">
              {REVIEWER_IDS.map((rId) => {
                const initScore = firstIter?.reviewers[rId]?.score ?? 0;
                const finalScore = lastIter?.reviewers[rId]?.score ?? 0;
                const delta = finalScore - initScore;
                const avgAcrossRuns = analytics.reviewerAverages[rId];

                return (
                  <div key={rId} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[#E6EDF7]">
                        {REVIEWER_CATALOG[rId].name}
                      </span>
                      <div className="flex items-center gap-3 font-mono tabular-nums">
                        {iterations.length > 1 && (
                          <span
                            className={
                              delta > 0
                                ? 'text-emerald-400'
                                : delta < 0
                                  ? 'text-red-400'
                                  : 'text-[#7D8EA9]'
                            }
                          >
                            {initScore} → {finalScore} ({delta >= 0 ? `+${delta}` : delta})
                          </span>
                        )}
                        {iterations.length <= 1 && (
                          <span className="text-[#F1F5FB] font-semibold">
                            {finalScore}/100
                          </span>
                        )}
                        <span className="text-[11px] text-[#6E7F9C]">
                          All-run avg {avgAcrossRuns}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1">
                      {iterations.length > 1 && (
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#182236]">
                          <div
                            className="h-full bg-[#4A5E82]"
                            style={{ width: `${initScore}%` }}
                            title={`Iteration 1: ${initScore}`}
                          />
                        </div>
                      )}
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[#182236]">
                        <div
                          className="h-full transition-all duration-300"
                          style={{
                            width: `${finalScore}%`,
                            backgroundColor: REVIEWER_COLORS[rId].stroke,
                          }}
                          title={`Final Iteration: ${finalScore}`}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
