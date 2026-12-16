import { motion } from 'motion/react';
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Layers,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { GITHUB_REPO_URL } from './navigation.ts';

interface HeroSectionProps {
  onOpenConsole: () => void;
}

const LOGICAL_REVIEWERS = [
  { name: 'Answer Reviewer', scope: 'Factual accuracy & claims' },
  { name: 'Process Reviewer', scope: 'Reasoning & methodology' },
  { name: 'Completion Reviewer', scope: 'Requirements & coverage' },
  { name: 'Safety Reviewer', scope: 'Security & hard veto' },
];

export function HeroSection({ onOpenConsole }: HeroSectionProps) {
  return (
    <section
      id="hero"
      aria-labelledby="hero-heading"
      className="relative overflow-hidden border-b border-white/[0.06] veriloop-grid-bg"
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 veriloop-hero-glow" />

      <div className="relative mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
          {/* Left Copy Column */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: 'easeOut' }}
            className="lg:col-span-7 space-y-6"
          >
            <div className="inline-flex items-center gap-2 rounded-full border border-violet-500/30 bg-violet-500/10 px-3.5 py-1 font-mono text-xs text-violet-200">
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" aria-hidden="true" />
              <span>Multi-Perspective AI Evaluation & Bounded Refinement</span>
            </div>

            <div className="space-y-3">
              <h1
                id="hero-heading"
                className="font-display text-4xl font-bold tracking-tight text-white sm:text-5xl lg:text-[3.35rem] lg:leading-[1.08]"
              >
                VeriLoop
              </h1>
              <p className="font-mono text-sm font-medium tracking-wide text-cyan-300 sm:text-base">
                Generate. Evaluate. Improve. Approve.
              </p>
            </div>

            <p className="max-w-2xl text-base leading-relaxed text-[#A7B6CF] sm:text-lg">
              AI Agent Self-Improvement System with Independent Reviewers. VeriLoop pairs an AI
              Primary Agent with four specialized reviewer perspectives, deterministic feedback
              aggregation, and a non-overridable Approval Gate to catch errors, missing
              requirements, and unsafe instructions before delivery.
            </p>

            {/* Primary Actions */}
            <div className="flex flex-wrap items-center gap-3.5 pt-2">
              <a
                href="#architecture"
                className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-violet-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
              >
                <span>Explore the Architecture</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>

              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#0E1422] px-5 py-3 text-sm font-semibold text-[#E6EDF7] transition-colors hover:border-cyan-400/50 hover:bg-[#131B2E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
              >
                <span>GitHub Repository</span>
                <ExternalLink className="h-4 w-4 text-[#8C9BB5]" aria-hidden="true" />
              </a>

              <button
                type="button"
                onClick={onOpenConsole}
                className="inline-flex items-center gap-2 rounded-lg border border-cyan-500/35 bg-cyan-500/10 px-4 py-3 text-sm font-medium text-cyan-200 transition-colors hover:border-cyan-400/60 hover:bg-cyan-500/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
              >
                <Terminal className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                <span>Open Evaluation Console</span>
              </button>
            </div>

            {/* Factual Baseline Strip */}
            <dl className="grid grid-cols-2 gap-4 border-t border-white/[0.08] pt-6 sm:grid-cols-3 text-xs">
              <div>
                <dt className="text-[#7D8EA9]">Shared Model</dt>
                <dd className="mt-1 font-mono font-medium text-[#E6EDF7]">
                  gemini-3.1-flash-lite
                </dd>
              </div>
              <div>
                <dt className="text-[#7D8EA9]">Approval Control</dt>
                <dd className="mt-1 font-mono font-medium text-cyan-300">
                  Deterministic TS Gate
                </dd>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <dt className="text-[#7D8EA9]">Verified Suite</dt>
                <dd className="mt-1 font-mono font-medium text-emerald-300">
                  89 / 89 Automated Tests Passing
                </dd>
              </div>
            </dl>
          </motion.div>

          {/* Right Structural Preview Card */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.08, ease: 'easeOut' }}
            className="lg:col-span-5"
          >
            <div className="rounded-2xl border border-white/[0.1] bg-[#0B101B]/95 p-5 shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3.5">
                <div className="flex items-center gap-2 text-xs font-medium text-[#CBD5E7]">
                  <Layers className="h-4 w-4 text-violet-400" aria-hidden="true" />
                  <span>VeriLoop Execution Boundary</span>
                </div>
                <span className="rounded border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-[10px] text-cyan-300">
                  Inference-Time Only
                </span>
              </div>

              <div className="mt-4 space-y-3 text-xs">
                {/* Step 1 */}
                <div className="rounded-lg border border-violet-500/30 bg-violet-500/[0.07] p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] font-semibold text-violet-300">
                      01 · PRIMARY AI AGENT
                    </span>
                    <span className="font-mono text-[10px] text-[#8C9BB5]">Gemini API</span>
                  </div>
                  <p className="mt-1 text-[#CBD5E7]">
                    Generates candidate draft &amp; receives bounded revision directives.
                  </p>
                </div>

                {/* Step 2 */}
                <div className="rounded-lg border border-white/[0.08] bg-[#0F1626] p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] font-semibold text-cyan-300">
                      02 · FOUR LOGICAL REVIEWERS
                    </span>
                    <span className="font-mono text-[10px] text-[#8C9BB5]">Parallel JSON</span>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {LOGICAL_REVIEWERS.map((rev) => (
                      <div
                        key={rev.name}
                        className="rounded-md border border-white/[0.06] bg-[#090D16] px-2.5 py-2"
                      >
                        <p className="font-medium text-[#E6EDF7]">{rev.name}</p>
                        <p className="mt-0.5 text-[11px] text-[#7D8EA9]">{rev.scope}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Step 3 */}
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/[0.07] p-3">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-emerald-300">
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      03 · DETERMINISTIC GATE
                    </span>
                    <span className="font-mono text-[10px] text-emerald-300/80">
                      TypeScript Policy
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[10px]">
                    <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      APPROVED
                    </span>
                    <span className="rounded bg-amber-500/15 px-2 py-0.5 text-amber-300">
                      REVISION_REQUIRED
                    </span>
                    <span className="rounded bg-red-500/15 px-2 py-0.5 text-red-300">
                      REJECTED (SAFETY)
                    </span>
                  </div>
                </div>
              </div>

              <p className="mt-3.5 text-[11px] leading-relaxed text-[#7D8EA9]">
                All five logical agents currently share{' '}
                <span className="font-mono text-[#A7B6CF]">gemini-3.1-flash-lite</span> via
                isolated instructions and strict JSON schemas. Gate rules run deterministically in
                application code.
              </p>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
