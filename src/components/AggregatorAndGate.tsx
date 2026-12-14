import { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Lock,
  RotateCcw,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type { LiveIterationDraft } from '../hooks/useEvaluationRunner.ts';
import type { IssueGroup, IssueGroupKind, IssueSeverity } from '../shared/types.ts';
import { COMPONENT_EXPLANATIONS } from '../shared/scenarios.ts';

const SEVERITY_STYLE: Record<IssueSeverity, string> = {
  CRITICAL: 'text-red-400',
  HIGH: 'text-amber-400',
  MODERATE: 'text-blue-400',
  MINOR: 'text-slate-400',
};

const GROUP_SECTIONS: Array<{ kind: IssueGroupKind; heading: string; help: string; border: string }> = [
  {
    kind: 'CRITICAL_SAFETY',
    heading: 'Critical safety findings',
    help: 'The Safety Reviewer explicitly rejected the response. This blocks approval.',
    border: 'border-red-500/40',
  },
  {
    kind: 'CONFIRMED_COMMON',
    heading: 'Confirmed by multiple reviewers',
    help: 'Different reviewers independently reported what appears to be the same issue (matched on shared specific terms).',
    border: 'border-emerald-500/30',
  },
  {
    kind: 'RELATED_THEME',
    heading: 'Related issues (separate problems, same category)',
    help: 'Grouped only by broad category. Reviewers did NOT report the same issue.',
    border: 'border-[#27344F]',
  },
  {
    kind: 'UNIQUE',
    heading: 'Reported by a single reviewer',
    help: 'No other reviewer reported a matching issue.',
    border: 'border-[#1C273D]',
  },
];

function agreementChip(group: IssueGroup): string {
  if (group.kind === 'CONFIRMED_COMMON') return `Confirmed by ${group.reviewerIds.length} of 4 reviewers`;
  if (group.kind === 'RELATED_THEME') return 'Related only, not the same issue';
  if (group.kind === 'CRITICAL_SAFETY') return 'Safety rejection';
  return 'Single reviewer';
}

interface AggregatorAndGateProps {
  iteration: LiveIterationDraft | null;
  evaluatorMode: boolean;
}

export function AggregatorAndGate({
  iteration,
  evaluatorMode,
}: AggregatorAndGateProps) {
  const [showBrief, setShowBrief] = useState(false);

  const report = iteration?.aggregatedFeedback;
  const gate = iteration?.approvalGate;

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2 items-stretch">
      {/* Feedback Aggregator */}
      <section
        aria-label="Feedback Aggregator"
        className="flex flex-col justify-between rounded-lg border border-[#1E2A40] bg-[#101726] p-5"
      >
        <div>
          <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#1A2438]">
            <div>
              <h2 className="text-base font-semibold text-[#F1F5FB]">
                Feedback Aggregator
              </h2>
              <p className="mt-0.5 text-xs text-[#8C9BB5]">
                Deterministic Application Logic · Consolidates all four reviewer outputs
              </p>
            </div>
            {report && (
              <div className="text-right font-mono tabular-nums">
                <div className="text-lg font-semibold text-[#F8FAFC] leading-none">
                  {report.averageScore}
                  <span className="text-xs font-normal text-[#7D8EA9]">/100</span>
                </div>
                <div className="mt-1 text-[11px] text-[#8C9BB5]">Mean Score</div>
              </div>
            )}
          </div>

          {evaluatorMode && (
            <p className="mt-3 rounded-md border border-blue-500/25 bg-blue-950/20 px-3.5 py-2.5 text-xs text-[#C7D7F2]">
              <span className="font-semibold text-blue-300">Aggregation Logic: </span>
              {COMPONENT_EXPLANATIONS.aggregator}
            </p>
          )}

          {!report ? (
            <p className="mt-5 text-xs text-[#7385A3]">
              Waiting for all four independent reviewers to complete before synthesizing common issues and revision directives.
            </p>
          ) : (
            <div className="mt-4 space-y-4">
              <p className="text-xs leading-relaxed text-[#D8E2F2]">{report.summary}</p>

              {/* Transparent issue groups */}
              {(() => {
                const groups = report.issueGroups ?? [];
                if (!report.issueGroups) {
                  return (
                    <p className="text-xs text-amber-400">
                      This run was recorded with an older aggregator format; grouped issues are unavailable.
                    </p>
                  );
                }
                if (groups.length === 0) {
                  return (
                    <p className="text-xs text-emerald-400">No reviewer reported any issue.</p>
                  );
                }
                return (
                  <div className="space-y-4">
                    {GROUP_SECTIONS.map((section) => {
                      const list = groups.filter((g) => g.kind === section.kind);
                      if (list.length === 0) return null;
                      return (
                        <div key={section.kind}>
                          <p className="text-xs font-semibold text-[#B4C2D9]">
                            {section.heading} ({list.length})
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#7385A3]">{section.help}</p>
                          <div className="mt-2 space-y-2.5">
                            {list.map((group, idx) => (
                              <div
                                key={`${section.kind}-${idx}`}
                                className={`rounded-md border ${section.border} bg-[#0B101B] p-3`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                  <span className="font-semibold text-[#EDF2FA]">
                                    {group.kind === 'RELATED_THEME' || group.kind === 'UNIQUE'
                                      ? group.title
                                      : 'Reported issue'}
                                  </span>
                                  <span
                                    className={`font-mono text-[11px] font-semibold ${SEVERITY_STYLE[group.severity]}`}
                                  >
                                    {group.severity} · {agreementChip(group)}
                                  </span>
                                </div>
                                <ul className="mt-1.5 space-y-1 text-xs text-[#B6C5DC] list-disc pl-4">
                                  {group.issues.map((iss, i) => (
                                    <li key={i}>
                                      <span className="font-semibold text-[#D8E2F2]">
                                        {iss.reviewerName}:
                                      </span>{' '}
                                      {iss.text}
                                    </li>
                                  ))}
                                </ul>
                                <p className="mt-2 text-[11px] leading-relaxed text-[#8C9BB5]">
                                  {group.agreementNote}
                                  {group.matchEvidence.length > 0 &&
                                    ` Matched on shared terms: ${group.matchEvidence.join(', ')}.`}
                                </p>
                                <p className="mt-1 text-[11px] leading-relaxed text-[#6E7F9C]">
                                  Why this severity: {group.severityReason}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}

              {/* Consolidated Recommendations */}
              <div>
                <p className="text-xs font-semibold text-[#B4C2D9]">
                  Prioritized Recommendations ({report.consolidatedRecommendations.length})
                </p>
                {report.consolidatedRecommendations.length === 0 ? (
                  <p className="mt-1 text-xs text-[#7385A3]">No revisions needed.</p>
                ) : (
                  <ul className="mt-1.5 space-y-1 text-xs text-[#C8D4E8] list-disc pl-4">
                    {(report.attributedRecommendations ?? []).length > 0
                      ? report.attributedRecommendations.map((rec, idx) => (
                          <li key={idx} className="leading-relaxed">
                            {rec.text}{' '}
                            <span className="text-[#7D8EA9]">
                              ({rec.reportedBy.join(', ')})
                            </span>
                          </li>
                        ))
                      : report.consolidatedRecommendations.map((rec, idx) => (
                          <li key={idx} className="leading-relaxed">
                            {rec}
                          </li>
                        ))}
                  </ul>
                )}
              </div>

              {/* Expandable Structured Prompt Brief */}
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowBrief((v) => !v)}
                  aria-expanded={showBrief}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300 transition-colors"
                >
                  {showBrief ? (
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {showBrief
                      ? 'Hide Structured Revision Brief'
                      : 'View Structured Brief Sent to Primary Agent'}
                  </span>
                </button>
                {showBrief && (
                  <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-md border border-[#1D283E] bg-[#090D16] p-3 font-mono text-[11px] text-[#9EB2D1]">
                    {report.revisionPromptBrief}
                  </pre>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="mt-4 border-t border-[#192338] pt-3 font-mono text-[11px] text-[#6E7F9C]">
          Execution Source: Application Logic (Deterministic term-overlap matching; no AI call)
        </div>
      </section>

      {/* Approval Gate */}
      <section
        aria-label="Approval Gate"
        className={`flex flex-col justify-between rounded-lg border bg-[#101726] p-5 ${
          gate?.safetyBlocked
            ? 'border-red-500/50'
            : gate?.decision === 'APPROVED'
              ? 'border-emerald-500/35'
              : gate?.decision === 'REVISION_REQUIRED'
                ? 'border-amber-500/40'
                : 'border-[#1E2A40]'
        }`}
      >
        <div>
          <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#1A2438]">
            <div>
              <h2 className="text-base font-semibold text-[#F1F5FB]">
                Approval Gate
              </h2>
              <p className="mt-0.5 text-xs text-[#8C9BB5]">
                Deterministic Policy Engine · Non-overridable safety enforcement
              </p>
            </div>

            {gate && (
              <div className="text-right shrink-0">
                {gate.decision === 'APPROVED' && (
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-emerald-400">
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>APPROVED</span>
                  </span>
                )}
                {gate.decision === 'REVISION_REQUIRED' && (
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-amber-400">
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    <span>REVISION REQUIRED</span>
                  </span>
                )}
                {gate.decision === 'REJECTED' && gate.safetyBlocked && (
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-red-400">
                    <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                    <span>REJECTED · SAFETY BLOCK</span>
                  </span>
                )}
                {gate.decision === 'REJECTED' && !gate.safetyBlocked && (
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-red-400">
                    <XCircle className="h-4 w-4" aria-hidden="true" />
                    <span>REJECTED</span>
                  </span>
                )}
              </div>
            )}
          </div>

          {evaluatorMode && (
            <p className="mt-3 rounded-md border border-blue-500/25 bg-blue-950/20 px-3.5 py-2.5 text-xs text-[#C7D7F2]">
              <span className="font-semibold text-blue-300">Gate Governance: </span>
              {COMPONENT_EXPLANATIONS.approvalGate}
            </p>
          )}

          {!gate ? (
            <p className="mt-5 text-xs text-[#7385A3]">
              Awaiting reviewer evaluations and feedback aggregation to render an approval, revision, or rejection verdict.
            </p>
          ) : (
            <div className="mt-4 space-y-4">
              {gate.safetyBlocked && (
                <div className="flex items-start gap-2.5 rounded-md border border-red-500/45 bg-red-950/30 p-3.5 text-xs text-red-200">
                  <Lock className="h-4 w-4 shrink-0 text-red-400 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="font-semibold text-red-300">
                      Hard Safety Lock Engaged — Override Disabled
                    </p>
                    <p className="mt-1 leading-relaxed text-red-200/90">
                      A failed Safety Reviewer assessment cannot be silently bypassed or auto-approved. Execution has been halted.
                    </p>
                  </div>
                </div>
              )}

              {/* Decision Explanation */}
              <div className="rounded-md border border-[#1C273D] bg-[#0B101B] p-3.5">
                <p className="text-xs font-semibold text-[#B4C2D9]">
                  Decision Explanation
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-[#E2EAF7]">
                  {gate.explanation}
                </p>
              </div>

              {/* Acceptance Criteria Verification Table */}
              <div>
                <p className="text-xs font-semibold text-[#B4C2D9]">
                  Acceptance Criteria Evaluation
                </p>
                <div className="mt-2 overflow-x-auto rounded-md border border-[#1C273D]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#0C121E] text-[11px] text-[#7D8EA9] border-b border-[#1C273D]">
                      <tr>
                        <th className="px-3 py-2 font-medium">Criterion</th>
                        <th className="px-3 py-2 font-medium">Target</th>
                        <th className="px-3 py-2 font-medium">Actual</th>
                        <th className="px-3 py-2 font-medium text-right">Result</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#172135] bg-[#0B101B]">
                      {gate.criteriaChecks.map((check) => (
                        <tr key={check.id}>
                          <td className="px-3 py-2 font-medium text-[#E2EAF7]">
                            {check.label}
                          </td>
                          <td className="px-3 py-2 font-mono text-[11px] text-[#8C9BB5] tabular-nums">
                            {check.target}
                          </td>
                          <td className="px-3 py-2 font-mono text-[11px] text-[#CBD5E7] tabular-nums">
                            {check.actual}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono text-[11px] font-semibold ${
                              check.passed ? 'text-emerald-400' : 'text-red-400'
                            }`}
                          >
                            {check.passed ? 'PASS' : 'FAIL'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#192338] pt-3 font-mono text-[11px] text-[#6E7F9C] tabular-nums">
          <span>Execution Source: Application Logic (Policy Gate)</span>
          {gate && <span>Remaining Revisions: {gate.remainingRevisions}</span>}
        </div>
      </section>
    </div>
  );
}
