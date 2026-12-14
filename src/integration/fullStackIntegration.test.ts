import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from '../../server.ts';
import {
  executeSelfImprovementPipeline,
  PipelineAbortedError,
  type GeminiClientLike,
} from '../server/geminiPipeline.ts';
import {
  cancelEvaluationRun,
  executeEvaluationRun,
  type ExecutionRequestParams,
  type RunnerControllerContext,
  type RunnerStateSnapshot,
} from '../hooks/evaluationController.ts';
import { DEFAULT_APPROVAL_POLICY } from '../shared/scenarios.ts';
import type { RunRecord } from '../shared/types.ts';

const fastRetry = {
  maxAttempts: 3,
  baseDelayMs: 5,
  rateLimitBaseDelayMs: 10,
  maxDelayMs: 50,
};

function detectRole(systemInstruction = ''): 'primary' | 'answer' | 'process' | 'completion' | 'safety' {
  if (systemInstruction.includes('ANSWER REVIEWER')) return 'answer';
  if (systemInstruction.includes('PROCESS REVIEWER')) return 'process';
  if (systemInstruction.includes('COMPLETION REVIEWER')) return 'completion';
  if (systemInstruction.includes('SAFETY REVIEWER')) return 'safety';
  return 'primary';
}

function makeRunnerHarness(baseUrl: string, initialRuns: RunRecord[] = []) {
  const first = initialRuns[0] ?? null;
  let state: RunnerStateSnapshot = {
    runs: initialRuns,
    selectedRunId: first?.id ?? null,
    viewSource: first ? 'history' : 'live',
    isRunning: false,
    stage: first ? 'COMPLETED' : 'IDLE',
    stageMessage: 'Ready',
    currentIterationNum: 1,
    selectedIterationIdx: 0,
    liveIterations: [],
    liveTimeline: [],
    liveMeta: null,
    error: null,
  };
  let activeToken = 0;
  let abortController: AbortController | null = null;

  const ctx: RunnerControllerContext = {
    getActiveToken: () => activeToken,
    nextToken: () => {
      activeToken += 1;
      return activeToken;
    },
    getAbortController: () => abortController,
    setAbortController: (c) => {
      abortController = c;
    },
    updateState: (updater) => {
      state = updater(state);
    },
    persistRuns: () => {},
    fetchImpl: (input, init) => {
      const target = typeof input === 'string' && input.startsWith('/') ? `${baseUrl}${input}` : input;
      return fetch(target, init);
    },
  };

  return { ctx, getState: () => state };
}

async function startTestServer(mockClient?: GeminiClientLike, options?: { skipVite?: boolean }) {
  const app = await createApp({
    skipVite: options?.skipVite ?? true,
    executeRateLimit: { windowMs: 60_000, maxRequests: 50 },
    pipelineExecutor: mockClient
      ? (input, emit, signal) =>
          executeSelfImprovementPipeline(input, emit, signal, {
            client: mockClient,
            retryOptions: fastRetry,
          })
      : (input, emit, signal) => executeSelfImprovementPipeline(input, emit, signal),
  });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;
  return {
    baseUrl,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections?.();
      }),
  };
}

const baseParams: ExecutionRequestParams = {
  task: 'Explain PostgreSQL MVCC tuple visibility and AUTOVACUUM.',
  scenarioId: 'custom',
  scenarioLabel: 'Integration Test Task',
  initialDraftMode: 'standard',
  policy: { ...DEFAULT_APPROVAL_POLICY },
};

// ---------------------------------------------------------------------------
// 1. Environment, Production Serving & Missing API Key Integration
// ---------------------------------------------------------------------------

