import { useState } from 'react';
import { Clock } from 'lucide-react';
import type { ExecutionEvent, ExecutionSource } from '../shared/types.ts';
import { COMPONENT_EXPLANATIONS } from '../shared/scenarios.ts';

interface ExecutionTimelineViewProps {
  timeline: ExecutionEvent[];
  runLabel?: string;
  evaluatorMode: boolean;
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function ExecutionTimelineView({
  timeline,
  runLabel,
  evaluatorMode,
}: ExecutionTimelineViewProps) {
  const [sourceFilter, setSourceFilter] = useState<'ALL' | ExecutionSource>('ALL');

  const filtered =
    sourceFilter === 'ALL'
      ? timeline
      : timeline.filter((e) => e.executionSource === sourceFilter);

  const geminiCount = timeline.filter((e) => e.executionSource === 'GEMINI_API').length;
  const logicCount = timeline.filter(
    (e) => e.executionSource === 'APPLICATION_LOGIC',
  ).length;

  return (
    <section
      aria-label="Execution Timeline"
      className="rounded-lg border border-[#1E2A40] bg-[#101726] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#1A2438]">
        <div>
          <h2 className="text-base font-semibold text-[#F1F5FB]">
            Execution Timeline
          </h2>
          <p className="mt-0.5 text-xs text-[#8C9BB5]">
            {runLabel
              ? `Live event trace for ${runLabel} · ${geminiCount} Gemini API calls · ${logicCount} application logic operations`
              : 'Real-time Server-Sent Event log of every agent generation, independent reviewer call, aggregation, and gate decision.'}
          </p>
        </div>

        <div
          role="group"
          aria-label="Filter timeline by execution source"
          className="flex items-center gap-1 rounded-md border border-[#1E2A40] bg-[#0A0F1A] p-1"
        >
          {(
            [
              { id: 'ALL', label: `All (${timeline.length})` },
              { id: 'GEMINI_API', label: `Gemini API (${geminiCount})` },
              { id: 'APPLICATION_LOGIC', label: `App Logic (${logicCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSourceFilter(tab.id)}
              aria-pressed={sourceFilter === tab.id}
              className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                sourceFilter === tab.id
                  ? 'bg-[#1D2B44] text-white'
                  : 'text-[#8C9BB5] hover:text-[#E6EDF7]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {evaluatorMode && (
        <p className="mt-3 rounded-md border border-blue-500/25 bg-blue-950/20 px-3.5 py-2.5 text-xs text-[#C7D7F2]">
          <span className="font-semibold text-blue-300">Event-Driven Transparency: </span>
          {COMPONENT_EXPLANATIONS.timeline}
        </p>
      )}

      {filtered.length === 0 ? (
        <div className="mt-5 flex flex-col items-center justify-center rounded-md border border-dashed border-[#22304A] bg-[#0B101B] py-12 text-center">
          <Clock className="h-6 w-6 text-[#4D5E7D]" aria-hidden="true" />
          <p className="mt-2.5 text-sm font-medium text-[#C8D4E8]">
            No execution events recorded yet
          </p>
          <p className="mt-1 max-w-md text-xs text-[#7D8EA9]">
            Run any task from the Execution Console to stream real timestamps, Gemini API latencies, and policy gate evaluations here.
          </p>
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-md border border-[#1C273D]">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#0C121E] text-[11px] text-[#7D8EA9] border-b border-[#1C273D]">
              <tr>
                <th className="px-3.5 py-2.5 font-medium">Time</th>
                <th className="px-3.5 py-2.5 font-medium">Iter</th>
                <th className="px-3.5 py-2.5 font-medium">Component</th>
                <th className="px-3.5 py-2.5 font-medium">Execution Source</th>
                <th className="px-3.5 py-2.5 font-medium">Event Details</th>
                <th className="px-3.5 py-2.5 font-medium text-right">Duration</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#172135] bg-[#0B101B]">
              {filtered.map((evt) => (
                <tr key={evt.id} className="hover:bg-[#11192A]/60 transition-colors">
                  <td className="px-3.5 py-2.5 font-mono text-[11px] text-[#8C9BB5] tabular-nums whitespace-nowrap">
                    {formatTime(evt.timestamp)}
                  </td>
                  <td className="px-3.5 py-2.5 font-mono text-[11px] text-[#A4B3CC] tabular-nums">
                    #{evt.iteration}
                  </td>
                  <td className="px-3.5 py-2.5 font-medium text-[#E6EDF7] whitespace-nowrap">
                    {evt.actor}
                  </td>
                  <td
                    className={`px-3.5 py-2.5 font-mono text-[11px] whitespace-nowrap ${
                      evt.executionSource === 'GEMINI_API'
                        ? 'text-blue-400'
                        : 'text-emerald-400'
                    }`}
                  >
                    {evt.executionSource === 'GEMINI_API'
                      ? 'Gemini API'
                      : 'Application Logic'}
                  </td>
                  <td className="px-3.5 py-2.5 text-[#CBD5E7] leading-relaxed">
                    {evt.message}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono text-[11px] text-[#8C9BB5] tabular-nums whitespace-nowrap">
                    {typeof evt.durationMs === 'number' ? `${evt.durationMs}ms` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
