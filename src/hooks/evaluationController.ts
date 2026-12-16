import type {
  ApprovalGatePolicy,
  ExecutionEvent,
  ExecutionStage,
  IterationRecord,
  PrimaryAgentOutput,
  ReviewerEvaluation,
  ReviewerId,
  RunRecord,
  StreamEvent,
} from '../shared/types.ts';
import { createSseStreamParser } from './sseParser.ts';

export interface LiveIterationDraft {
  iterationNumber: number;
  primaryAgent?: PrimaryAgentOutput;
  reviewers: Partial<Record<ReviewerId, ReviewerEvaluation>>;
  reviewersInFlight: Record<ReviewerId, boolean>;
  aggregatedFeedback?: IterationRecord['aggregatedFeedback'];
  approvalGate?: IterationRecord['approvalGate'];
}

export interface ExecutionRequestParams {
  task: string;
  scenarioId: RunRecord['scenarioId'];
  scenarioLabel: string;
  initialDraftMode: 'standard' | 'unverified-notes-pass';
  policy: ApprovalGatePolicy;
  demoAccessToken?: string;
}

export interface LiveRunMeta {
  runId: string;
  task: string;
  scenarioLabel: string;
  policy: ApprovalGatePolicy;
  startedAt: string;
}

export interface RunnerStateSnapshot {
  runs: RunRecord[];
  selectedRunId: string | null;
  viewSource: 'live' | 'history';
  isRunning: boolean;
  stage: ExecutionStage;
  stageMessage: string;
  currentIterationNum: number;
  selectedIterationIdx: number;
  liveIterations: LiveIterationDraft[];
  liveTimeline: ExecutionEvent[];
  liveMeta: LiveRunMeta | null;
  error: string | null;
  historyError?: string | null;
}

export interface RunnerControllerContext {
  getActiveToken(): number;
  nextToken(): number;
  getAbortController(): AbortController | null;
  setAbortController(controller: AbortController | null): void;
  updateState(updater: (prev: RunnerStateSnapshot) => RunnerStateSnapshot): void;
  persistRuns(runs: RunRecord[]): void;
  fetchImpl: typeof fetch;
}

function emptyIterationDraft(iterationNumber: number): LiveIterationDraft {
  return {
    iterationNumber,
    reviewers: {},
    reviewersInFlight: {
      answer: false,
      process: false,
      completion: false,
      safety: false,
    },
  };
}

export function applyStreamEvent(
  prev: RunnerStateSnapshot,
  event: StreamEvent,
): RunnerStateSnapshot {
  switch (event.type) {
    case 'run_started':
      return {
        ...prev,
        liveMeta: {
          runId: event.runId,
          task: event.task,
          scenarioLabel: event.scenarioLabel,
          policy: event.policy,
          startedAt: event.startedAt,
        },
      };

    case 'stage_change': {
      const exists = prev.liveIterations.some((it) => it.iterationNumber === event.iteration);
      const nextIterations = exists
        ? prev.liveIterations
        : [...prev.liveIterations, emptyIterationDraft(event.iteration)];
      return {
        ...prev,
        stage: event.stage,
        stageMessage: event.message,
        currentIterationNum: event.iteration,
        liveIterations: nextIterations,
        selectedIterationIdx: Math.max(0, event.iteration - 1),
      };
    }

    case 'timeline_event':
      return {
        ...prev,
        liveTimeline: [...prev.liveTimeline, event.event],
      };

    case 'primary_agent_complete':
      return {
        ...prev,
        liveIterations: prev.liveIterations.map((it) =>
          it.iterationNumber === event.iteration ? { ...it, primaryAgent: event.output } : it,
        ),
      };

    case 'reviewer_started':
      return {
        ...prev,
        liveIterations: prev.liveIterations.map((it) =>
          it.iterationNumber === event.iteration
            ? {
                ...it,
                reviewersInFlight: {
                  ...it.reviewersInFlight,
                  [event.reviewerId]: true,
                },
              }
            : it,
        ),
      };

    case 'reviewer_complete':
      return {
        ...prev,
        liveIterations: prev.liveIterations.map((it) =>
          it.iterationNumber === event.iteration
            ? {
                ...it,
                reviewers: {
                  ...it.reviewers,
                  [event.evaluation.reviewerId]: event.evaluation,
                },
                reviewersInFlight: {
                  ...it.reviewersInFlight,
                  [event.evaluation.reviewerId]: false,
                },
              }
            : it,
        ),
      };

    case 'aggregation_complete':
      return {
        ...prev,
        liveIterations: prev.liveIterations.map((it) =>
          it.iterationNumber === event.iteration
            ? { ...it, aggregatedFeedback: event.report }
            : it,
        ),
      };

    case 'approval_gate_complete':
      return {
        ...prev,
        liveIterations: prev.liveIterations.map((it) =>
          it.iterationNumber === event.iteration
            ? { ...it, approvalGate: event.decision }
            : it,
        ),
      };

    case 'run_complete': {
      const nextRuns = [event.run, ...prev.runs.filter((r) => r.id !== event.run.id)];
      const hasRunError = Boolean(event.run.errorMessage);
      return {
        ...prev,
        runs: nextRuns,
        selectedRunId: event.run.id,
        viewSource: 'history',
        selectedIterationIdx: Math.max(0, event.run.iterations.length - 1),
        stage: hasRunError ? 'FAILED' : 'COMPLETED',
        stageMessage: hasRunError ? event.run.errorMessage! : prev.stageMessage,
        error: hasRunError ? event.run.errorMessage! : prev.error,
        isRunning: false,
      };
    }

    case 'run_error':
      return {
        ...prev,
        error: event.error,
        stage: 'FAILED',
        stageMessage: event.error,
        isRunning: false,
      };
  }
}

