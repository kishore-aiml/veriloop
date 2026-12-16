import { useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock,
  Cpu,
  History,
  Menu,
  X,
} from 'lucide-react';
import { useEvaluationRunner } from '../hooks/useEvaluationRunner.ts';
import { isWalkthroughRevisionStepDone } from '../hooks/evaluationController.ts';
import { computeRunAnalytics } from '../shared/engine.ts';
import { PipelineProgress } from '../components/PipelineProgress.tsx';
import { TaskConsole } from '../components/TaskConsole.tsx';
import { PrimaryAgentPanel } from '../components/PrimaryAgentPanel.tsx';
import { ReviewerPanels } from '../components/ReviewerPanels.tsx';
import { AggregatorAndGate } from '../components/AggregatorAndGate.tsx';
import { ExecutionTimelineView } from '../components/ExecutionTimelineView.tsx';
import { EvaluationAnalyticsView } from '../components/EvaluationAnalyticsView.tsx';
import { IterationHistoryView } from '../components/IterationHistoryView.tsx';
import { SystemArchitectureView } from '../components/SystemArchitectureView.tsx';

type ActiveSection =
  | 'console'
  | 'timeline'
  | 'analytics'
  | 'history'
  | 'architecture';

const NAV_ITEMS: Array<{
  id: ActiveSection;
  label: string;
  breadcrumb: string;
  Icon: typeof Cpu;
}> = [
  {
    id: 'console',
    label: 'Execution Console',
    breadcrumb: 'Execution Console',
    Icon: Cpu,
  },
  {
    id: 'timeline',
    label: 'Execution Timeline',
    breadcrumb: 'Execution Timeline',
    Icon: Clock,
  },
  {
    id: 'analytics',
    label: 'Evaluation Analytics',
    breadcrumb: 'Evaluation Analytics',
    Icon: BarChart3,
  },
  {
    id: 'history',
    label: 'Iteration History',
    breadcrumb: 'Iteration History',
    Icon: History,
  },
  {
    id: 'architecture',
    label: 'System & Transparency',
    breadcrumb: 'System Architecture',
    Icon: BookOpen,
  },
];

interface ConsoleWorkspaceProps {
  onOpenWebsite: () => void;
}

