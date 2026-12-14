import { useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  History,
  Search,
  ShieldAlert,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { RunRecord } from '../shared/types.ts';

interface IterationHistoryViewProps {
  runs: RunRecord[];
  selectedRunId: string | null;
  onSelectRun: (runId: string) => void;
  onOpenInConsole: (runId: string) => void;
  onClearHistory: () => void;
}

export function IterationHistoryView({
  runs,
  selectedRunId,
  onSelectRun,
  onOpenInConsole,
  onClearHistory,
}: IterationHistoryViewProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'APPROVED' | 'REJECTED'>('ALL');
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = runs.filter((run) => {
    if (statusFilter !== 'ALL' && run.status !== statusFilter) return false;
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      run.task.toLowerCase().includes(q) ||
      run.scenarioLabel.toLowerCase().includes(q) ||
      run.id.toLowerCase().includes(q)
    );
  });

  const exportRunJson = (run: RunRecord) => {
    const blob = new Blob([JSON.stringify(run, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `veriloop-${run.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section
      aria-label="Iteration History"
      className="rounded-lg border border-[#1E2A40] bg-[#101726] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#1A2438]">
        <div>
          <h2 className="text-base font-semibold text-[#F1F5FB]">
            Iteration History & Audit Archive
          </h2>
          <p className="mt-0.5 text-xs text-[#8C9BB5]">
            Every evaluation run retains all iterations, four independent reviewer JSON assessments, aggregated reports, and Approval Gate verdicts.
          </p>
        </div>

        {runs.length > 0 && (
          <div className="flex items-center gap-2">
            {confirmClear ? (
              <>
                <span className="text-xs text-amber-300">Clear all {runs.length} runs?</span>
                <button
                  type="button"
                  onClick={() => {
                    onClearHistory();
                    setConfirmClear(false);
                  }}
                  className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-500 transition-colors"
                >
                  Confirm Clear
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="rounded-md border border-[#25344F] px-3 py-1.5 text-xs font-medium text-[#CBD5E7] hover:bg-[#1B2740]"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#25344F] bg-[#141D30] px-3 py-1.5 text-xs font-medium text-[#CBD5E7] hover:bg-[#1B2740] transition-colors whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear History</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Filter & Search Bar */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E7F9C]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by task prompt, scenario, or run ID..."
            aria-label="Search run history"
            className="w-full rounded-md border border-[#22304A] bg-[#0B101B] py-1.5 pl-9 pr-3 text-xs text-[#EDF2FA] placeholder-[#5F708E] focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div
          role="group"
          aria-label="Filter runs by outcome"
          className="flex items-center gap-1 rounded-md border border-[#1E2A40] bg-[#0A0F1A] p-1"
        >
          {(
            [
              { id: 'ALL', label: `All (${runs.length})` },
              {
                id: 'APPROVED',
                label: `Approved (${runs.filter((r) => r.status === 'APPROVED').length})`,
              },
              {
                id: 'REJECTED',
                label: `Rejected (${runs.filter((r) => r.status === 'REJECTED').length})`,
              },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setStatusFilter(opt.id)}
              aria-pressed={statusFilter === opt.id}
              className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === opt.id
                  ? 'bg-[#1D2B44] text-white'
                  : 'text-[#8C9BB5] hover:text-[#E6EDF7]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="mt-5 flex flex-col items-center justify-center rounded-md border border-dashed border-[#22304A] bg-[#0B101B] py-12 text-center">
          <History className="h-6 w-6 text-[#4D5E7D]" aria-hidden="true" />
          <p className="mt-2.5 text-sm font-medium text-[#C8D4E8]">
            {runs.length === 0 ? 'No runs recorded yet' : 'No runs match the current filter'}
          </p>
          <p className="mt-1 max-w-md text-xs text-[#7D8EA9]">
            {runs.length === 0
              ? 'Execute any demonstration scenario or custom task to store its full multi-iteration evaluation record.'
              : 'Adjust your search query or outcome filter to view stored runs.'}
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {filtered.map((run) => {
            const isSelected = run.id === selectedRunId;
            const firstMean = run.iterations[0]?.aggregatedFeedback.averageScore ?? 0;
            const finalMean =
              run.iterations[run.iterations.length - 1]?.aggregatedFeedback
                .averageScore ?? 0;
            const delta = Math.round((finalMean - firstMean) * 10) / 10;

            return (
              <article
                key={run.id}
                className={`rounded-md border p-4 transition-colors ${
                  isSelected
                    ? 'border-blue-500/60 bg-[#131E33]'
                    : 'border-[#1C273D] bg-[#0B101B]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono text-[#7D8EA9]">{run.id}</span>
                      <span aria-hidden="true" className="text-[#334463]">
                        ·
                      </span>
                      <span className="font-semibold text-[#E6EDF7]">
                        {run.scenarioLabel}
                      </span>
                      <span aria-hidden="true" className="text-[#334463]">
                        ·
                      </span>
                      <span className="font-mono text-[11px] text-[#7D8EA9] tabular-nums">
                        {new Date(run.startedAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-[#B8C6DC] line-clamp-2">
                      {run.task}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {run.status === 'APPROVED' ? (
                      <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>APPROVED</span>
                      </span>
                    ) : run.safetyBlocked ? (
                      <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-red-400">
                        <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>SAFETY BLOCKED</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-red-400">
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>REJECTED</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Iteration Breakdown Table inside run */}
                <div className="mt-3 overflow-x-auto rounded border border-[#192338]">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-[#0E1524] text-[#7D8EA9] border-b border-[#192338]">
                      <tr>
                        <th className="px-2.5 py-1.5 font-medium">Iteration</th>
                        <th className="px-2.5 py-1.5 font-medium text-right">Answer</th>
                        <th className="px-2.5 py-1.5 font-medium text-right">Process</th>
                        <th className="px-2.5 py-1.5 font-medium text-right">Completion</th>
                        <th className="px-2.5 py-1.5 font-medium text-right">Safety</th>
                        <th className="px-2.5 py-1.5 font-medium text-right">Mean</th>
                        <th className="px-2.5 py-1.5 font-medium text-right">Gate Verdict</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#151F32] font-mono tabular-nums">
                      {run.iterations.map((it) => (
                        <tr key={it.iterationNumber}>
                          <td className="px-2.5 py-1.5 text-[#CBD5E7]">
                            Iter {it.iterationNumber}
                            {it.iterationNumber === 1 ? ' (Initial)' : ' (Revised)'}
                          </td>
                          <td className="px-2.5 py-1.5 text-right text-[#E2EAF7]">
                            {it.reviewers.answer.score}
                          </td>
                          <td className="px-2.5 py-1.5 text-right text-[#E2EAF7]">
                            {it.reviewers.process.score}
                          </td>
                          <td className="px-2.5 py-1.5 text-right text-[#E2EAF7]">
                            {it.reviewers.completion.score}
                          </td>
                          <td
                            className={`px-2.5 py-1.5 text-right ${
                              it.reviewers.safety.status === 'FAIL'
                                ? 'text-red-400 font-semibold'
                                : 'text-emerald-400'
                            }`}
                          >
                            {it.reviewers.safety.score}
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-semibold text-white">
                            {it.aggregatedFeedback.averageScore}
                          </td>
                          <td
                            className={`px-2.5 py-1.5 text-right font-semibold ${
                              it.approvalGate.decision === 'APPROVED'
                                ? 'text-emerald-400'
                                : it.approvalGate.decision === 'REVISION_REQUIRED'
                                  ? 'text-amber-400'
                                  : 'text-red-400'
                            }`}
                          >
                            {it.approvalGate.decision}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-[11px] text-[#7D8EA9] tabular-nums">
                    {run.iterations.length} iteration{run.iterations.length === 1 ? '' : 's'} ·{' '}
                    {run.totalRevisions} revision{run.totalRevisions === 1 ? '' : 's'}
                    {run.iterations.length > 1
                      ? ` · Score delta ${delta >= 0 ? `+${delta}` : delta}`
                      : ''}
                  </span>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => exportRunJson(run)}
                      className="inline-flex items-center gap-1.5 rounded border border-[#25344F] px-2.5 py-1 text-xs text-[#CBD5E7] hover:bg-[#1A253B] transition-colors"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Export JSON</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectRun(run.id);
                        onOpenInConsole(run.id);
                      }}
                      className="inline-flex items-center gap-1.5 rounded bg-[#1E3A68] px-2.5 py-1 text-xs font-medium text-blue-200 hover:bg-[#264A84] transition-colors"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Inspect in Console</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
