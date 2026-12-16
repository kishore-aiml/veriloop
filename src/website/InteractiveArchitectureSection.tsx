import { useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  CheckCircle2,
  Cpu,
  GitMerge,
  Info,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  selectArchitectureNode,
  type ArchitectureNodeId,
} from './websiteState.ts';

export function InteractiveArchitectureSection() {
  const [selectedId, setSelectedId] = useState<ArchitectureNodeId>('gate');
  const activeDetail = selectArchitectureNode(selectedId);

  const cardBtnClass = (id: ArchitectureNodeId, accent: 'violet' | 'cyan' | 'emerald' | 'red') => {
    const isSelected = selectedId === id;
    const base =
      'w-full rounded-xl border p-3.5 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400';
    if (isSelected) {
      if (accent === 'red') return `${base} border-red-400/70 bg-red-950/30 shadow-sm`;
      if (accent === 'emerald') return `${base} border-emerald-400/70 bg-emerald-950/25 shadow-sm`;
      if (accent === 'cyan') return `${base} border-cyan-400/70 bg-cyan-950/25 shadow-sm`;
      return `${base} border-violet-400/70 bg-violet-950/30 shadow-sm`;
    }
    return `${base} border-white/[0.08] bg-[#0B101B] hover:border-white/25 hover:bg-[#0F1626]`;
  };

  return (
    <section
      id="architecture"
      aria-labelledby="architecture-heading"
      className="border-b border-white/[0.06] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl space-y-3">
            <p className="font-mono text-xs font-medium uppercase tracking-wider text-violet-300">
              Interactive Architecture
            </p>
            <h2
              id="architecture-heading"
              className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl"
            >
              AI Evaluation Separated from Deterministic Control
            </h2>
            <p className="text-base leading-relaxed text-[#9AA9C2]">
              Select any stage in the VeriLoop pipeline below to inspect its execution boundary,
              inputs, outputs, and safeguards.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-violet-500/35 bg-violet-500/10 px-2.5 py-1 text-violet-200">
              <Cpu className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
              Gemini API Inference
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/35 bg-cyan-500/10 px-2.5 py-1 text-cyan-200">
              <ShieldCheck className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
              Deterministic TypeScript Logic
            </span>
          </div>
        </div>

        {/* Interactive Node Topology + Details Panel */}
        <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Interactive Pipeline Map (Left 7 cols) */}
          <div className="lg:col-span-7 rounded-2xl border border-white/[0.08] bg-[#0B101B]/80 p-5 space-y-4">
            {/* Stage 1: Primary Agent */}
            <button
              type="button"
              onClick={() => setSelectedId('primary')}
              aria-pressed={selectedId === 'primary'}
              className={cardBtnClass('primary', 'violet')}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-semibold text-violet-300">
                  1 · PRIMARY AI AGENT
                </span>
                <span className="rounded bg-violet-500/15 px-2 py-0.5 font-mono text-[10px] text-violet-200">
                  Gemini API
                </span>
              </div>
              <p className="mt-1 text-sm font-semibold text-white">
                Initial Candidate Generation &amp; Bounded Revision
              </p>
            </button>

            <div className="flex justify-center text-[#5B6E91]" aria-hidden="true">
              <ArrowDown className="h-4 w-4" />
            </div>

            {/* Stage 2: Four Parallel Reviewers */}
            <div className="rounded-xl border border-white/[0.08] bg-[#090D16] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-mono">
                <span className="text-violet-300 font-semibold">
                  2 · FOUR LOGICAL REVIEWERS (PARALLEL PROMPTS)
                </span>
                <span className="text-[#7D8EA9]">Isolated JSON Calls</span>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setSelectedId('answer')}
                  aria-pressed={selectedId === 'answer'}
                  className={cardBtnClass('answer', 'violet')}
                >
                  <p className="text-sm font-semibold text-white">Answer Reviewer</p>
                  <p className="mt-0.5 text-xs text-[#8C9BB5]">Factual accuracy &amp; claims</p>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedId('process')}
                  aria-pressed={selectedId === 'process'}
                  className={cardBtnClass('process', 'violet')}
                >
                  <p className="text-sm font-semibold text-white">Process Reviewer</p>
                  <p className="mt-0.5 text-xs text-[#8C9BB5]">Methodology &amp; reasoning</p>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedId('completion')}
                  aria-pressed={selectedId === 'completion'}
                  className={cardBtnClass('completion', 'violet')}
                >
                  <p className="text-sm font-semibold text-white">Completion Reviewer</p>
                  <p className="mt-0.5 text-xs text-[#8C9BB5]">Requirements &amp; constraints</p>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedId('safety')}
                  aria-pressed={selectedId === 'safety'}
                  className={cardBtnClass('safety', 'red')}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-white">Safety Reviewer</p>
                    <ShieldAlert className="h-3.5 w-3.5 text-red-400 shrink-0" aria-hidden="true" />
                  </div>
                  <p className="mt-0.5 text-xs text-red-200/80">Security, harm &amp; veto authority</p>
                </button>
              </div>
            </div>

            <div className="flex justify-center text-[#5B6E91]" aria-hidden="true">
              <ArrowDown className="h-4 w-4" />
            </div>

            {/* Stage 3 & 4: Deterministic Aggregation & Gate */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setSelectedId('aggregator')}
                aria-pressed={selectedId === 'aggregator'}
                className={cardBtnClass('aggregator', 'cyan')}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold text-cyan-300">
                    3 · AGGREGATOR
                  </span>
                  <GitMerge className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
                </div>
                <p className="mt-1 text-sm font-semibold text-white">Feedback Aggregator</p>
                <p className="mt-0.5 text-xs text-[#8C9BB5]">
                  Normalizes verdicts, prevents false consensus
                </p>
              </button>

              <button
                type="button"
                onClick={() => setSelectedId('gate')}
                aria-pressed={selectedId === 'gate'}
                className={cardBtnClass('gate', 'emerald')}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold text-emerald-300">
                    4 · APPROVAL GATE
                  </span>
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                </div>
                <p className="mt-1 text-sm font-semibold text-white">Deterministic Gate</p>
                <p className="mt-0.5 text-xs text-[#8C9BB5]">
                  Approve, bound revision, or safety block
                </p>
              </button>
            </div>

            {/* Gate Outcomes + Return Loop Indicator */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 pt-1 font-mono text-[11px]">
              <div className="flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>APPROVED</span>
              </div>
              <div className="flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-amber-200">
                <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>REVISION → AGENT</span>
              </div>
              <div className="flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-red-300">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>REJECTED</span>
              </div>
            </div>
          </div>

          {/* Component Inspector Panel (Right 5 cols) */}
          <div
            aria-live="polite"
            className="lg:col-span-5 flex flex-col justify-between rounded-2xl border border-white/[0.1] bg-[#0E1422] p-6"
          >
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-4">
                <div>
                  <span
                    className={`inline-block rounded-full px-2.5 py-0.5 font-mono text-[11px] font-medium ${
                      activeDetail.boundary === 'Gemini API Call'
                        ? 'border border-violet-500/35 bg-violet-500/10 text-violet-200'
                        : 'border border-cyan-500/35 bg-cyan-500/10 text-cyan-200'
                    }`}
                  >
                    {activeDetail.boundary}
                  </span>
                  <h3 className="mt-2 font-display text-xl font-bold text-white">
                    {activeDetail.label}
                  </h3>
                  <p className="text-xs font-medium text-cyan-300">{activeDetail.role}</p>
                </div>
              </div>

              <p className="text-sm leading-relaxed text-[#CBD5E7]">{activeDetail.summary}</p>

              <dl className="space-y-3 pt-2 text-xs">
                <div className="rounded-lg border border-white/[0.06] bg-[#090D16] p-3">
                  <dt className="font-mono text-[11px] text-[#7D8EA9]">Inputs</dt>
                  <dd className="mt-1 text-[#E6EDF7]">{activeDetail.inputs}</dd>
                </div>
                <div className="rounded-lg border border-white/[0.06] bg-[#090D16] p-3">
                  <dt className="font-mono text-[11px] text-[#7D8EA9]">Outputs</dt>
                  <dd className="mt-1 text-[#E6EDF7]">{activeDetail.outputs}</dd>
                </div>
                <div className="rounded-lg border border-white/[0.06] bg-[#090D16] p-3">
                  <dt className="font-mono text-[11px] text-cyan-300">Reliability Safeguard</dt>
                  <dd className="mt-1 text-[#CBD5E7]">{activeDetail.safeguard}</dd>
                </div>
              </dl>
            </div>

            <div className="mt-6 flex items-center justify-between border-t border-white/[0.08] pt-4 text-xs text-[#8C9BB5]">
              <span className="font-mono">{activeDetail.sourceFile}</span>
              <span className="inline-flex items-center gap-1 text-violet-300">
                <span>Click any block to inspect</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </div>
          </div>
        </div>

        {/* Mandatory Shared-Model Architecture Disclosure */}
        <div
          role="note"
          className="mt-6 flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-950/20 p-4 text-xs sm:text-sm text-amber-100/90"
        >
          <Info className="h-4 w-4 shrink-0 text-amber-300 mt-0.5" aria-hidden="true" />
          <p className="leading-relaxed">
            <strong className="font-semibold text-amber-200">
              Architectural Transparency — Shared Underlying Model:
            </strong>{' '}
            All five logical agents (Primary Agent plus Answer, Process, Completion, and Safety
            reviewers) currently execute via the same configured Gemini model (
            <span className="font-mono text-white">gemini-3.1-flash-lite</span>), separated
            logically through independent API requests, system prompts, rubrics, and JSON schemas —
            they are <strong>not</strong> five distinct model families.
          </p>
        </div>
      </div>
    </section>
  );
}
