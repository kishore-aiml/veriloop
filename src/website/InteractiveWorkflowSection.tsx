import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  CheckCircle2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import {
  SIMULATED_WORKFLOWS,
  createWorkflowState,
  resetWorkflow,
  selectWorkflowPath,
  stepWorkflowNext,
  stepWorkflowPrev,
  tickWorkflowAutoplay,
  toggleWorkflowPlay,
  type WorkflowOutcomeKey,
  type WorkflowStep,
} from './websiteState.ts';

export function InteractiveWorkflowSection() {
  const [simState, setSimState] = useState(() => createWorkflowState('revision'));

  const workflow = SIMULATED_WORKFLOWS[simState.scenarioKey];
  const currentStep = workflow.steps[simState.stepIndex] ?? workflow.steps[0];
  const totalSteps = workflow.steps.length;

  useEffect(() => {
    if (!simState.isPlaying) return;
    const timer = window.setInterval(() => {
      setSimState((prev) => tickWorkflowAutoplay(prev));
    }, 1700);
    return () => window.clearInterval(timer);
  }, [simState.isPlaying]);

  const toneBadgeClass = (tone: WorkflowStep['tone']) => {
    if (tone === 'emerald') return 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300';
    if (tone === 'amber') return 'border-amber-500/40 bg-amber-500/15 text-amber-200';
    if (tone === 'red') return 'border-red-500/45 bg-red-500/15 text-red-300';
    if (tone === 'cyan') return 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200';
    return 'border-violet-500/40 bg-violet-500/15 text-violet-200';
  };

  return (
    <section
      id="workflow"
      aria-labelledby="workflow-heading"
      className="border-b border-white/[0.06] bg-[#0B101B]/60 py-16 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-500/35 bg-cyan-500/10 px-3 py-1 font-mono text-[11px] text-cyan-200">
              <span>Simulated Interactive Demonstration · Client-Side Only (No Gemini API Calls)</span>
            </div>
            <h2
              id="workflow-heading"
              className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl"
            >
              Step-by-Step Evaluation Lifecycle
            </h2>
            <p className="text-base leading-relaxed text-[#9AA9C2]">
              Explore how User Task, Primary Agent, Four Reviewers, Feedback Aggregator, and Approval
              Gate behave across all three deterministic outcomes.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Simulated Workflow Paths"
            className="flex flex-wrap gap-2"
          >
            {(['approved', 'revision', 'rejected'] as WorkflowOutcomeKey[]).map((key) => {
              const active = simState.scenarioKey === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSimState((s) => selectWorkflowPath(s, key))}
                  className={`rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${
                    active
                      ? 'border-violet-400/70 bg-violet-500/20 text-white'
                      : 'border-white/10 bg-[#0E1422] text-[#9AA9C2] hover:border-white/25 hover:text-white'
                  }`}
                >
                  {SIMULATED_WORKFLOWS[key].tabLabel}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-8 rounded-2xl border border-white/[0.09] bg-[#090D16] p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
            <div>
              <p className="font-mono text-xs text-cyan-300">{workflow.badge}</p>
              <p className="mt-0.5 text-xs text-[#8C9BB5]">
                Step {simState.stepIndex + 1} of {totalSteps}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSimState((s) => stepWorkflowPrev(s))}
                disabled={simState.stepIndex === 0}
                aria-label="Previous workflow step"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/10 bg-[#0E1422] text-[#CBD5E7] hover:text-white disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
              >
                <SkipBack className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setSimState((s) => toggleWorkflowPlay(s))}
                className="inline-flex items-center gap-1.5 rounded-md border border-violet-400/50 bg-violet-500/15 px-3 py-1.5 text-xs font-medium text-violet-100 hover:bg-violet-500/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
              >
                {simState.isPlaying ? (
                  <>
                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{simState.stepIndex >= totalSteps - 1 ? 'Replay' : 'Play Walkthrough'}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setSimState((s) => stepWorkflowNext(s))}
                disabled={simState.stepIndex >= totalSteps - 1}
                aria-label="Next workflow step"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/10 bg-[#0E1422] text-[#CBD5E7] hover:text-white disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
              >
                <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setSimState((s) => resetWorkflow(s))}
                aria-label="Reset workflow simulator"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/10 bg-[#0E1422] text-[#9AA9C2] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5 xl:flex xl:gap-2">
            {workflow.steps.map((step, idx) => {
              const active = idx === simState.stepIndex;
              const visited = idx < simState.stepIndex;
              return (
                <button
                  key={step.title}
                  type="button"
                  onClick={() =>
                    setSimState({
                      scenarioKey: simState.scenarioKey,
                      stepIndex: idx,
                      isPlaying: false,
                    })
                  }
                  aria-current={active ? 'step' : undefined}
                  className={`flex-1 rounded-lg border p-3 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${
                    active
                      ? 'border-cyan-400/70 bg-cyan-950/25'
                      : visited
                        ? 'border-white/15 bg-[#0E1422]'
                        : 'border-white/[0.06] bg-[#0B101B] opacity-80 hover:opacity-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 font-mono text-[10px]">
                    <span className={active ? 'text-cyan-300 font-semibold' : 'text-[#8C9BB5]'}>
                      STEP {idx + 1}
                    </span>
                    {step.tone === 'red' ? (
                      <ShieldAlert className="h-3 w-3 text-red-400" aria-hidden="true" />
                    ) : step.tone === 'amber' ? (
                      <RefreshCw className="h-3 w-3 text-amber-300" aria-hidden="true" />
                    ) : (
                      <CheckCircle2
                        className={`h-3 w-3 ${
                          active || visited ? 'text-emerald-400' : 'text-[#5B6E91]'
                        }`}
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <p className="mt-1 text-xs font-semibold text-white">{step.actor}</p>
                </button>
              );
            })}
          </div>

          <motion.div
            key={`${simState.scenarioKey}-${simState.stepIndex}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, ease: 'easeOut' }}
            aria-live="polite"
            className="mt-5 rounded-xl border border-white/[0.08] bg-[#0E1422] p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium ${toneBadgeClass(
                    currentStep.tone,
                  )}`}
                >
                  {currentStep.actor}
                </span>
                <span className="font-mono text-[11px] text-[#8C9BB5]">
                  {currentStep.boundary}
                </span>
              </div>
              <span className="font-mono text-xs text-cyan-300">{currentStep.payloadNote}</span>
            </div>

            <h3 className="mt-3 font-display text-lg font-bold text-white">{currentStep.title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-[#CBD5E7]">
              {currentStep.description}
            </p>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
