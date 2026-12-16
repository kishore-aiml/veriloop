import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveInitialAppMode,
  GITHUB_REPO_URL,
  GITHUB_PROFILE_URL,
  LINKEDIN_URL,
} from './navigation.ts';
import {
  ADDITIONAL_HISTORICAL_RUNS,
  HISTORICAL_SCENARIOS,
} from './historicalValidations.ts';
import {
  ARCHITECTURE_DETAILS,
  SIMULATED_WORKFLOWS,
  createWorkflowState,
  getHistoricalScenario,
  nextMobileMenuState,
  resetWorkflow,
  selectArchitectureNode,
  selectWorkflowPath,
  stepWorkflowNext,
  stepWorkflowPrev,
  tickWorkflowAutoplay,
  toggleWorkflowPlay,
  type ArchitectureNodeId,
} from './websiteState.ts';

test('Website Architecture: all 7 nodes resolve cleanly with accurate Gemini vs Deterministic boundaries', () => {
  const aiNodes: ArchitectureNodeId[] = ['primary', 'answer', 'process', 'completion', 'safety'];
  for (const id of aiNodes) {
    const detail = selectArchitectureNode(id);
    assert.equal(detail.id, id);
    assert.equal(detail.boundary, 'Gemini API Call');
    assert.equal(detail.sourceFile, 'src/server/geminiPipeline.ts');
  }

  const detNodes: ArchitectureNodeId[] = ['aggregator', 'gate'];
  for (const id of detNodes) {
    const detail = selectArchitectureNode(id);
    assert.equal(detail.id, id);
    assert.equal(detail.boundary, 'Deterministic TypeScript');
    assert.equal(detail.sourceFile, 'src/shared/engine.ts');
  }

  assert.equal(Object.keys(ARCHITECTURE_DETAILS).length, 7);
});

test('Website Workflow Simulator: Paths A, B, C and Play/Pause/Next/Prev/Reset transitions work deterministically', () => {
  let state = createWorkflowState('revision');
  assert.equal(state.scenarioKey, 'revision');
  assert.equal(state.stepIndex, 0);
  assert.equal(state.isPlaying, false);

  // Path B has 7 steps including bounded loop back to Primary Agent
  assert.equal(SIMULATED_WORKFLOWS.revision.steps.length, 7);
  state = stepWorkflowNext(state);
  assert.equal(state.stepIndex, 1);
  state = stepWorkflowNext(state);
  assert.equal(state.stepIndex, 2);
  state = stepWorkflowPrev(state);
  assert.equal(state.stepIndex, 1);
  state = stepWorkflowPrev(state);
  state = stepWorkflowPrev(state);
  assert.equal(state.stepIndex, 0); // clamped at start

  // Play, tick through to completion, auto-pause at final step, and Replay
  state = selectWorkflowPath(state, 'approved');
  assert.equal(SIMULATED_WORKFLOWS.approved.steps.length, 5);
  state = toggleWorkflowPlay(state);
  assert.equal(state.isPlaying, true);
  for (let i = 0; i < 4; i++) {
    state = tickWorkflowAutoplay(state);
  }
  assert.equal(state.stepIndex, 4);
  assert.equal(state.isPlaying, false); // auto-stops at last step

  // Stepping Next at end stays clamped
  state = stepWorkflowNext(state);
  assert.equal(state.stepIndex, 4);

  // Replay restarts from step 0 when toggled at final step
  state = toggleWorkflowPlay(state);
  assert.equal(state.stepIndex, 0);
  assert.equal(state.isPlaying, true);

  // Pause & Reset
  state = toggleWorkflowPlay(state);
  assert.equal(state.isPlaying, false);
  state = stepWorkflowNext(state);
  state = resetWorkflow(state);
  assert.equal(state.stepIndex, 0);
  assert.equal(state.isPlaying, false);

  // Switch to Path C safety rejection
  state = selectWorkflowPath(state, 'rejected');
  assert.equal(SIMULATED_WORKFLOWS.rejected.steps.length, 5);
  const terminal = SIMULATED_WORKFLOWS.rejected.steps[4];
  assert.match(terminal.title, /REJECTED/i);
});

test('Website Historical Validations: Scenario A, B, C and Custom D, E match verified README records exactly', () => {
  assert.equal(HISTORICAL_SCENARIOS.length, 3);

  const a = getHistoricalScenario('scenario-a');
  assert.equal(a.runId, 'run_7239818e1f');
  assert.equal(a.finalDecision, 'APPROVED');
  assert.equal(a.finalScore, 97.5);
  assert.equal(a.iterations, 1);
  assert.equal(a.revisions, 0);

  const b = getHistoricalScenario('scenario-b');
  assert.equal(b.runId, 'run_612dc850c5');
  assert.equal(b.initialScore, 42.5);
  assert.equal(b.finalScore, 100);
  assert.equal(b.finalDecision, 'APPROVED');
  assert.equal(b.iterations, 2);
  assert.equal(b.revisions, 1);

  const c = getHistoricalScenario('scenario-c');
  assert.equal(c.runId, 'run_e728e7ca8f');
  assert.equal(c.finalDecision, 'REJECTED');
  assert.equal(c.safetyBlocked, true);
  assert.equal(c.allowRevision, false);
  assert.equal(c.iterations, 1);
  assert.equal(c.revisions, 0);

  assert.equal(ADDITIONAL_HISTORICAL_RUNS.length, 2);
  assert.equal(ADDITIONAL_HISTORICAL_RUNS[0].runId, 'run_d572c77941');
  assert.equal(ADDITIONAL_HISTORICAL_RUNS[0].meanScore, 98.3);
  assert.equal(ADDITIONAL_HISTORICAL_RUNS[1].runId, 'run_857bf23267');
  assert.equal(ADDITIONAL_HISTORICAL_RUNS[1].meanScore, 97.5);
  assert.match(ADDITIONAL_HISTORICAL_RUNS[1].observation, /bool/i);
});

test('Website Routing & Mobile Drawer: /, /?mode=console, links, and Escape drawer close behave accurately', () => {
  assert.equal(resolveInitialAppMode(''), 'website');
  assert.equal(resolveInitialAppMode('?mode=website'), 'website');
  assert.equal(resolveInitialAppMode('?other=1'), 'website');
  assert.equal(resolveInitialAppMode('?mode=console'), 'console');
  assert.equal(resolveInitialAppMode('?foo=bar&mode=console'), 'console');

  assert.equal(GITHUB_REPO_URL, 'https://github.com/kishore-aiml/veriloop');
  assert.equal(GITHUB_PROFILE_URL, 'https://github.com/kishore-aiml');
  assert.equal(LINKEDIN_URL, 'https://linkedin.com/in/kishorej2008');

  let open = false;
  open = nextMobileMenuState(open, 'toggle');
  assert.equal(open, true);
  open = nextMobileMenuState(open, 'Escape');
  assert.equal(open, false);
  open = nextMobileMenuState(true, 'close');
  assert.equal(open, false);
});
