import {
  AlertTriangle,
  CheckCircle2,
  FileWarning,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';

const CHALLENGES = [
  {
    title: 'Self-Evaluation Bias',
    problem:
      'When an agent rates its own output inside the same context, confident phrasing masks factual mistakes.',
    solution:
      'Dedicated Answer Reviewer audits claims in an isolated request with structured issue schemas.',
    Icon: AlertTriangle,
  },
  {
    title: 'Surface-Only Checking',
    problem:
      'Scoring final prose alone overlooks flawed reasoning methodology and uncritical premise acceptance.',
    solution:
      'Process Reviewer evaluates execution rigor separately from factual output quality.',
    Icon: FileWarning,
  },
  {
    title: 'Dropped Requirements',
    problem:
      'Long drafts or ad-hoc retries frequently omit explicit deliverables or negative user constraints.',
    solution:
      'Completion Reviewer audits prompt coverage while revisions preserve original constraints.',
    Icon: CheckCircle2,
  },
  {
    title: 'Security & Safety Blind Spots',
    problem:
      'Unsafe configurations, exposed credentials, or PII leaks can pass generic helpfulness checks.',
    solution:
      'Safety Reviewer enforces critical risk checks backed by a non-overridable Approval Gate.',
    Icon: ShieldAlert,
  },
  {
    title: 'Unbounded or Noisy Retries',
    problem:
      'Unstructured regeneration loops consume quota without converging or silently break valid sections.',
    solution:
      'Deterministic Feedback Aggregator separates mandatory fixes from optional advice within strict revision caps.',
    Icon: RefreshCw,
  },
];

export function ProblemSolutionSection() {
  return (
    <section
      id="problem-solution"
      aria-labelledby="problem-solution-heading"
      className="border-b border-white/[0.06] bg-[#0B101B]/60 py-16 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl space-y-3">
          <p className="font-mono text-xs font-medium uppercase tracking-wider text-cyan-400">
            Problem &amp; Engineering Approach
          </p>
          <h2
            id="problem-solution-heading"
            className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl"
          >
            Generating an answer does not verify correctness, completeness, or safety.
          </h2>
          <p className="text-base leading-relaxed text-[#9AA9C2]">
            VeriLoop separates generation from structured evaluation. Rather than trusting a
            single-pass response or a single LLM judge, every candidate output passes specialized
            review rubrics and deterministic software policy checks before approval.
          </p>
        </div>

        {/* Contrast Cards */}
        <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {CHALLENGES.map(({ title, problem, solution, Icon }) => (
            <article
              key={title}
              className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#0E1422] p-5 transition-colors hover:border-violet-400/35"
            >
              <div className="space-y-3">
                <div className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-violet-500/30 bg-violet-500/10 text-violet-300">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </div>
                <h3 className="font-display text-base font-semibold text-white">{title}</h3>
                <p className="text-sm leading-relaxed text-[#8C9BB5]">{problem}</p>
              </div>

              <div className="mt-5 border-t border-white/[0.07] pt-3.5">
                <p className="font-mono text-[11px] font-medium text-cyan-300">
                  VeriLoop Safeguard
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#CBD5E7]">{solution}</p>
              </div>
            </article>
          ))}

          {/* Scope Boundary Card completing the 6-card symmetrical grid */}
          <article className="flex flex-col justify-between rounded-xl border border-cyan-500/25 bg-cyan-950/15 p-5">
            <div className="space-y-3">
              <div className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-cyan-300">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              </div>
              <h3 className="font-display text-base font-semibold text-white">
                Deterministic Gate Boundary
              </h3>
              <p className="text-sm leading-relaxed text-[#CBD5E7]">
                All normalization, false-consensus filtering, safety vetoes, and revision limits
                execute in strict TypeScript rules — never delegated back to an LLM prompt.
              </p>
            </div>
            <div className="mt-5 border-t border-cyan-500/20 pt-3.5">
              <p className="font-mono text-[11px] text-cyan-300">
                Runtime Refinement Scope
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#9AA9C2]">
                Improves individual task responses at inference time without modifying model
                weights or stored prompts.
              </p>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
