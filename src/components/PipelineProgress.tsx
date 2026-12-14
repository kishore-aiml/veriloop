import {
  AlertCircle,
  CheckCircle2,
  Circle,
  Loader2,
  RotateCcw,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type { ApprovalDecision, ExecutionStage } from '../shared/types.ts';

interface PipelineProgressProps {
  stage: ExecutionStage;
  stageMessage: string;
  isRunning: boolean;
  currentIteration: number;
  totalIterations: number;
  finalDecision?: ApprovalDecision;
  safetyBlocked?: boolean;
  completedSteps?: {
    primary: boolean;
    reviewers: boolean;
    aggregator: boolean;
    gate: boolean;
  };
}

const STEPS: Array<{
  id: string;
  label: string;
  sublabel: string;
  source: string;
}> = [
  { id: 'primary', label: 'Primary Agent', sublabel: 'Candidate response', source: 'Gemini API' },
  { id: 'reviewers', label: '4 Independent Reviewers', sublabel: 'Parallel JSON audit', source: 'Gemini API ×4' },
  { id: 'aggregator', label: 'Feedback Aggregator', sublabel: 'Cluster & consolidate', source: 'App Logic' },
  { id: 'gate', label: 'Approval Gate', sublabel: 'Policy & safety check', source: 'App Logic' },
  { id: 'outcome', label: 'Final Output', sublabel: 'Approve / Revise / Block', source: 'Controlled Loop' },
];

function getStepIndex(stage: ExecutionStage): number {
  switch (stage) {
    case 'PRIMARY_AGENT':
    case 'REVISING':
      return 0;
    case 'REVIEWERS':
      return 1;
    case 'AGGREGATING':
      return 2;
    case 'APPROVAL_GATE':
      return 3;
    case 'COMPLETED':
      return 5;
    default:
      return -1;
  }
}

export function PipelineProgress({
  stage,
  stageMessage,
  isRunning,
  currentIteration,
  totalIterations,
  finalDecision,
  safetyBlocked,
  completedSteps,
}: PipelineProgressProps) {
  const activeIdx = getStepIndex(stage);
  const isFailed = !isRunning && stage === 'FAILED';

  return (
    <section
      aria-label="Live Execution Pipeline"
      className="rounded-lg border border-[#1E2A40] bg-[#101726] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#1A2438]">
        <div>
          <h2 className="text-sm font-semibold text-[#F1F5FB]">
            Self-Improvement Execution Cycle
          </h2>
          <p className="mt-0.5 text-xs text-[#8C9BB5]">{stageMessage}</p>
        </div>

        <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-[#A4B3CC]">
          {isRunning && (
            <span className="inline-flex items-center gap-1.5 text-blue-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              <span>Live Execution</span>
            </span>
          )}
          {isFailed && (
            <span className="inline-flex items-center gap-1.5 text-red-400">
              <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Execution Failed</span>
            </span>
          )}
          {!isRunning && !isFailed && finalDecision === 'APPROVED' && (
            <span className="inline-flex items-center gap-1.5 text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Approved</span>
            </span>
          )}
          {!isRunning && !isFailed && finalDecision === 'REJECTED' && safetyBlocked && (
            <span className="inline-flex items-center gap-1.5 text-red-400">
              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Safety Blocked</span>
            </span>
          )}
          {!isRunning && !isFailed && finalDecision === 'REJECTED' && !safetyBlocked && (
            <span className="inline-flex items-center gap-1.5 text-amber-400">
              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Policy Rejected</span>
            </span>
          )}
          {(isRunning || isFailed || Boolean(finalDecision)) && (
            <span aria-hidden="true" className="text-[#364766]">
              ·
            </span>
          )}
          <span>
            Iteration {Math.max(1, currentIteration)} of {Math.max(1, totalIterations)}
          </span>
          {stage === 'REVISING' && (
            <>
              <span aria-hidden="true" className="text-[#364766]">
                ·
              </span>
              <span className="inline-flex items-center gap-1 text-amber-400">
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Revision Cycle</span>
              </span>
            </>
          )}
        </div>
      </div>

      <ol className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {STEPS.map((step, idx) => {
          const stepDoneInFailure =
            isFailed &&
            ((idx === 0 && Boolean(completedSteps?.primary)) ||
              (idx === 1 && Boolean(completedSteps?.reviewers)) ||
              (idx === 2 && Boolean(completedSteps?.aggregator)) ||
              (idx === 3 && Boolean(completedSteps?.gate)));

          const isFailedStep =
            isFailed &&
            ((idx === 0 && !completedSteps?.primary) ||
              (idx === 1 && Boolean(completedSteps?.primary) && !completedSteps?.reviewers) ||
              idx === 4);

          const isComplete =
            stage === 'COMPLETED' ||
            stepDoneInFailure ||
            (activeIdx > idx && activeIdx !== -1);
          const isCurrent = isRunning && activeIdx === idx;
          const isSafetyBlockedEnd =
            stage === 'COMPLETED' && idx === 4 && finalDecision === 'REJECTED' && Boolean(safetyBlocked);
          const isPolicyRejectedEnd =
            stage === 'COMPLETED' && idx === 4 && finalDecision === 'REJECTED' && !safetyBlocked;

          return (
            <li
              key={step.id}
              className={`rounded-md border px-3.5 py-3 transition-colors ${
                isCurrent
                  ? 'border-blue-500/60 bg-blue-500/10'
                  : isFailedStep || isSafetyBlockedEnd
                    ? 'border-red-500/40 bg-red-500/5'
                    : isPolicyRejectedEnd
                      ? 'border-amber-500/40 bg-amber-500/5'
                      : isComplete
                        ? 'border-emerald-500/30 bg-[#131D2E]'
                        : 'border-[#1B253A] bg-[#0D1320]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#E6EDF7] truncate">
                  {step.label}
                </span>
                {isCurrent ? (
                  <Loader2
                    className="h-3.5 w-3.5 shrink-0 animate-spin text-blue-400"
                    aria-hidden="true"
                  />
                ) : isFailedStep ? (
                  <AlertCircle
                    className="h-3.5 w-3.5 shrink-0 text-red-400"
                    aria-hidden="true"
                  />
                ) : isSafetyBlockedEnd ? (
                  <ShieldAlert
                    className="h-3.5 w-3.5 shrink-0 text-red-400"
                    aria-hidden="true"
                  />
                ) : isPolicyRejectedEnd ? (
                  <XCircle
                    className="h-3.5 w-3.5 shrink-0 text-amber-400"
                    aria-hidden="true"
                  />
                ) : isComplete ? (
                  <CheckCircle2
                    className="h-3.5 w-3.5 shrink-0 text-emerald-400"
                    aria-hidden="true"
                  />
                ) : (
                  <Circle
                    className="h-3.5 w-3.5 shrink-0 text-[#334463]"
                    aria-hidden="true"
                  />
                )}
              </div>
              <p className="mt-1 text-xs text-[#8C9BB5] truncate">{step.sublabel}</p>
              <p className="mt-2 font-mono text-[11px] text-[#667898]">{step.source}</p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