export function ConsoleWorkspace({ onOpenWebsite }: ConsoleWorkspaceProps) {
  const [activeSection, setActiveSection] = useState<ActiveSection>('console');
  const [evaluatorMode, setEvaluatorMode] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const {
    runs,
    selectedRun,
    selectedRunId,
    selectRun,
    isRunning,
    stage,
    stageMessage,
    currentIterationNum,
    activeIterations,
    currentIterationDraft,
    selectedIterationIdx,
    setSelectedIterationIdx,
    activeTimeline,
    liveMeta,
    error,
    historyError,
    health,
    healthStatus,
    startRun,
    cancelRun,
    clearHistory,
    dismissHistoryError,
  } = useEvaluationRunner();

  const analytics = computeRunAnalytics(runs);
  const currentNav = NAV_ITEMS.find((n) => n.id === activeSection) ?? NAV_ITEMS[0];

  const hasPrimary = Boolean(currentIterationDraft?.primaryAgent);
  const completedReviewersCount = currentIterationDraft
    ? Object.keys(currentIterationDraft.reviewers).length
    : 0;
  const hasAggregator = Boolean(currentIterationDraft?.aggregatedFeedback);
  const hasGate = Boolean(currentIterationDraft?.approvalGate);
  const hasRevisionStepComplete = isWalkthroughRevisionStepDone({ activeIterations });
  const hasCompletedRun = runs.length > 0;
  const hasExecutionFailure =
    !isRunning && (stage === 'FAILED' || Boolean(error) || Boolean(selectedRun?.errorMessage));

  const evaluatorChecklist = [
    { label: '1. Select/Enter Task', done: isRunning || hasPrimary || hasCompletedRun },
    { label: '2. Primary Agent Draft', done: hasPrimary },
    { label: '3. 4 Independent Reviewers', done: completedReviewersCount === 4 },
    { label: '4. Feedback Aggregator', done: hasAggregator },
    { label: '5. Approval Gate Verdict', done: hasGate },
    { label: '6. Revision Cycle (if needed)', done: hasRevisionStepComplete },
    { label: '7. Audit History Stored', done: hasCompletedRun },
  ];

  const handleNavClick = (id: ActiveSection) => {
    setActiveSection(id);
    setMobileNavOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#090D16] text-[#E6EDF7] flex">
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Primary Workspace Navigation"
        className={`fixed inset-y-0 left-0 z-50 w-64 shrink-0 border-r border-[#1A2438] bg-[#0B101B] flex flex-col justify-between transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="flex h-14 items-center justify-between border-b border-[#1A2438] px-5">
            <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap">
              VeriLoop
            </span>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close navigation menu"
              className="rounded p-1.5 text-[#8C9BB5] hover:bg-[#151F32] hover:text-white lg:hidden"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <nav className="p-3 space-y-1">
            {NAV_ITEMS.map(({ id, label, Icon }) => {
              const isActive = activeSection === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleNavClick(id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex w-full items-center justify-between rounded-md px-3 py-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#152138] text-white'
                      : 'text-[#95A5BF] hover:bg-[#11192A] hover:text-[#E6EDF7]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? 'text-blue-400' : 'text-[#667898]'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{label}</span>
                  </span>
                  {id === 'history' && runs.length > 0 && (
                    <span className="font-mono text-[11px] text-[#7D8EA9] tabular-nums">
                      {runs.length}
                    </span>
                  )}
                  {id === 'timeline' && activeTimeline.length > 0 && (
                    <span className="font-mono text-[11px] text-[#7D8EA9] tabular-nums">
                      {activeTimeline.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-[#1A2438] p-4 space-y-2.5 text-xs">
          <p className="font-medium text-[#CBD5E7]">System Overview</p>
          <dl className="space-y-1.5 text-[11px] text-[#8C9BB5] font-mono tabular-nums">
            <div className="flex items-center justify-between gap-2">
              <dt className="whitespace-nowrap shrink-0">Model</dt>
              <dd className="text-[#CBD5E7] truncate text-right">
                {healthStatus === 'ready' && health
                  ? health.model
                  : healthStatus === 'loading'
                    ? 'Checking…'
                    : 'Unavailable'}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt>Reviewers</dt>
              <dd className="text-[#CBD5E7]">4 Independent</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt>Recorded Runs</dt>
              <dd className="text-[#CBD5E7]">{runs.length}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt>Approval Rate</dt>
              <dd className="text-emerald-400">
                {analytics.totalRuns > 0 ? `${analytics.approvalRatePct}%` : '—'}
              </dd>
            </div>
          </dl>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-[#1A2438] bg-[#090D16]/95 px-4 sm:px-6 backdrop-blur">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-md p-1.5 text-[#9AA9C2] hover:bg-[#151F32] hover:text-white lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm truncate">
              <span className="text-[#7D8EA9] whitespace-nowrap">VeriLoop</span>
              <span aria-hidden="true" className="text-[#364766]">
                /
              </span>
              <h1 className="font-display font-semibold text-[#F1F5FB] truncate">
                {currentNav.breadcrumb}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenWebsite}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#24324D] bg-[#101726] px-3 py-1.5 text-xs font-medium text-[#CBD5E7] transition-colors hover:border-[#3A4D73] hover:text-white whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Product Overview</span>
              <span className="sm:hidden">Overview</span>
            </button>
            <button
              type="button"
              onClick={() => setEvaluatorMode((v) => !v)}
              aria-pressed={evaluatorMode}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                evaluatorMode
                  ? 'border-blue-500/60 bg-blue-500/15 text-blue-300'
                  : 'border-[#24324D] bg-[#101726] text-[#A4B3CC] hover:text-white'
              }`}
            >
              <Activity className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Evaluator Mode: {evaluatorMode ? 'On' : 'Off'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 py-5 sm:px-6 lg:px-8 max-w-[1440px] w-full mx-auto space-y-5">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-lg border border-red-500/45 bg-red-950/30 p-4 text-xs text-red-200"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-red-400 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-semibold text-red-300">Pipeline Execution Error</p>
                <p className="mt-1 leading-relaxed">{error}</p>
              </div>
            </div>
          )}

          {historyError && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-lg border border-amber-500/45 bg-amber-950/30 p-4 text-xs text-amber-100"
            >
              <div className="flex items-start gap-3">
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-amber-300">History Sync Error</p>
                  <p className="mt-1 leading-relaxed">{historyError}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={dismissHistoryError}
                aria-label="Dismiss history error"
                className="rounded p-1 text-amber-300/80 hover:bg-amber-900/40 hover:text-amber-200"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {evaluatorMode && activeSection === 'console' && (
            <section
              aria-label="Evaluator Demonstration Walkthrough"
              className="rounded-lg border border-[#223250] bg-[#0E1626] px-4 py-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-blue-300">
                  Evaluator Demonstration Walkthrough
                </span>
                <span className="text-[#8C9BB5]">
                  Live checkpoints update automatically from real server events
                </span>
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px]">
                {evaluatorChecklist.map((item) => (
                  <span
                    key={item.label}
                    className={`inline-flex items-center gap-1.5 ${
                      item.done ? 'text-emerald-400' : 'text-[#7385A3]'
                    }`}
                  >
                    <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </span>
                ))}
              </div>
            </section>
          )}

          {activeSection === 'console' && (
            <div className="space-y-5">
              <section
                aria-label="System Overview Metrics"
                className="grid grid-cols-2 gap-3 lg:grid-cols-4"
              >
                <div className="rounded-lg border border-[#1E2A40] bg-[#101726] px-4 py-3">
                  <p className="text-xs text-[#8C9BB5]">Active Run Status</p>
                  <p className="mt-1 font-mono text-sm font-semibold text-[#F1F5FB] truncate">
                    {isRunning
                      ? `Running (Iter ${currentIterationNum})`
                      : hasExecutionFailure
                        ? 'Execution Failed'
                        : selectedRun
                          ? selectedRun.safetyBlocked
                            ? 'Safety Blocked'
                            : selectedRun.status
                          : stage === 'IDLE' && stageMessage.includes('cancelled')
                            ? 'Cancelled'
                            : 'Ready'}
                  </p>
                </div>
                <div className="rounded-lg border border-[#1E2A40] bg-[#101726] px-4 py-3">
                  <p className="text-xs text-[#8C9BB5]">Current Mean Score</p>
                  <p className="mt-1 font-mono text-sm font-semibold text-[#F1F5FB] tabular-nums">
                    {currentIterationDraft?.aggregatedFeedback
                      ? `${currentIterationDraft.aggregatedFeedback.averageScore}/100`
                      : '—'}
                  </p>
                </div>
                <div className="rounded-lg border border-[#1E2A40] bg-[#101726] px-4 py-3">
                  <p className="text-xs text-[#8C9BB5]">Independent Reviewers</p>
                  <p className="mt-1 font-mono text-sm font-semibold text-[#F1F5FB] tabular-nums">
                    {completedReviewersCount}/4 Complete
                  </p>
                </div>
                <div className="rounded-lg border border-[#1E2A40] bg-[#101726] px-4 py-3">
                  <p className="text-xs text-[#8C9BB5]">Iterations Recorded</p>
                  <p className="mt-1 font-mono text-sm font-semibold text-[#F1F5FB] tabular-nums">
                    {activeIterations.length > 0
                      ? `${activeIterations.length} (${Math.max(0, activeIterations.length - 1)} rev)`
                      : '0'}
                  </p>
                </div>
              </section>

              <TaskConsole
                isRunning={isRunning}
                evaluatorMode={evaluatorMode}
                health={health}
                healthStatus={healthStatus}
                onExecute={startRun}
                onCancel={cancelRun}
              />

              <PipelineProgress
                stage={
                  isRunning
                    ? stage
                    : hasExecutionFailure
                      ? 'FAILED'
                      : selectedRun
                        ? 'COMPLETED'
                        : stage
                }
                stageMessage={
                  isRunning
                    ? stageMessage
                    : hasExecutionFailure
                      ? selectedRun
                        ? `Execution failed on ${selectedRun.scenarioLabel} (${selectedRun.id}): ${error ?? selectedRun.errorMessage ?? stageMessage}`
                        : (error ?? stageMessage)
                      : selectedRun
                        ? `Viewing ${selectedRun.scenarioLabel} (${selectedRun.id}) · Final decision: ${selectedRun.safetyBlocked ? 'REJECTED (Safety Block)' : selectedRun.finalDecision ?? selectedRun.status}`
                        : stageMessage
                }
                isRunning={isRunning}
                currentIteration={
                  isRunning
                    ? currentIterationNum
                    : currentIterationDraft?.iterationNumber ?? 1
                }
                totalIterations={Math.max(1, activeIterations.length)}
                finalDecision={
                  isRunning ? undefined : selectedRun?.finalDecision
                }
                safetyBlocked={
                  isRunning ? false : selectedRun?.safetyBlocked
                }
                completedSteps={{
                  primary: hasPrimary,
                  reviewers: completedReviewersCount === 4,
                  aggregator: hasAggregator,
                  gate: hasGate,
                }}
              />

              <PrimaryAgentPanel
                iterations={activeIterations}
                selectedIterationIdx={selectedIterationIdx}
                onSelectIteration={setSelectedIterationIdx}
                isGenerating={
                  isRunning && (stage === 'PRIMARY_AGENT' || stage === 'REVISING')
                }
                evaluatorMode={evaluatorMode}
              />

              <ReviewerPanels
                iteration={currentIterationDraft}
                evaluatorMode={evaluatorMode}
              />

              <AggregatorAndGate
                iteration={currentIterationDraft}
                evaluatorMode={evaluatorMode}
              />
            </div>
          )}

          {activeSection === 'timeline' && (
            <ExecutionTimelineView
              timeline={activeTimeline}
              runLabel={
                isRunning
                  ? liveMeta?.scenarioLabel
                  : selectedRun?.scenarioLabel
              }
              evaluatorMode={evaluatorMode}
            />
          )}

          {activeSection === 'analytics' && (
            <EvaluationAnalyticsView runs={runs} activeRun={selectedRun} />
          )}

          {activeSection === 'history' && (
            <IterationHistoryView
              runs={runs}
              selectedRunId={selectedRunId}
              onSelectRun={selectRun}
              onOpenInConsole={(runId) => {
                selectRun(runId);
                setActiveSection('console');
              }}
              onClearHistory={clearHistory}
            />
          )}

          {activeSection === 'architecture' && (
            <SystemArchitectureView
              modelName={
                healthStatus === 'ready' && health
                  ? health.model
                  : healthStatus === 'loading'
                    ? 'Checking server…'
                    : 'Server unavailable'
              }
              apiKeyConfigured={health?.apiKeyConfigured}
              healthStatus={healthStatus}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default ConsoleWorkspace;
