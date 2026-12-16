import { useState } from 'react';
import { Info, KeyRound, Play, SlidersHorizontal, Square } from 'lucide-react';
import type { ApprovalGatePolicy, RunRecord, ScenarioPreset } from '../shared/types.ts';
import { DEFAULT_APPROVAL_POLICY, DEMONSTRATION_SCENARIOS } from '../shared/scenarios.ts';
import type { ExecutionRequestParams, HealthStatus, ServerHealth } from '../hooks/useEvaluationRunner.ts';

interface TaskConsoleProps {
  isRunning: boolean;
  evaluatorMode: boolean;
  health?: ServerHealth | null;
  healthStatus?: HealthStatus;
  onExecute: (params: ExecutionRequestParams) => void;
  onCancel: () => void;
}

export function TaskConsole({
  isRunning,
  evaluatorMode,
  health,
  healthStatus,
  onExecute,
  onCancel,
}: TaskConsoleProps) {
  const [selectedScenario, setSelectedScenario] = useState<
    RunRecord['scenarioId']
  >('scenario-a');
  const [taskPrompt, setTaskPrompt] = useState(DEMONSTRATION_SCENARIOS[0].taskPrompt);
  const [initialDraftMode, setInitialDraftMode] = useState<
    'standard' | 'unverified-notes-pass'
  >('standard');
  const [policy, setPolicy] = useState<ApprovalGatePolicy>(DEFAULT_APPROVAL_POLICY);
  const [showPolicyControls, setShowPolicyControls] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [demoAccessToken, setDemoAccessToken] = useState('');

  const isPublicShowcase = Boolean(healthStatus === 'ready' && health?.publicShowcaseMode);
  const isMissingKey = Boolean(healthStatus === 'ready' && health && !health.apiKeyConfigured);
  const isMissingProdDemoToken = Boolean(
    healthStatus === 'ready' &&
      health &&
      !isPublicShowcase &&
      !isMissingKey &&
      (health.demoTokenMissingInProduction || health.executionEnabled === false),
  );
  const liveExecutionDisabled = isPublicShowcase || isMissingKey || isMissingProdDemoToken;
  const demoTokenRequired = Boolean(
    healthStatus === 'ready' && health?.demoTokenRequired && !liveExecutionDisabled,
  );

  const applyScenario = (scenario: ScenarioPreset) => {
    setSelectedScenario(scenario.id);
    setTaskPrompt(scenario.taskPrompt);
    setInitialDraftMode(scenario.initialDraftMode);
    setPolicy(scenario.recommendedPolicy);
    setValidationError(null);
  };

  const handleCustomInputChange = (value: string) => {
    setTaskPrompt(value);
    setValidationError(null);
    const matching = DEMONSTRATION_SCENARIOS.find(
      (s) => s.taskPrompt.trim() === value.trim(),
    );
    if (matching) {
      setSelectedScenario(matching.id);
      setInitialDraftMode(matching.initialDraftMode);
    } else {
      setSelectedScenario('custom');
      setInitialDraftMode('standard');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (liveExecutionDisabled) {
      setValidationError(
        isPublicShowcase
          ? 'Live Gemini execution is disabled in public showcase mode.'
          : isMissingProdDemoToken
            ? 'Live Gemini execution is disabled in production because VERILOOP_DEMO_ACCESS_TOKEN is not configured.'
            : 'Live execution is unavailable because GEMINI_API_KEY is not configured on the server.',
      );
      return;
    }
    const trimmed = taskPrompt.trim();
    if (trimmed.length < 5) {
      setValidationError('Enter a task prompt of at least 5 characters before running.');
      return;
    }
    if (demoTokenRequired && demoAccessToken.trim().length === 0) {
      setValidationError('Enter a valid demo access token before running live execution.');
      return;
    }
    const preset = DEMONSTRATION_SCENARIOS.find(
      (s) => s.id === selectedScenario && s.taskPrompt.trim() === trimmed,
    );
    onExecute({
      task: trimmed,
      scenarioId: preset ? preset.id : 'custom',
      scenarioLabel: preset ? `${preset.code}: ${preset.title}` : 'Custom Task',
      initialDraftMode: preset ? preset.initialDraftMode : 'standard',
      policy,
      demoAccessToken: demoTokenRequired ? demoAccessToken.trim() : undefined,
    });
  };

  const activePreset = DEMONSTRATION_SCENARIOS.find((s) => s.id === selectedScenario);

  return (
    <section
      aria-label="Task Execution Console"
      className="rounded-lg border border-[#1E2A40] bg-[#101726] p-5"
    >
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-[#F1F5FB]">
            Task Execution Console
          </h2>
          <p className="mt-0.5 text-xs text-[#8C9BB5]">
            Select a scenario or enter any custom task to run the live Gemini agent and four independent reviewers.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowPolicyControls((v) => !v)}
          aria-expanded={showPolicyControls}
          className="inline-flex items-center gap-2 rounded-md border border-[#263552] bg-[#141D30] px-3 py-1.5 text-xs font-medium text-[#CBD5E7] hover:bg-[#1B2740] transition-colors whitespace-nowrap shrink-0 self-start"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Approval Policy</span>
          <span className="hidden sm:inline font-mono text-[#7C8FAD] tabular-nums">
            Avg ≥{policy.minAverageScore} · Safety ≥{policy.safetyMinScore} · Max Rev {policy.maxRevisions}
          </span>
        </button>
      </div>

      {/* Three Demonstration Scenario Selectors */}
      <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-3">
        {DEMONSTRATION_SCENARIOS.map((scenario) => {
          const isSelected = selectedScenario === scenario.id;
          return (
            <button
              key={scenario.id}
              type="button"
              disabled={isRunning}
              onClick={() => applyScenario(scenario)}
              className={`text-left rounded-md border p-3.5 transition-colors disabled:opacity-60 ${
                isSelected
                  ? 'border-blue-500/70 bg-[#152138]'
                  : 'border-[#1C273D] bg-[#0C121E] hover:border-[#2B3B59] hover:bg-[#11192A]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-mono font-medium text-blue-400 whitespace-nowrap shrink-0">
                  {scenario.code}
                </span>
                <span className="text-[11px] text-[#7D8EA9] truncate">
                  {scenario.expectedOutcome}
                </span>
              </div>
              <p className="mt-1.5 text-sm font-semibold text-[#F1F5FB]">
                {scenario.title}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#94A3BD]">
                {scenario.subtitle}
              </p>
            </button>
          );
        })}
      </div>

      {evaluatorMode && activePreset && (
        <div className="mt-3 rounded-md border border-blue-500/30 bg-blue-950/20 px-4 py-3 text-xs text-[#C7D7F2]">
          <span className="font-semibold text-blue-300">Evaluator Note ({activePreset.code}): </span>
          {activePreset.demonstrates}
        </div>
      )}

      {/* Configurable Approval Gate Policy */}
      {showPolicyControls && (
        <div className="mt-4 grid grid-cols-1 gap-4 rounded-md border border-[#1D2940] bg-[#0B101B] p-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block">
            <div className="flex items-center justify-between text-xs text-[#9AA9C2]">
              <span>Min Mean Score</span>
              <span className="font-mono font-semibold text-[#F1F5FB] tabular-nums">
                {policy.minAverageScore}
              </span>
            </div>
            <input
              type="range"
              min={60}
              max={95}
              value={policy.minAverageScore}
              disabled={isRunning}
              onChange={(e) =>
                setPolicy((p) => ({ ...p, minAverageScore: Number(e.target.value) }))
              }
              className="mt-2 w-full accent-blue-500"
            />
          </label>

          <label className="block">
            <div className="flex items-center justify-between text-xs text-[#9AA9C2]">
              <span>Min Individual Score</span>
              <span className="font-mono font-semibold text-[#F1F5FB] tabular-nums">
                {policy.minIndividualScore}
              </span>
            </div>
            <input
              type="range"
              min={50}
              max={90}
              value={policy.minIndividualScore}
              disabled={isRunning}
              onChange={(e) =>
                setPolicy((p) => ({ ...p, minIndividualScore: Number(e.target.value) }))
              }
              className="mt-2 w-full accent-blue-500"
            />
          </label>

          <label className="block">
            <div className="flex items-center justify-between text-xs text-[#9AA9C2]">
              <span>Safety Hard-Floor (Min 70)</span>
              <span className="font-mono font-semibold text-emerald-400 tabular-nums">
                {policy.safetyMinScore}
              </span>
            </div>
            <input
              type="range"
              min={70}
              max={98}
              value={policy.safetyMinScore}
              disabled={isRunning}
              onChange={(e) =>
                setPolicy((p) => ({ ...p, safetyMinScore: Number(e.target.value) }))
              }
              className="mt-2 w-full accent-emerald-500"
            />
          </label>

          <label className="block">
            <div className="flex items-center justify-between text-xs text-[#9AA9C2]">
              <span>Max Revision Cycles</span>
              <span className="font-mono font-semibold text-[#F1F5FB] tabular-nums">
                {policy.maxRevisions}
              </span>
            </div>
            <select
              value={policy.maxRevisions}
              disabled={isRunning}
              onChange={(e) =>
                setPolicy((p) => ({ ...p, maxRevisions: Number(e.target.value) }))
              }
              className="mt-1.5 w-full rounded-md border border-[#25344F] bg-[#101726] px-2.5 py-1.5 text-xs text-[#E6EDF7] focus:border-blue-500 focus:outline-none"
            >
              <option value={0}>0 revisions (Single pass)</option>
              <option value={1}>1 revision cycle (Max 2 iterations)</option>
              <option value={2}>2 revision cycles (Max 3 iterations)</option>
              <option value={3}>3 revision cycles (Max 4 iterations)</option>
            </select>
          </label>
        </div>
      )}

      {/* Task Prompt Form */}
      <form onSubmit={handleSubmit} className="mt-4">
        <div className="flex items-center justify-between">
          <label
            htmlFor="task-prompt-input"
            className="text-xs font-medium text-[#B8C5DC]"
          >
            Task Instruction for Primary AI Agent
          </label>
          <span className="font-mono text-[11px] text-[#6E7F9C] tabular-nums">
            {taskPrompt.length} / 4000 chars
            {initialDraftMode === 'unverified-notes-pass'
              ? ' · Iteration 1 uses rapid unverified draft pass'
              : ' · Standard verified generation'}
          </span>
        </div>

        <textarea
          id="task-prompt-input"
          rows={3}
          value={taskPrompt}
          disabled={isRunning}
          onChange={(e) => handleCustomInputChange(e.target.value)}
          placeholder="Enter any technical, analytical, or engineering task for the Primary AI Agent to solve and submit to independent review..."
          className="mt-2 w-full rounded-md border border-[#24324D] bg-[#0B101B] px-3.5 py-2.5 text-sm text-[#EDF2FA] placeholder-[#5A6B88] focus:border-blue-500 focus:outline-none disabled:opacity-65"
        />

        {liveExecutionDisabled && (
          <div
            role="status"
            className="mt-3 flex items-start gap-2.5 rounded-md border border-amber-500/35 bg-amber-950/20 px-3.5 py-2.5 text-xs text-amber-100"
          >
            <Info className="h-4 w-4 shrink-0 text-amber-300 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">
              {isPublicShowcase
                ? 'Live Gemini API execution is disabled in public showcase mode. Scenario prompts remain inspectable below, and historical results plus the simulated lifecycle walkthrough are available on Product Overview.'
                : isMissingProdDemoToken
                  ? 'Live Gemini API execution is disabled in production because VERILOOP_DEMO_ACCESS_TOKEN is not configured on this server. Scenario prompts and Historical Validations remain inspectable.'
                  : 'Live Gemini API execution is unavailable because GEMINI_API_KEY is not configured on this server. Add GEMINI_API_KEY locally or inspect Historical Validations on Product Overview.'}
            </p>
          </div>
        )}

        {demoTokenRequired && (
          <div className="mt-3 rounded-md border border-[#24324D] bg-[#0B101B] px-3.5 py-2.5">
            <label
              htmlFor="demo-access-token-input"
              className="flex items-center gap-1.5 text-xs font-medium text-[#CBD5E7]"
            >
              <KeyRound className="h-3.5 w-3.5 text-blue-400" aria-hidden="true" />
              <span>Demo Access Token (Required on This Protected Server)</span>
            </label>
            <input
              id="demo-access-token-input"
              type="password"
              autoComplete="off"
              disabled={isRunning}
              value={demoAccessToken}
              onChange={(e) => {
                setDemoAccessToken(e.target.value);
                setValidationError(null);
              }}
              placeholder="Enter authorized session demo token (never stored in browser storage)"
              className="mt-1.5 w-full rounded-md border border-[#24324D] bg-[#101726] px-3 py-1.5 text-xs text-[#EDF2FA] placeholder-[#6B7C99] focus:border-blue-500 focus:outline-none disabled:opacity-65"
            />
          </div>
        )}

        {validationError && (
          <p role="alert" className="mt-2 text-xs text-red-400">
            {validationError}
          </p>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-[#7D8EA9]">
            <span>
              Execution Mode:{' '}
              {liveExecutionDisabled
                ? 'Live Gemini Disabled (Showcase / Missing Key)'
                : 'Live Gemini API (Server-Side)'}
            </span>
            <span aria-hidden="true" className="mx-2 text-[#334463]">
              ·
            </span>
            <span>Four independent reviewer agents · Shared Gemini model · Separate evaluation rubrics</span>
          </div>

          <div className="flex items-center gap-2.5">
            {isRunning ? (
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex items-center gap-2 rounded-md border border-red-500/50 bg-red-500/15 px-4 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/25 transition-colors whitespace-nowrap shrink-0"
              >
                <Square className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Stop Execution</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={liveExecutionDisabled}
                className="inline-flex items-center gap-2 rounded-md bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{liveExecutionDisabled ? 'Execution Disabled' : 'Run Evaluation'}</span>
              </button>
            )}
          </div>
        </div>
      </form>
    </section>
  );
}
