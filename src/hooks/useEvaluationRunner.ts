import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AggregatedFeedback,
  ApprovalGateDecision,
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

const STORAGE_KEY = 'veriloop_run_history_v1';

export interface LiveIterationDraft {
  iterationNumber: number;
  primaryAgent?: PrimaryAgentOutput;
  reviewers: Partial<Record<ReviewerId, ReviewerEvaluation>>;
  reviewersInFlight: Record<ReviewerId, boolean>;
  aggregatedFeedback?: AggregatedFeedback;
  approvalGate?: ApprovalGateDecision;
}

export interface ExecutionRequestParams {
  task: string;
  scenarioId: RunRecord['scenarioId'];
  scenarioLabel: string;
  initialDraftMode: 'standard' | 'unverified-notes-pass';
  policy: ApprovalGatePolicy;
}

export interface ServerHealth {
  ok: boolean;
  model: string;
  apiKeyConfigured: boolean;
}

function loadStoredRuns(): RunRecord[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RunRecord[]) : [];
  } catch {
    return [];
  }
}

function saveStoredRuns(runs: RunRecord[]) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(runs.slice(0, 30)));
  } catch {
    // Ignore storage quota issues
  }
}

export function useEvaluationRunner() {
  const [runs, setRuns] = useState<RunRecord[]>(() => loadStoredRuns());
  const [selectedRunId, setSelectedRunId] = useState<string | null>(() => {
    const stored = loadStoredRuns();
    return stored[0]?.id ?? null;
  });
  const [isRunning, setIsRunning] = useState(false);
  const [stage, setStage] = useState<ExecutionStage>('IDLE');
  const [stageMessage, setStageMessage] = useState('Ready to execute an evaluation task.');
  const [currentIterationNum, setCurrentIterationNum] = useState(1);
  const [selectedIterationIdx, setSelectedIterationIdx] = useState(0);
  const [liveIterations, setLiveIterations] = useState<LiveIterationDraft[]>([]);
  const [liveTimeline, setLiveTimeline] = useState<ExecutionEvent[]>([]);
  const [liveMeta, setLiveMeta] = useState<{
    runId: string;
    task: string;
    scenarioLabel: string;
    policy: ApprovalGatePolicy;
    startedAt: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [health, setHealth] = useState<ServerHealth | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data) {
          setHealth(data as ServerHealth);
        }
      })
      .catch(() => {
        // Health endpoint unavailable
      });

    fetch('/api/runs')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { runs?: RunRecord[] } | null) => {
        if (!active || !data?.runs || data.runs.length === 0) return;
        setRuns((prev) => {
          const map = new Map<string, RunRecord>();
          for (const item of [...data.runs!, ...prev]) {
            if (!map.has(item.id)) map.set(item.id, item);
          }
          const merged = Array.from(map.values()).sort((a, b) =>
            b.startedAt.localeCompare(a.startedAt),
          );
          saveStoredRuns(merged);
          return merged;
        });
      })
      .catch(() => {
        // Ignore initial sync failure
      });

    return () => {
      active = false;
    };
  }, []);

  const cancelRun = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setIsRunning(false);
    setStage('IDLE');
    setStageMessage('Execution cancelled by user.');
  }, []);

  const startRun = useCallback(async (params: ExecutionRequestParams) => {
    if (abortRef.current) {
      abortRef.current.abort();
    }

    const controller = new AbortController();
    abortRef.current = controller;

    setIsRunning(true);
    setError(null);
    setStage('PRIMARY_AGENT');
    setStageMessage('Connecting to server-side Gemini evaluation pipeline...');
    setCurrentIterationNum(1);
    setSelectedIterationIdx(0);
    setLiveIterations([
      {
        iterationNumber: 1,
        reviewers: {},
        reviewersInFlight: {
          answer: false,
          process: false,
          completion: false,
          safety: false,
        },
      },
    ]);
    setLiveTimeline([]);
    setLiveMeta({
      runId: 'pending',
      task: params.task,
      scenarioLabel: params.scenarioLabel,
      policy: params.policy,
      startedAt: new Date().toISOString(),
    });

    try {
      const response = await fetch('/api/execute/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
        signal: controller.signal,
      });

      if (!response.ok) {
        let message = `Request failed with status ${response.status}`;
        try {
          const errJson = (await response.json()) as { error?: string };
          if (errJson.error) message = errJson.error;
        } catch {
          // Keep status message
        }
        throw new Error(message);
      }

      if (!response.body) {
        throw new Error('Streaming response body is unavailable.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      const handleStreamEvent = (event: StreamEvent) => {
        switch (event.type) {
          case 'run_started':
            setLiveMeta({
              runId: event.runId,
              task: event.task,
              scenarioLabel: event.scenarioLabel,
              policy: event.policy,
              startedAt: event.startedAt,
            });
            break;

          case 'stage_change':
            setStage(event.stage);
            setStageMessage(event.message);
            setCurrentIterationNum(event.iteration);
            setLiveIterations((prev) => {
              if (prev.some((it) => it.iterationNumber === event.iteration)) {
                return prev;
              }
              return [
                ...prev,
                {
                  iterationNumber: event.iteration,
                  reviewers: {},
                  reviewersInFlight: {
                    answer: false,
                    process: false,
                    completion: false,
                    safety: false,
                  },
                },
              ];
            });
            setSelectedIterationIdx(event.iteration - 1);
            break;

          case 'timeline_event':
            setLiveTimeline((prev) => [...prev, event.event]);
            break;

          case 'primary_agent_complete':
            setLiveIterations((prev) =>
              prev.map((it) =>
                it.iterationNumber === event.iteration
                  ? { ...it, primaryAgent: event.output }
                  : it,
              ),
            );
            break;

          case 'reviewer_started':
            setLiveIterations((prev) =>
              prev.map((it) =>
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
            );
            break;

          case 'reviewer_complete':
            setLiveIterations((prev) =>
              prev.map((it) =>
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
            );
            break;

          case 'aggregation_complete':
            setLiveIterations((prev) =>
              prev.map((it) =>
                it.iterationNumber === event.iteration
                  ? { ...it, aggregatedFeedback: event.report }
                  : it,
              ),
            );
            break;

          case 'approval_gate_complete':
            setLiveIterations((prev) =>
              prev.map((it) =>
                it.iterationNumber === event.iteration
                  ? { ...it, approvalGate: event.decision }
                  : it,
              ),
            );
            break;

          case 'run_complete':
            setRuns((prev) => {
              const next = [event.run, ...prev.filter((r) => r.id !== event.run.id)];
              saveStoredRuns(next);
              return next;
            });
            setSelectedRunId(event.run.id);
            setSelectedIterationIdx(Math.max(0, event.run.iterations.length - 1));
            setStage('COMPLETED');
            setIsRunning(false);
            break;

          case 'run_error':
            setError(event.error);
            setStage('FAILED');
            setStageMessage(event.error);
            setIsRunning(false);
            break;
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() ?? '';

        for (const frame of frames) {
          const dataLines = frame
            .split('\n')
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trim());
          if (dataLines.length === 0) continue;
          const payload = dataLines.join('\n');
          try {
            const parsed = JSON.parse(payload) as StreamEvent;
            handleStreamEvent(parsed);
          } catch {
            // Ignore malformed SSE chunk
          }
        }
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      const message = err instanceof Error ? err.message : 'Unexpected network error.';
      setError(message);
      setStage('FAILED');
      setStageMessage(message);
    } finally {
      setIsRunning(false);
      abortRef.current = null;
    }
  }, []);

  const selectRun = useCallback((runId: string) => {
    setSelectedRunId(runId);
    setError(null);
    const found = runs.find((r) => r.id === runId);
    if (found) {
      setSelectedIterationIdx(Math.max(0, found.iterations.length - 1));
    }
  }, [runs]);

  const clearHistory = useCallback(async () => {
    setRuns([]);
    setSelectedRunId(null);
    setLiveIterations([]);
    setLiveTimeline([]);
    setLiveMeta(null);
    setStage('IDLE');
    setStageMessage('History cleared. Ready for a new evaluation run.');
    saveStoredRuns([]);
    try {
      await fetch('/api/runs', { method: 'DELETE' });
    } catch {
      // Ignore network error on clear
    }
  }, []);

  const selectedRun: RunRecord | null = isRunning
    ? null
    : runs.find((r) => r.id === selectedRunId) ?? runs[0] ?? null;

  const activeIterations: LiveIterationDraft[] = isRunning
    ? liveIterations
    : selectedRun
      ? selectedRun.iterations.map((it: IterationRecord) => ({
          iterationNumber: it.iterationNumber,
          primaryAgent: it.primaryAgent,
          reviewers: it.reviewers,
          reviewersInFlight: {
            answer: false,
            process: false,
            completion: false,
            safety: false,
          },
          aggregatedFeedback: it.aggregatedFeedback,
          approvalGate: it.approvalGate,
        }))
      : liveIterations;

  const activeTimeline: ExecutionEvent[] = isRunning
    ? liveTimeline
    : selectedRun?.timeline ?? liveTimeline;

  const clampedIterIdx = Math.min(
    Math.max(0, selectedIterationIdx),
    Math.max(0, activeIterations.length - 1),
  );
  const currentIterationDraft = activeIterations[clampedIterIdx] ?? null;

  return {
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
    selectedIterationIdx: clampedIterIdx,
    setSelectedIterationIdx,
    activeTimeline,
    liveMeta,
    error,
    health,
    startRun,
    cancelRun,
    clearHistory,
  };
}
