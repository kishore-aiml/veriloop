import test from 'node:test';
import assert from 'node:assert/strict';
import { createSseStreamParser, parseSseFrame } from './sseParser.ts';
import {
  cancelEvaluationRun,
  clearEvaluationHistory,
  executeEvaluationRun,
  isWalkthroughRevisionStepDone,
  type ExecutionRequestParams,
  type LiveIterationDraft,
  type RunnerControllerContext,
  type RunnerStateSnapshot,
} from './evaluationController.ts';
import { DEFAULT_APPROVAL_POLICY } from '../shared/scenarios.ts';
import type { RunRecord, StreamEvent } from '../shared/types.ts';

function makeInitialSnapshot(runs: RunRecord[] = []): RunnerStateSnapshot {
  const first = runs[0] ?? null;
  return {
    runs,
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
    historyError: null,
  };
}

function makeHarness(fetchImpl: typeof fetch, initialRuns: RunRecord[] = []) {
  let state = makeInitialSnapshot(initialRuns);
  let activeToken = 0;
  let abortController: AbortController | null = null;
  const persisted: RunRecord[][] = [];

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
    persistRuns: (runs) => {
      persisted.push(runs);
    },
    fetchImpl,
  };

  return {
    ctx,
    getState: () => state,
    getAbortController: () => abortController,
    getPersisted: () => persisted,
  };
}

const sampleParams: ExecutionRequestParams = {
  task: 'Explain PostgreSQL MVCC visibility and AUTOVACUUM.',
  scenarioId: 'custom',
  scenarioLabel: 'Custom Task',
  initialDraftMode: 'standard',
  policy: { ...DEFAULT_APPROVAL_POLICY },
};