export function cancelEvaluationRun(ctx: RunnerControllerContext): void {
  ctx.nextToken();
  const prevController = ctx.getAbortController();
  if (prevController) {
    prevController.abort();
    ctx.setAbortController(null);
  }
  ctx.updateState((prev) => ({
    ...prev,
    isRunning: false,
    stage: 'IDLE',
    stageMessage: 'Execution cancelled by user.',
    viewSource: 'live',
  }));
}

export function isWalkthroughRevisionStepDone(params: {
  activeIterations: LiveIterationDraft[];
}): boolean {
  const latest = params.activeIterations[params.activeIterations.length - 1];
  const gate = latest?.approvalGate;
  if (!gate) return false;
  return (
    gate.decision === 'APPROVED' ||
    (gate.decision === 'REJECTED' && gate.allowRevision === false)
  );
}

export async function clearEvaluationHistory(
  ctx: RunnerControllerContext,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const response = await ctx.fetchImpl('/api/runs', { method: 'DELETE' });
    if (!response.ok) {
      let serverDetail = '';
      try {
        const body = (await response.json()) as { error?: unknown };
        if (typeof body?.error === 'string' && body.error.trim().length > 0) {
          serverDetail = body.error.trim();
        }
      } catch {
        // Ignore non-JSON error body
      }

      let message: string;
      if (response.status === 401) {
        message = serverDetail
          ? `Server rejected history deletion (HTTP 401): ${serverDetail} Local history was kept to match the server.`
          : 'Server rejected history deletion (HTTP 401): Admin authorization is required. Local history was kept to match the server.';
      } else if (response.status === 403) {
        message = serverDetail
          ? `History deletion forbidden (HTTP 403): ${serverDetail} Local history was kept to match the server.`
          : 'History deletion forbidden (HTTP 403): Remote or cross-origin history clearing is disabled. Local history was kept to match the server.';
      } else {
        message = serverDetail
          ? `Failed to clear server history (HTTP ${response.status}): ${serverDetail} Local history was kept.`
          : `Failed to clear server history (HTTP ${response.status}). Local history was kept to match the server.`;
      }

      ctx.updateState((prev) => ({
        ...prev,
        historyError: message,
      }));
      return { ok: false, error: message };
    }
  } catch (err) {
    const detail = err instanceof Error && err.message ? err.message : 'Network error';
    const message = `Failed to reach the server to clear history (${detail}). Local history was kept to stay consistent with the server.`;
    ctx.updateState((prev) => ({
      ...prev,
      historyError: message,
    }));
    return { ok: false, error: message };
  }

  ctx.persistRuns([]);
  ctx.updateState((prev) => ({
    ...prev,
    runs: [],
    selectedRunId: null,
    viewSource: 'live',
    liveIterations: prev.isRunning ? prev.liveIterations : [],
    liveTimeline: prev.isRunning ? prev.liveTimeline : [],
    liveMeta: prev.isRunning ? prev.liveMeta : null,
    error: null,
    historyError: null,
    stage: prev.isRunning ? prev.stage : 'IDLE',
    stageMessage: prev.isRunning
      ? prev.stageMessage
      : 'History cleared. Ready for a new evaluation run.',
  }));
  return { ok: true };
}

