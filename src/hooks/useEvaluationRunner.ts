import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ExecutionEvent,
  IterationRecord,
  RunRecord,
} from '../shared/types.ts';
import {
  cancelEvaluationRun,
  executeEvaluationRun,
  type ExecutionRequestParams,
  type LiveIterationDraft,
  type RunnerControllerContext,
  type RunnerStateSnapshot,
} from './evaluationController.ts';

export type { ExecutionRequestParams, LiveIterationDraft };

const STORAGE_KEY = 'veriloop_run_history_v1';

export type HealthStatus = 'loading' | 'ready' | 'unavailable';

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

function createInitialState(): RunnerStateSnapshot {
  const stored = loadStoredRuns();
  const initialSelected = stored[0] ?? null;
  return {
    runs: stored,
    selectedRunId: initialSelected?.id ?? null,
    viewSource: initialSelected ? 'history' : 'live',
    isRunning: false,
    stage: initialSelected ? (initialSelected.errorMessage ? 'FAILED' : 'COMPLETED') : 'IDLE',
    stageMessage: 'Ready to execute an evaluation task.',
    currentIterationNum: 1,
    selectedIterationIdx: initialSelected ? Math.max(0, initialSelected.iterations.length - 1) : 0,
    liveIterations: [],
    liveTimeline: [],
    liveMeta: null,
    error: initialSelected?.errorMessage ?? null,
  };
}

export function useEvaluationRunner() {
  const [state, setState] = useState<RunnerStateSnapshot>(createInitialState);
  const [health, setHealth] = useState<ServerHealth | null>(null);
  const [healthStatus, setHealthStatus] = useState<HealthStatus>('loading');

  const activeTokenRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const controllerCtxRef = useRef<RunnerControllerContext | null>(null);
  if (!controllerCtxRef.current) {
    controllerCtxRef.current = {
      getActiveToken: () => activeTokenRef.current,
      nextToken: () => {
        activeTokenRef.current += 1;
        return activeTokenRef.current;
      },
      getAbortController: () => abortRef.current,
      setAbortController: (controller) => {
        abortRef.current = controller;
      },
      updateState: (updater) => {
        setState(updater);
      },
      persistRuns: saveStoredRuns,
      fetchImpl: (input, init) => window.fetch(input, init),
    };
  }

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: unknown) => {
        if (!active) return;
        if (
          data &&
          typeof data === 'object' &&
          typeof (data as { apiKeyConfigured?: unknown }).apiKeyConfigured === 'boolean'
        ) {
          setHealth(data as ServerHealth);
          setHealthStatus('ready');
        } else {
          setHealth(null);
          setHealthStatus('unavailable');
        }
      })
      .catch(() => {
        if (!active) return;
        setHealth(null);
        setHealthStatus('unavailable');
      });

    fetch('/api/runs')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { runs?: RunRecord[] } | null) => {
        if (!active || !data?.runs || data.runs.length === 0) return;
        setState((prev) => {
          const map = new Map<string, RunRecord>();
          for (const item of [...data.runs!, ...prev.runs]) {
            if (!map.has(item.id)) map.set(item.id, item);
          }
          const merged = Array.from(map.values()).sort((a, b) =>
            b.startedAt.localeCompare(a.startedAt),
          );
          saveStoredRuns(merged);
          const nextSelectedId =
            prev.viewSource === 'history' && !prev.selectedRunId && merged[0]
              ? merged[0].id
              : prev.selectedRunId;
          return {
            ...prev,
            runs: merged,
            selectedRunId: nextSelectedId,
          };
        });
      })
      .catch(() => {
        // Ignore initial sync failure
      });

    return () => {
      active = false;
      activeTokenRef.current += 1;
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
    };
  }, []);

  const cancelRun = useCallback(() => {
    cancelEvaluationRun(controllerCtxRef.current!);
  }, []);

  const startRun = useCallback(async (params: ExecutionRequestParams) => {
    await executeEvaluationRun(controllerCtxRef.current!, params);
  }, []);

  const selectRun = useCallback((runId: string) => {
    setState((prev) => {
      const found = prev.runs.find((r) => r.id === runId);
      return {
        ...prev,
        selectedRunId: runId,
        viewSource: 'history',
        error: found?.errorMessage ?? null,
        stage: found ? (found.errorMessage ? 'FAILED' : 'COMPLETED') : prev.stage,
        selectedIterationIdx: found ? Math.max(0, found.iterations.length - 1) : prev.selectedIterationIdx,
      };
    });
  }, []);

  const setSelectedIterationIdx = useCallback((idx: number) => {
    setState((prev) => ({ ...prev, selectedIterationIdx: idx }));
  }, []);

  const clearHistory = useCallback(async () => {
    saveStoredRuns([]);
    setState((prev) => ({
      ...prev,
      runs: [],
      selectedRunId: null,
      viewSource: 'live',
      liveIterations: [],
      liveTimeline: [],
      liveMeta: null,
      error: null,
      stage: prev.isRunning ? prev.stage : 'IDLE',
      stageMessage: prev.isRunning
        ? prev.stageMessage
        : 'History cleared. Ready for a new evaluation run.',
    }));
    try {
      await fetch('/api/runs', { method: 'DELETE' });
    } catch {
      // Ignore network error on clear
    }
  }, []);

  const selectedRun: RunRecord | null =
    state.isRunning || state.viewSource === 'live'
      ? null
      : state.runs.find((r) => r.id === state.selectedRunId) ?? null;

  const activeIterations: LiveIterationDraft[] =
    state.isRunning || state.viewSource === 'live'
      ? state.liveIterations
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
        : state.liveIterations;

  const activeTimeline: ExecutionEvent[] =
    state.isRunning || state.viewSource === 'live'
      ? state.liveTimeline
      : selectedRun?.timeline ?? state.liveTimeline;

  const clampedIterIdx = Math.min(
    Math.max(0, state.selectedIterationIdx),
    Math.max(0, activeIterations.length - 1),
  );
  const currentIterationDraft = activeIterations[clampedIterIdx] ?? null;

  return {
    runs: state.runs,
    selectedRun,
    selectedRunId: state.selectedRunId,
    selectRun,
    isRunning: state.isRunning,
    stage: state.stage,
    stageMessage: state.stageMessage,
    currentIterationNum: state.currentIterationNum,
    activeIterations,
    currentIterationDraft,
    selectedIterationIdx: clampedIterIdx,
    setSelectedIterationIdx,
    activeTimeline,
    liveMeta: state.liveMeta,
    error: state.error,
    health,
    healthStatus,
    startRun,
    cancelRun,
    clearHistory,
  };
}