function makeSseResponse(chunks: string[], delayBetweenMs = 0): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      for (const chunk of chunks) {
        if (delayBetweenMs > 0) {
          await new Promise((r) => setTimeout(r, delayBetweenMs));
        }
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

function makeCompletedRun(id: string, overrides: Partial<RunRecord> = {}): RunRecord {
  const now = '2026-12-14T00:00:00.000Z';
  return {
    id,
    task: sampleParams.task,
    scenarioId: 'custom',
    scenarioLabel: 'Custom Task',
    policy: { ...DEFAULT_APPROVAL_POLICY },
    startedAt: now,
    completedAt: now,
    status: 'APPROVED',
    finalDecision: 'APPROVED',
    safetyBlocked: false,
    totalRevisions: 0,
    iterations: [],
    timeline: [],
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// SSE Parser Tests
// ---------------------------------------------------------------------------

test('SSE parser handles partial chunks, split delimiters, and multiple events in one chunk', () => {
  const events: StreamEvent[] = [];
  const malformed: string[] = [];
  const parser = createSseStreamParser({
    onEvent: (e) => events.push(e),
    onMalformed: (raw) => malformed.push(raw),
  });

  // Chunk 1: partial JSON
  parser.push('data: {"type":"stage_change","stage":"PRIMARY_');
  assert.equal(events.length, 0);

  // Chunk 2: finishes event 1 AND includes complete event 2 in the same chunk
  parser.push(
    'AGENT","iteration":1,"message":"Working"}\n\n' +
      ': keep-alive\n\n' +
      'data: {"type":"run_error","error":"Quota hit"}\n\n',
  );
  parser.finish();

  assert.equal(malformed.length, 0);
  assert.equal(events.length, 2);
  assert.equal(events[0].type, 'stage_change');
  assert.equal(events[1].type, 'run_error');
});

test('SSE parser handles CRLF line endings including split \\r\\n\\r\\n boundaries', () => {
  const events: StreamEvent[] = [];
  const parser = createSseStreamParser({ onEvent: (e) => events.push(e) });

  // Split right inside \r\n\r\n
  parser.push('data: {"type":"stage_change","stage":"REVIEWERS","iteration":1,"message":"A"}\r');
  assert.equal(events.length, 0);
  parser.push('\n\r\ndata: {"type":"run_error","error":"B"}\r\n\r\n');
  parser.finish();

  assert.equal(events.length, 2);
  assert.equal(events[0].type, 'stage_change');
  assert.equal(events[1].type, 'run_error');
});

test('SSE parser flushes final buffered event when stream ends without a trailing blank line', () => {
  const events: StreamEvent[] = [];
  const parser = createSseStreamParser({ onEvent: (e) => events.push(e) });

  parser.push('data: {"type":"run_error","error":"Final un-terminated frame"}');
  assert.equal(events.length, 0);

  parser.finish();
  assert.equal(events.length, 1);
  assert.deepEqual(events[0], { type: 'run_error', error: 'Final un-terminated frame' });
});

test('SSE parser reports malformed JSON events without breaking subsequent valid events', () => {
  const events: StreamEvent[] = [];
  const malformed: string[] = [];
  const parser = createSseStreamParser({
    onEvent: (e) => events.push(e),
    onMalformed: (raw) => malformed.push(raw),
  });

  parser.push('data: {broken json\n\ndata: {"type":"stage_change","stage":"COMPLETED","iteration":1,"message":"Done"}\n\n');
  parser.finish();

  assert.equal(malformed.length, 1);
  assert.equal(malformed[0], '{broken json');
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'stage_change');
  assert.equal(parseSseFrame(': keep-alive').kind, 'ignore');
});

// ---------------------------------------------------------------------------
// Runner Lifecycle, Race Conditions & Failure Display State Tests
// ---------------------------------------------------------------------------

test('Runner: overlapping startRun aborts older run and prevents stale finally/errors from corrupting newer run', async () => {
  let rejectFirstRead!: (err: Error) => void;
  let callNum = 0;

  const fetchMock: typeof fetch = async (_url, init) => {
    callNum += 1;
    if (callNum === 1) {
      // Run 1 hangs on stream read, then rejects LATE after abort (simulating delayed cleanup)
      const stream = new ReadableStream<Uint8Array>({
        pull() {
          return new Promise((_resolve, reject) => {
            rejectFirstRead = reject;
          });
        },
      });
      assert.ok(init?.signal);
      return new Response(stream, { status: 200 });
    }
    // Run 2 emits a delayed completion event
    const run2 = makeCompletedRun('run_2');
    return makeSseResponse([
      `data: ${JSON.stringify({ type: 'stage_change', stage: 'PRIMARY_AGENT', iteration: 1, message: 'Run 2 active' })}\n\n`,
      `data: ${JSON.stringify({ type: 'run_complete', run: run2 })}\n\n`,
    ], 15);
  };

  const { ctx, getState, getAbortController } = makeHarness(fetchMock);

  const p1 = executeEvaluationRun(ctx, sampleParams);
  await new Promise((r) => setTimeout(r, 10));
  const controller1 = getAbortController();
  assert.ok(controller1);

  // Start Run 2 while Run 1 is still active
  const p2 = executeEvaluationRun(ctx, { ...sampleParams, task: 'Second task prompt' });
  assert.equal(controller1.signal.aborted, true, 'Run 1 controller must be aborted when Run 2 starts');
  const controller2 = getAbortController();
  assert.notEqual(controller2, controller1);
  assert.equal(getState().isRunning, true);

  // Trigger late failure in Run 1 while Run 2 is actively streaming
  rejectFirstRead(new Error('Stale Run 1 late socket error'));
  await p1;

  // Run 2 MUST still own isRunning and AbortController
  assert.equal(getState().isRunning, true);
  assert.equal(getState().error, null);
  assert.equal(getAbortController(), controller2);

  await p2;
  assert.equal(getState().isRunning, false);
  assert.equal(getState().stage, 'COMPLETED');
  assert.equal(getState().selectedRunId, 'run_2');
  assert.equal(getAbortController(), null);
});

test('Runner: cancelRun cancels current execution without affecting a subsequent run', async () => {
  let callNum = 0;
  const fetchMock: typeof fetch = async (_url, init) => {
    callNum += 1;
    if (callNum === 1) {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('Aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    }
    return makeSseResponse([
      `data: ${JSON.stringify({ type: 'run_complete', run: makeCompletedRun('run_after_cancel') })}\n\n`,
    ]);
  };

  const { ctx, getState } = makeHarness(fetchMock);
  const p1 = executeEvaluationRun(ctx, sampleParams);
  cancelEvaluationRun(ctx);
  await p1;

  assert.equal(getState().isRunning, false);
  assert.equal(getState().stage, 'IDLE');

  await executeEvaluationRun(ctx, sampleParams);
  assert.equal(getState().stage, 'COMPLETED');
  assert.equal(getState().selectedRunId, 'run_after_cancel');
});

test('Runner: unexpected stream termination without terminal event fails loudly and never marks COMPLETED', async () => {
  const previousRun = makeCompletedRun('run_prev_ok');
  const fetchMock: typeof fetch = async () =>
    makeSseResponse([
      `data: ${JSON.stringify({ type: 'stage_change', stage: 'REVIEWERS', iteration: 1, message: 'Reviewing' })}\n\n`,
      // Stream closes abruptly with NO run_complete or run_error
    ]);

  const { ctx, getState } = makeHarness(fetchMock, [previousRun]);
  await executeEvaluationRun(ctx, sampleParams);

  const s = getState();
  assert.equal(s.isRunning, false);
  assert.equal(s.stage, 'FAILED');
  assert.ok(s.error?.includes('terminated unexpectedly'));
  // Must NOT snap back to the old successful run!
  assert.equal(s.selectedRunId, null);
  assert.equal(s.viewSource, 'live');
});

test('Runner: network error clears previous selectedRunId and displays FAILED state', async () => {
  const previousRun = makeCompletedRun('run_prev_ok');
  const fetchMock: typeof fetch = async () => {
    throw new Error('Network offline');
  };

  const { ctx, getState } = makeHarness(fetchMock, [previousRun]);
  await executeEvaluationRun(ctx, sampleParams);

  const s = getState();
  assert.equal(s.isRunning, false);
  assert.equal(s.stage, 'FAILED');
  assert.equal(s.error, 'Network offline');
  assert.equal(s.selectedRunId, null);
  assert.equal(s.viewSource, 'live');
});

test('Runner: partial reviewer failure (run_complete with errorMessage + run_error) stays FAILED while preserving failed run', async () => {
  const failedRun = makeCompletedRun('run_partial_fail', {
    status: 'REJECTED',
    finalDecision: 'REJECTED',
    errorMessage: 'Reviewer failure on Iteration 1 (Process Reviewer: HTTP 400).',
  });

  const fetchMock: typeof fetch = async () =>
    makeSseResponse([
      `data: ${JSON.stringify({ type: 'run_complete', run: failedRun })}\n\n`,
      `data: ${JSON.stringify({ type: 'run_error', error: failedRun.errorMessage! })}\n\n`,
    ]);

  const { ctx, getState } = makeHarness(fetchMock);
  await executeEvaluationRun(ctx, sampleParams);

  const s = getState();
  assert.equal(s.isRunning, false);
  assert.equal(s.stage, 'FAILED');
  assert.equal(s.selectedRunId, 'run_partial_fail');
  assert.equal(s.error, failedRun.errorMessage);
});

test('Runner: final buffered run_complete without trailing blank line is delivered cleanly', async () => {
  const run = makeCompletedRun('run_no_trailing_blank');
  const fetchMock: typeof fetch = async () =>
    makeSseResponse([
      `data: ${JSON.stringify({ type: 'run_complete', run })}`,
    ]);

  const { ctx, getState } = makeHarness(fetchMock);
  await executeEvaluationRun(ctx, sampleParams);

  assert.equal(getState().stage, 'COMPLETED');
  assert.equal(getState().selectedRunId, 'run_no_trailing_blank');
  assert.equal(getState().error, null);
});

test('Phase 5B (Clear History): successful DELETE clears runs, persistence, selection, and historyError', async () => {
  const existingRun = makeCompletedRun('run_existing_ok');
  const deleteMethods: string[] = [];
  const fetchMock: typeof fetch = async (_url, init) => {
    deleteMethods.push(init?.method ?? 'GET');
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const { ctx, getState, getPersisted } = makeHarness(fetchMock, [existingRun]);
  const res = await clearEvaluationHistory(ctx);

  assert.equal(res.ok, true);
  assert.deepEqual(deleteMethods, ['DELETE']);
  assert.equal(getState().runs.length, 0);
  assert.equal(getState().selectedRunId, null);
  assert.equal(getState().historyError, null);
  assert.equal(getState().stage, 'IDLE');
  const persisted = getPersisted();
  assert.deepEqual(persisted[persisted.length - 1], []);
});

test('Phase 5B (Clear History): HTTP 401 preserves local runs, storage, and reports authorization error', async () => {
  const existingRun = makeCompletedRun('run_keep_401');
  const fetchMock: typeof fetch = async () =>
    new Response(
      JSON.stringify({ error: 'Unauthorized: valid admin token required to clear history.' }),
      { status: 401, headers: { 'Content-Type': 'application/json' } },
    );

  const { ctx, getState, getPersisted } = makeHarness(fetchMock, [existingRun]);
  const res = await clearEvaluationHistory(ctx);

  assert.equal(res.ok, false);
  assert.equal(getPersisted().length, 0);
  assert.equal(getState().runs.length, 1);
  assert.equal(getState().runs[0].id, 'run_keep_401');
  assert.equal(getState().selectedRunId, 'run_keep_401');
  assert.equal(getState().stage, 'COMPLETED');
  assert.match(getState().historyError ?? '', /HTTP 401/i);
  assert.match(getState().historyError ?? '', /admin token/i);
});

test('Phase 5B (Clear History): HTTP 403 preserves local runs, storage, and reports forbidden error', async () => {
  const existingRun = makeCompletedRun('run_keep_403');
  const fetchMock: typeof fetch = async () =>
    new Response(
      JSON.stringify({ error: 'History deletion from non-local clients requires VERILOOP_ADMIN_TOKEN.' }),
      { status: 403, headers: { 'Content-Type': 'application/json' } },
    );

  const { ctx, getState, getPersisted } = makeHarness(fetchMock, [existingRun]);
  const res = await clearEvaluationHistory(ctx);

  assert.equal(res.ok, false);
  assert.equal(getPersisted().length, 0);
  assert.equal(getState().runs.length, 1);
  assert.equal(getState().selectedRunId, 'run_keep_403');
  assert.equal(getState().stage, 'COMPLETED');
  assert.match(getState().historyError ?? '', /HTTP 403/i);
  assert.match(getState().historyError ?? '', /VERILOOP_ADMIN_TOKEN/i);
});

test('Phase 5B (Clear History): network failure keeps local state intact and does not wipe persistence', async () => {
  const existingRun = makeCompletedRun('run_keep_net');
  const fetchMock: typeof fetch = async () => {
    throw new Error('ECONNREFUSED');
  };

  const { ctx, getState, getPersisted } = makeHarness(fetchMock, [existingRun]);
  const res = await clearEvaluationHistory(ctx);

  assert.equal(res.ok, false);
  assert.equal(getPersisted().length, 0);
  assert.equal(getState().runs.length, 1);
  assert.equal(getState().selectedRunId, 'run_keep_net');
  assert.equal(getState().viewSource, 'history');
  assert.equal(getState().stage, 'COMPLETED');
  assert.match(getState().historyError ?? '', /ECONNREFUSED/);
});

test('Phase 5B (Evaluator Walkthrough Step 6): handles approval, terminal safety block, revision completion, and active incomplete revisions accurately', () => {
  const makeGateDraft = (
    iterationNumber: number,
    decision?: 'APPROVED' | 'REVISION_REQUIRED' | 'REJECTED',
    allowRevision = false,
  ): LiveIterationDraft => ({
    iterationNumber,
    reviewers: {},
    reviewersInFlight: { answer: false, process: false, completion: false, safety: false },
    ...(decision
      ? {
          approvalGate: {
            decision,
            safetyBlocked: decision === 'REJECTED' && !allowRevision,
            allowRevision,
            remainingRevisions: decision === 'APPROVED' ? 1 : allowRevision ? 1 : 0,
            explanation: 'Gate decision.',
            criteriaChecks: [],
            executionSource: 'APPLICATION_LOGIC',
            decidedAt: new Date().toISOString(),
          },
        }
      : {}),
  });

  // First-pass approval
  assert.equal(
    isWalkthroughRevisionStepDone({ activeIterations: [makeGateDraft(1, 'APPROVED', false)] }),
    true,
  );

  // Terminal safety block (REJECTED, allowRevision=false)
  assert.equal(
    isWalkthroughRevisionStepDone({ activeIterations: [makeGateDraft(1, 'REJECTED', false)] }),
    true,
  );

  // Revision requested on Iter 1, Iter 2 actively running without gate yet -> NOT done prematurely
  assert.equal(
    isWalkthroughRevisionStepDone({
      activeIterations: [makeGateDraft(1, 'REVISION_REQUIRED', true), makeGateDraft(2)],
    }),
    false,
  );

  // Completed revision cycle (Iter 2 APPROVED) -> done
  assert.equal(
    isWalkthroughRevisionStepDone({
      activeIterations: [makeGateDraft(1, 'REVISION_REQUIRED', true), makeGateDraft(2, 'APPROVED', false)],
    }),
    true,
  );

  // Empty iterations -> false
  assert.equal(isWalkthroughRevisionStepDone({ activeIterations: [] }), false);
});