export async function executeEvaluationRun(
  ctx: RunnerControllerContext,
  params: ExecutionRequestParams,
): Promise<void> {
  const prevController = ctx.getAbortController();
  const runToken = ctx.nextToken();
  if (prevController) {
    prevController.abort();
  }

  const controller = new AbortController();
  ctx.setAbortController(controller);

  const isCurrent = () => ctx.getActiveToken() === runToken;

  ctx.updateState((prev) => ({
    ...prev,
    selectedRunId: null,
    viewSource: 'live',
    isRunning: true,
    error: null,
    historyError: null,
    stage: 'PRIMARY_AGENT',
    stageMessage: 'Connecting to server-side Gemini evaluation pipeline...',
    currentIterationNum: 1,
    selectedIterationIdx: 0,
    liveIterations: [emptyIterationDraft(1)],
    liveTimeline: [],
    liveMeta: {
      runId: 'pending',
      task: params.task,
      scenarioLabel: params.scenarioLabel,
      policy: params.policy,
      startedAt: new Date().toISOString(),
    },
  }));

  let terminalReceived: 'run_complete' | 'run_error' | null = null;
  let malformedCount = 0;

  try {
    const { demoAccessToken, ...requestBody } = params;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const trimmedDemoToken = demoAccessToken?.trim();
    if (trimmedDemoToken) {
      headers['x-demo-token'] = trimmedDemoToken;
    }
    const response = await ctx.fetchImpl('/api/execute/stream', {
      method: 'POST',
      headers,
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });

    if (!isCurrent()) return;

    if (!response.ok) {
      let message = `Request failed with status ${response.status}`;
      try {
        const errJson = (await response.json()) as { error?: string };
        if (errJson.error) message = errJson.error;
      } catch {
        // Keep HTTP status message
      }
      throw new Error(message);
    }

    if (!response.body) {
      throw new Error('Streaming response body is unavailable.');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    const parser = createSseStreamParser({
      onEvent(event) {
        if (!isCurrent()) return;
        if (event.type === 'run_complete') {
          terminalReceived = 'run_complete';
        } else if (event.type === 'run_error') {
          terminalReceived = 'run_error';
        }
        ctx.updateState((prev) => {
          const next = applyStreamEvent(prev, event);
          if (event.type === 'run_complete') {
            ctx.persistRuns(next.runs);
          }
          return next;
        });
      },
      onMalformed() {
        malformedCount += 1;
      },
    });

    while (true) {
      if (!isCurrent() || controller.signal.aborted) {
        void reader.cancel().catch(() => {});
        break;
      }
      const { value, done } = await reader.read();
      if (!isCurrent() || controller.signal.aborted) {
        void reader.cancel().catch(() => {});
        break;
      }
      if (done) {
        const tail = decoder.decode();
        if (tail) parser.push(tail);
        break;
      }
      parser.push(decoder.decode(value, { stream: true }));
    }

    if (!isCurrent() || controller.signal.aborted) return;

    parser.finish();

    if (!terminalReceived) {
      const reason =
        malformedCount > 0
          ? 'Stream ended unexpectedly after receiving malformed event data.'
          : 'Stream connection terminated unexpectedly before evaluation completed.';
      ctx.updateState((prev) => ({
        ...prev,
        error: reason,
        stage: 'FAILED',
        stageMessage: reason,
        isRunning: false,
      }));
    }
  } catch (err) {
    if (!isCurrent()) return;
    if (
      controller.signal.aborted ||
      (err instanceof Error && err.name === 'AbortError')
    ) {
      return;
    }
    const message = err instanceof Error ? err.message : 'Unexpected network error.';
    ctx.updateState((prev) => ({
      ...prev,
      error: message,
      stage: 'FAILED',
      stageMessage: message,
      isRunning: false,
    }));
  } finally {
    if (ctx.getAbortController() === controller) {
      ctx.setAbortController(null);
    }
    if (isCurrent()) {
      ctx.updateState((prev) =>
        prev.isRunning ? { ...prev, isRunning: false } : prev,
      );
    }
  }
}
