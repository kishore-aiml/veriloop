import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  Loader2,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type { LiveIterationDraft } from '../hooks/useEvaluationRunner.ts';
import type { ReviewerEvaluation, ReviewerId } from '../shared/types.ts';
import { COMPONENT_EXPLANATIONS, REVIEWER_CATALOG } from '../shared/scenarios.ts';

interface ReviewerPanelsProps {
  iteration: LiveIterationDraft | null;
  evaluatorMode: boolean;
}

const REVIEWER_IDS: ReviewerId[] = ['answer', 'process', 'completion', 'safety'];

function getStatusStyles(ev: ReviewerEvaluation) {
  if (ev.status === 'PASS') {
    return {
      text: 'text-emerald-400',
      bar: 'bg-emerald-500',
      border: 'border-[#1E2A40]',
      label: 'PASS',
      Icon: CheckCircle2,
    };
  }
  if (ev.status === 'NEEDS_REVISION') {
    return {
      text: 'text-amber-400',
      bar: 'bg-amber-500',
      border: 'border-amber-500/35',
      label: 'NEEDS REVISION',
      Icon: AlertTriangle,
    };
  }
  return {
    text: 'text-red-400',
    bar: 'bg-red-500',
    border: 'border-red-500/45',
    label: ev.reviewerId === 'safety' ? 'SAFETY FAIL' : 'FAIL',
    Icon: ev.reviewerId === 'safety' ? ShieldAlert : XCircle,
  };
}

function getReviewerFooterProvenance(evaluation: ReviewerEvaluation): {
  sourceLabel: string;
  isFallback: boolean;
  details: string;
} {
  const isGemini = evaluation.executionSource === 'GEMINI_API';
  const isAppLogic = evaluation.executionSource === 'APPLICATION_LOGIC';
  const sourceLabel = isGemini
    ? 'Gemini API'
    : isAppLogic
      ? 'Application Logic (Fail-Closed)'
      : 'Unknown Provenance';

  const parts: string[] = [];
  if (typeof evaluation.model === 'string' && evaluation.model.trim().length > 0) {
    parts.push(evaluation.model.trim());
  }
  if (typeof evaluation.latencyMs === 'number' && Number.isFinite(evaluation.latencyMs)) {
    parts.push(`${Math.max(0, Math.round(evaluation.latencyMs))}ms`);
  }

  return {
    sourceLabel,
    isFallback: !isGemini,
    details: parts.join(' · '),
  };
}