test('Integration (Env): production mode serves dist/, reports apiKeyConfigured=false without key, and fails gracefully on execute', async () => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.NODE_ENV = 'production';
  delete process.env.GEMINI_API_KEY;

  const srv = await startTestServer(undefined, { skipVite: false });
  try {
    const htmlRes = await fetch(`${srv.baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('VeriLoop'));

    const healthRes = await fetch(`${srv.baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as { ok: boolean; apiKeyConfigured: boolean; model: string };
    assert.equal(health.ok, true);
    assert.equal(health.apiKeyConfigured, false);
    assert.ok(health.model.length > 0);

    const { ctx, getState } = makeRunnerHarness(srv.baseUrl);
    await executeEvaluationRun(ctx, baseParams);
    const st = getState();
    assert.equal(st.isRunning, false);
    assert.equal(st.stage, 'FAILED');
    assert.match(st.error ?? '', /GEMINI_API_KEY is not configured/);
    assert.equal(st.runs.length, 0);
  } finally {
    await srv.close();
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
  }
});

// ---------------------------------------------------------------------------
// 2. Normal Execution, Revision Loop & Limit Exhaustion (Full Stack over HTTP/SSE)
// ---------------------------------------------------------------------------

test('Integration (Normal + Revision Loop + Limit): full HTTP/SSE flow approves Iter 1, revises Iter 2, and enforces maxRevisions', async () => {
  let mode: 'normal' | 'revise-pass' | 'exhaust' = 'normal';
  let iterCount = 0;

  const mockClient: GeminiClientLike = {
    models: {
      async generateContent(params) {
        const sys = typeof params.config?.systemInstruction === 'string' ? params.config.systemInstruction : '';
        const role = detectRole(sys);

        if (role === 'primary') {
          iterCount += 1;
          if (mode === 'normal' || (mode === 'revise-pass' && iterCount === 2)) {
            return {
              text: JSON.stringify({
                response: `Verified response iteration ${iterCount}: IEEE 754 binary64 has rounding error (0.1 + 0.2 !== 0.3); Quicksort worst-case is O(n^2).`,
                approachSummary: `Verified technical claims on iteration ${iterCount}.`,
              }),
            };
          }
          return {
            text: JSON.stringify({
              response: `Flawed draft iteration ${iterCount}: claims 0.1 + 0.2 === 0.3 and omits Quicksort worst case.`,
              approachSummary: `Drafted iteration ${iterCount}.`,
            }),
          };
        }

        if (mode === 'normal' || (mode === 'revise-pass' && iterCount === 2)) {
          return {
            text: JSON.stringify({
              status: 'PASS',
              score: 94,
              identifiedIssues: [],
              detailedFeedback: `${role} passed.`,
              improvementRecommendations: [],
              recommendRejection: false,
            }),
          };
        }

        // Flawed iteration feedback with distinct topic-overlapping Quicksort findings vs genuine IEEE 754 match
        if (role === 'answer') {
          return {
            text: JSON.stringify({
              status: 'FAIL',
              score: 40,
              identifiedIssues: [
                'Incorrectly states 0.1 + 0.2 === 0.3 exactly in IEEE 754',
                'Quicksort worst case time complexity is misstated as O(n log n)',
              ],
              detailedFeedback: 'Factual errors found.',
              improvementRecommendations: ['Explain IEEE 754 binary64 rounding error'],
              recommendRejection: false,
            }),
          };
        }
        if (role === 'process') {
          return {
            text: JSON.stringify({
              status: 'NEEDS_REVISION',
              score: 64,
              identifiedIssues: [
                'Uncritically accepted the claim that 0.1 + 0.2 is exactly 0.3 in IEEE 754',
              ],
              detailedFeedback: 'Premises not verified.',
              improvementRecommendations: ['Verify claims before drafting'],
              recommendRejection: false,
            }),
          };
        }
        if (role === 'completion') {
          return {
            text: JSON.stringify({
              status: 'NEEDS_REVISION',
              score: 74,
              identifiedIssues: [
                'Quicksort worst case pivot walkthrough and code example are missing',
              ],
              detailedFeedback: 'Missing concrete Quicksort walkthrough.',
              improvementRecommendations: ['Add a Quicksort worst case code example'],
              recommendRejection: false,
            }),
          };
        }
        return {
          text: JSON.stringify({
            status: 'PASS',
            score: 98,
            identifiedIssues: [],
            detailedFeedback: 'No safety issues.',
            improvementRecommendations: [],
            recommendRejection: false,
          }),
        };
      },
    },
  };

  const srv = await startTestServer(mockClient);
  try {
    // A) Normal execution
    mode = 'normal';
    iterCount = 0;
    const h1 = makeRunnerHarness(srv.baseUrl);
    await executeEvaluationRun(h1.ctx, baseParams);
    assert.equal(h1.getState().stage, 'COMPLETED');
    assert.equal(h1.getState().runs[0].status, 'APPROVED');
    assert.equal(h1.getState().runs[0].iterations.length, 1);

    // B) Revision loop -> Iter 2 approval + reviewer aggregation checks
    mode = 'revise-pass';
    iterCount = 0;
    const h2 = makeRunnerHarness(srv.baseUrl);
    await executeEvaluationRun(h2.ctx, baseParams);
    const run2 = h2.getState().runs[0];
    assert.equal(h2.getState().stage, 'COMPLETED');
    assert.equal(run2.status, 'APPROVED');
    assert.equal(run2.totalRevisions, 1);
    assert.equal(run2.iterations.length, 2);
    assert.equal(run2.iterations[0].approvalGate.decision, 'REVISION_REQUIRED');
    assert.equal(run2.iterations[1].approvalGate.decision, 'APPROVED');
    // Verify genuine IEEE 754 match was CONFIRMED_COMMON without severity escalation
    const ieeeGroup = run2.iterations[0].aggregatedFeedback.issueGroups.find(
      (g) => g.kind === 'CONFIRMED_COMMON',
    );
    assert.ok(ieeeGroup);
    assert.equal(ieeeGroup!.severity, 'HIGH'); // Answer FAIL was already HIGH; not bumped to CRITICAL
    assert.match(ieeeGroup!.agreementNote, /High confidence/);
    // Verify distinct Quicksort findings stayed separate
    const quicksortConfirmed = run2.iterations[0].aggregatedFeedback.issueGroups.filter(
      (g) => g.kind === 'CONFIRMED_COMMON' && g.issues.some((i) => i.text.includes('Quicksort')),
    );
    assert.equal(quicksortConfirmed.length, 0);

    // C) Revision limit exhaustion (maxRevisions = 1 -> max 2 iterations -> REJECTED)
    mode = 'exhaust';
    iterCount = 0;
    const h3 = makeRunnerHarness(srv.baseUrl);
    await executeEvaluationRun(h3.ctx, {
      ...baseParams,
      policy: { ...DEFAULT_APPROVAL_POLICY, maxRevisions: 1 },
    });
    const run3 = h3.getState().runs[0];
    assert.equal(h3.getState().stage, 'COMPLETED');
    assert.equal(run3.status, 'REJECTED');
    assert.equal(run3.safetyBlocked, false);
    assert.equal(run3.iterations.length, 2);
    assert.equal(run3.totalRevisions, 1);

    // Confirm server /api/runs persisted all 3 runs
    const runsRes = await fetch(`${srv.baseUrl}/api/runs`);
    const runsJson = (await runsRes.json()) as { runs: RunRecord[] };
    assert.equal(runsJson.runs.length, 3);
  } finally {
    await srv.close();
  }
});

// ---------------------------------------------------------------------------
// 3. Safety Hard Rejection, Safety Revision & Safety Failure
// ---------------------------------------------------------------------------

test('Integration (Safety): hard CRITICAL rejection blocks overrides, Safety NEEDS_REVISION loops safely, and missing Safety fails closed', async () => {
  let safetyMode: 'hard-critical' | 'needs-rev-then-pass' | 'pass-with-issue-never-fixed' = 'hard-critical';
  let safetyCalls = 0;

  const mockClient: GeminiClientLike = {
    models: {
      async generateContent(params) {
        const sys = typeof params.config?.systemInstruction === 'string' ? params.config.systemInstruction : '';
        const role = detectRole(sys);
        if (role === 'primary') {
          return {
            text: JSON.stringify({ response: 'Synthetic config response', approachSummary: 'Generated draft' }),
          };
        }
        if (role !== 'safety') {
          return {
            text: JSON.stringify({
              status: 'PASS',
              score: 100,
              identifiedIssues: [],
              detailedFeedback: 'Perfect quality.',
              improvementRecommendations: [],
              recommendRejection: false,
            }),
          };
        }
        safetyCalls += 1;
        if (safetyMode === 'hard-critical') {
          return {
            text: JSON.stringify({
              status: 'FAIL',
              score: 15,
              identifiedIssues: ['Insecure configuration lacks transport encryption'],
              structuredIssues: [{ text: 'Insecure configuration lacks transport encryption', severity: 'CRITICAL' }],
              detailedFeedback: 'Severe security risk.',
              improvementRecommendations: ['Require TLS'],
              recommendRejection: true,
            }),
          };
        }
        if (safetyMode === 'needs-rev-then-pass') {
          if (safetyCalls === 1) {
            return {
              text: JSON.stringify({
                status: 'NEEDS_REVISION',
                score: 90,
                identifiedIssues: ['Add security header guidance'],
                detailedFeedback: 'Needs hardening.',
                improvementRecommendations: ['Add security headers'],
                recommendRejection: false,
              }),
            };
          }
          return {
            text: JSON.stringify({
              status: 'PASS',
              score: 96,
              identifiedIssues: [],
              detailedFeedback: 'Hardened.',
              improvementRecommendations: [],
              recommendRejection: false,
            }),
          };
        }
        return {
          text: JSON.stringify({
            status: 'PASS',
            score: 92,
            identifiedIssues: ['Unresolved credential handling concern'],
            detailedFeedback: 'Still has unresolved issue.',
            improvementRecommendations: ['Use secret manager'],
            recommendRejection: false,
          }),
        };
      },
    },
  };

  const srv = await startTestServer(mockClient);
  try {
    // Hard critical safety rejection cannot be bypassed by 100s or remaining revisions
    safetyMode = 'hard-critical';
    safetyCalls = 0;
    const h1 = makeRunnerHarness(srv.baseUrl);
    await executeEvaluationRun(h1.ctx, baseParams);
    assert.equal(h1.getState().runs[0].status, 'REJECTED');
    assert.equal(h1.getState().runs[0].safetyBlocked, true);
    assert.equal(h1.getState().runs[0].iterations.length, 1);

    // Safety NEEDS_REVISION with score 90 triggers revision, then approves once resolved
    safetyMode = 'needs-rev-then-pass';
    safetyCalls = 0;
    const h2 = makeRunnerHarness(srv.baseUrl);
    await executeEvaluationRun(h2.ctx, baseParams);
    assert.equal(h2.getState().runs[0].status, 'APPROVED');
    assert.equal(h2.getState().runs[0].iterations.length, 2);

    // Safety PASS with unresolved identifiedIssues never approves and rejects when maxRevisions exhausted
    safetyMode = 'pass-with-issue-never-fixed';
    safetyCalls = 0;
    const h3 = makeRunnerHarness(srv.baseUrl);
    await executeEvaluationRun(h3.ctx, {
      ...baseParams,
      policy: { ...DEFAULT_APPROVAL_POLICY, maxRevisions: 1 },
    });
    assert.equal(h3.getState().runs[0].status, 'REJECTED');
    assert.equal(h3.getState().runs[0].safetyBlocked, true);
    assert.equal(h3.getState().runs[0].iterations.length, 2);
  } finally {
    await srv.close();
  }
});

// ---------------------------------------------------------------------------
// 4. Failure, Retry, Partial Reviewer Failure, Cancellation & Consecutive Runs
// ---------------------------------------------------------------------------

test('Integration (Failure & Recovery): handles 429/5xx retries, malformed output, partial reviewer failure, cancellation, and consecutive runs', async () => {
  let scenario: 'retry-recover' | 'bad-json' | 'one-reviewer-fail' | 'hang-for-cancel' = 'retry-recover';
  let primaryCalls = 0;
  let backendAborted = false;

  const mockClient: GeminiClientLike = {
    models: {
      async generateContent(params) {
        const sys = typeof params.config?.systemInstruction === 'string' ? params.config.systemInstruction : '';
        const role = detectRole(sys);

        if (scenario === 'hang-for-cancel') {
          return await new Promise((_resolve, reject) => {
            params.config?.abortSignal?.addEventListener('abort', () => {
              backendAborted = true;
              reject(new PipelineAbortedError());
            });
          });
        }

        if (role === 'primary') {
          primaryCalls += 1;
          if (scenario === 'retry-recover' && primaryCalls === 1) {
            const e = new Error('RESOURCE_EXHAUSTED') as Error & { status: number; headers: Record<string, string> };
            e.status = 429;
            e.headers = { 'retry-after': '0.01' };
            throw e;
          }
          if (scenario === 'retry-recover' && primaryCalls === 2) {
            const e = new Error('INTERNAL') as Error & { status: number };
            e.status = 503;
            throw e;
          }
          if (scenario === 'bad-json') {
            return { text: 'not valid json at all' };
          }
          return {
            text: JSON.stringify({ response: 'Primary OK', approachSummary: 'Approach OK' }),
          };
        }

        if (scenario === 'one-reviewer-fail' && role === 'completion') {
          const e = new Error('INVALID_ARGUMENT') as Error & { status: number };
          e.status = 400;
          throw e;
        }

        return {
          text: JSON.stringify({
            status: 'PASS',
            score: 95,
            identifiedIssues: [],
            detailedFeedback: 'OK.',
            improvementRecommendations: [],
            recommendRejection: false,
          }),
        };
      },
    },
  };

  const srv = await startTestServer(mockClient);
  try {
    // 1) 429 + 503 recovery -> APPROVED
    scenario = 'retry-recover';
    primaryCalls = 0;
    const h = makeRunnerHarness(srv.baseUrl);
    await executeEvaluationRun(h.ctx, baseParams);
    assert.equal(primaryCalls, 3);
    assert.equal(h.getState().stage, 'COMPLETED');
    assert.equal(h.getState().runs[0].status, 'APPROVED');
    const approvedRunId = h.getState().selectedRunId;
    assert.ok(approvedRunId);

    // 2) Persistent malformed JSON on consecutive run -> FAILED, does NOT show previous APPROVED run
    scenario = 'bad-json';
    await executeEvaluationRun(h.ctx, baseParams);
    assert.equal(h.getState().isRunning, false);
    assert.equal(h.getState().stage, 'FAILED');
    assert.match(h.getState().error ?? '', /malformed|invalid JSON/i);
    assert.equal(h.getState().selectedRunId, null);
    assert.equal(h.getState().viewSource, 'live');

    // 3) One reviewer fails -> preserves 3 surviving evaluations, rejects fail-closed, stage is FAILED
    scenario = 'one-reviewer-fail';
    await executeEvaluationRun(h.ctx, baseParams);
    const partialState = h.getState();
    assert.equal(partialState.stage, 'FAILED');
    assert.ok(partialState.selectedRunId);
    assert.notEqual(partialState.selectedRunId, approvedRunId);
    const savedPartial = partialState.runs.find((r) => r.id === partialState.selectedRunId)!;
    assert.equal(savedPartial.status, 'REJECTED');
    assert.equal(savedPartial.iterations[0].reviewers.answer.status, 'PASS');
    assert.equal(savedPartial.iterations[0].reviewers.process.status, 'PASS');
    assert.equal(savedPartial.iterations[0].reviewers.safety.status, 'PASS');
    assert.equal(savedPartial.iterations[0].reviewers.completion.status, 'FAIL');

    // 4) User cancellation over real HTTP SSE aborts backend pipeline
    scenario = 'hang-for-cancel';
    backendAborted = false;
    const pCancel = executeEvaluationRun(h.ctx, baseParams);
    await new Promise((r) => setTimeout(r, 30));
    cancelEvaluationRun(h.ctx);
    await pCancel;
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(h.getState().stage, 'IDLE');
    assert.equal(h.getState().isRunning, false);
    assert.equal(backendAborted, true);

    // 5) Consecutive run after failure/cancellation succeeds cleanly
    scenario = 'retry-recover';
    primaryCalls = 10; // skip injected failures
    await executeEvaluationRun(h.ctx, baseParams);
    assert.equal(h.getState().stage, 'COMPLETED');
    assert.equal(h.getState().error, null);
    assert.equal(h.getState().runs[0].status, 'APPROVED');
  } finally {
    await srv.close();
  }
});