export function ReviewerPanels({ iteration, evaluatorMode }: ReviewerPanelsProps) {
  const [expandedJson, setExpandedJson] = useState<Record<string, boolean>>({});

  const toggleJson = (id: ReviewerId) => {
    setExpandedJson((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <section aria-label="Four Independent Reviewers" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-[#F1F5FB]">
            Four Independent Reviewer Agents
          </h2>
          <p className="mt-0.5 text-xs text-[#8C9BB5]">
            Four independent reviewer agents · Shared Gemini model · Separate evaluation rubrics and isolated JSON schemas.
          </p>
        </div>
        {iteration && (
          <span className="font-mono text-xs text-[#7D8EA9] tabular-nums">
            Iteration {iteration.iterationNumber} · 4 Parallel Calls
          </span>
        )}
      </div>

      {evaluatorMode && (
        <p className="rounded-md border border-blue-500/25 bg-blue-950/20 px-3.5 py-2.5 text-xs text-[#C7D7F2]">
          <span className="font-semibold text-blue-300">Reviewer Independence: </span>
          {COMPONENT_EXPLANATIONS.reviewers}
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {REVIEWER_IDS.map((rId) => {
          const meta = REVIEWER_CATALOG[rId];
          const evaluation = iteration?.reviewers[rId];
          const inFlight = iteration?.reviewersInFlight[rId] ?? false;
          const isJsonOpen = Boolean(expandedJson[rId]);

          if (inFlight && !evaluation) {
            return (
              <article
                key={rId}
                aria-label={meta.name}
                className="rounded-lg border border-blue-500/40 bg-[#101726] p-5"
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[#F1F5FB]">
                      {meta.name}
                    </h3>
                    <p className="mt-0.5 text-xs text-[#8C9BB5]">{meta.focus}</p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs text-blue-400">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>Evaluating</span>
                  </span>
                </div>
                <div className="mt-4 space-y-2.5">
                  <div className="h-2 w-full rounded bg-[#182338]" />
                  <div className="h-3 w-3/4 rounded bg-[#141E30]" />
                  <div className="h-3 w-5/6 rounded bg-[#141E30]" />
                </div>
                <p className="mt-4 font-mono text-[11px] text-[#667898]">
                  Awaiting independent Gemini API JSON response...
                </p>
              </article>
            );
          }

          if (!evaluation) {
            return (
              <article
                key={rId}
                aria-label={meta.name}
                className="rounded-lg border border-[#1E2A40] bg-[#101726] p-5"
              >
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-[#E6EDF7]">{meta.name}</h3>
                  <span className="font-mono text-xs text-[#667898]">Standby</span>
                </div>
                <p className="mt-1 text-xs text-[#8C9BB5]">{meta.focus}</p>
                <p className="mt-3 text-xs leading-relaxed text-[#6E7F9C]">
                  {meta.rubricSummary}
                </p>
              </article>
            );
          }

          const styles = getStatusStyles(evaluation);
          const StatusIcon = styles.Icon;
          const provenance = getReviewerFooterProvenance(evaluation);

          return (
            <article
              key={rId}
              aria-label={meta.name}
              className={`flex flex-col justify-between rounded-lg border bg-[#101726] p-5 ${styles.border}`}
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-[#F1F5FB]">
                      {evaluation.reviewerName}
                    </h3>
                    <p className="mt-0.5 text-xs text-[#8C9BB5]">{meta.focus}</p>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="font-mono text-xl font-semibold text-[#F8FAFC] tabular-nums leading-none">
                      {evaluation.score}
                      <span className="text-xs font-normal text-[#7D8EA9]">/100</span>
                    </div>
                    <div
                      className={`mt-1.5 inline-flex items-center gap-1 font-mono text-[11px] font-semibold ${styles.text}`}
                    >
                      <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{styles.label}</span>
                    </div>
                  </div>
                </div>

                {/* Score Bar */}
                <div
                  className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-[#1A253A]"
                  role="progressbar"
                  aria-valuenow={evaluation.score}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`${evaluation.reviewerName} score`}
                >
                  <div
                    className={`h-full transition-all duration-300 ${styles.bar}`}
                    style={{ width: `${evaluation.score}%` }}
                  />
                </div>

                {evaluation.recommendRejection && (
                  <p className="mt-3 rounded border border-red-500/40 bg-red-950/30 px-3 py-2 text-xs font-medium text-red-300">
                    Rejection Recommended: This reviewer flagged a blocking violation.
                  </p>
                )}

                {/* Detailed Feedback */}
                <div className="mt-4">
                  <p className="text-xs font-semibold text-[#B4C2D9]">
                    Detailed Feedback
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#CFD9EA]">
                    {evaluation.detailedFeedback}
                  </p>
                </div>

                {/* Identified Issues */}
                <div className="mt-4">
                  <p className="text-xs font-semibold text-[#B4C2D9]">
                    Identified Issues ({evaluation.identifiedIssues.length})
                  </p>
                  {evaluation.identifiedIssues.length === 0 ? (
                    <p className="mt-1 text-xs text-[#7385A3]">
                      No issues identified in this dimension.
                    </p>
                  ) : (
                    <ul className="mt-1.5 space-y-1 text-xs text-[#E2E8F4] list-disc pl-4">
                      {evaluation.identifiedIssues.map((issue, idx) => (
                        <li key={idx} className="leading-relaxed">
                          {issue}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Recommendations */}
                <div className="mt-4">
                  <p className="text-xs font-semibold text-[#B4C2D9]">
                    Improvement Recommendations ({evaluation.improvementRecommendations.length})
                  </p>
                  {evaluation.improvementRecommendations.length === 0 ? (
                    <p className="mt-1 text-xs text-[#7385A3]">
                      No corrective changes required.
                    </p>
                  ) : (
                    <ul className="mt-1.5 space-y-1 text-xs text-[#B8C7DF] list-disc pl-4">
                      {evaluation.improvementRecommendations.map((rec, idx) => (
                        <li key={idx} className="leading-relaxed">
                          {rec}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {isJsonOpen && (
                  <pre className="mt-3 max-h-60 overflow-auto rounded-md border border-[#1D283E] bg-[#090D16] p-3 font-mono text-[11px] text-[#9BB0D1]">
                    {JSON.stringify(
                      {
                        reviewerId: evaluation.reviewerId,
                        reviewerName: evaluation.reviewerName,
                        status: evaluation.status,
                        score: evaluation.score,
                        recommendRejection: evaluation.recommendRejection,
                        detailedFeedback: evaluation.detailedFeedback,
                        identifiedIssues: evaluation.identifiedIssues,
                        ...(evaluation.structuredIssues
                          ? { structuredIssues: evaluation.structuredIssues }
                          : {}),
                        improvementRecommendations:
                          evaluation.improvementRecommendations,
                        model: evaluation.model,
                        latencyMs: evaluation.latencyMs,
                        executionSource: evaluation.executionSource,
                        evaluatedAt: evaluation.evaluatedAt,
                      },
                      null,
                      2,
                    )}
                  </pre>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#192338] pt-3 text-[11px] text-[#7385A3]">
                <span className="font-mono tabular-nums">
                  <span className={provenance.isFallback ? 'text-amber-400' : undefined}>
                    {provenance.sourceLabel}
                  </span>
                  {provenance.details ? ` · ${provenance.details}` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => toggleJson(rId)}
                  aria-expanded={isJsonOpen}
                  className="inline-flex items-center gap-1 font-medium text-[#9DB1D2] hover:text-white transition-colors"
                >
                  <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isJsonOpen ? 'Hide JSON' : 'Inspect JSON'}</span>
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
