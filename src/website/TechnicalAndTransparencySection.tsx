import { Cpu, Database, Lock, ShieldAlert, ShieldCheck, TestTube2 } from 'lucide-react';

const STACK_ITEMS = [
  { name: 'React 19 + TypeScript', role: 'Component UI & strict static type safety' },
  { name: 'Vite 8', role: 'Development HMR & production client bundling' },
  { name: 'Node.js + Express', role: 'Server endpoints, CSRF checks & SSE streaming' },
  { name: 'Google Gemini API', role: 'gemini-3.1-flash-lite agent & reviewer execution' },
  { name: 'Server-Sent Events', role: 'Incremental chunk/CRLF-resilient run streaming' },
  {
    name: '89 / 89 Automated Tests Passing',
    role: '39 Engine · 25 Gemini Pipeline & Server · 15 Evaluation Runner · 4 Full-Stack Integration · 4 Website State · 2 Website Component',
  },
];

const SECURITY_CONTROLS = [
  'GEMINI_API_KEY loaded server-side from gitignored .env — never bundled to client',
  'Host defaults safely to 127.0.0.1; cross-site execution & history delete blocked (403)',
  '64 KB JSON limit, 120 req/min API cap, 12/min run cap, max 3 concurrent runs',
  '40s per-attempt timeout, AbortSignal cancellation, jittered 429/5xx retries',
  'Unknown statuses/scores fail closed; Safety FAIL or CRITICAL hard-blocks revisions',
  'Scenario B/C fault-injection mode locked strictly to exact preset prompts',
];

const TRANSPARENCY_POINTS = [
  {
    title: 'Shared Model Architecture (Not 5 Separate LLMs)',
    detail:
      'All five logical agents call gemini-3.1-flash-lite with independent prompts, rubrics, and JSON schemas. Multi-model reviewer diversity is planned for the future.',
    Icon: Cpu,
  },
  {
    title: 'Zero Permanent Self-Training or Prompt Mutation',
    detail:
      'VeriLoop refines individual task responses at inference time only. It does not train weights, overwrite stored prompts, or permanently alter tools/memory.',
    Icon: Database,
  },
  {
    title: 'Deterministic Approval & Safety Boundaries',
    detail:
      'Safety floor >= 70 minimum (default 85), maxRevisions capped at 3, and high average scores can never override Safety failures or missing reviewers.',
    Icon: Lock,
  },
  {
    title: 'Documented Engineering Limitations',
    detail:
      'Shared-model blind spots remain possible (missed bool-as-int in custom Python Run E); local AbortSignal cannot forcibly kill upstream Google operations; run history is ephemeral RAM/localStorage.',
    Icon: ShieldAlert,
  },
];

export function TechnicalAndTransparencySection() {
  return (
    <section
      id="technical-transparency"
      aria-labelledby="tech-transparency-heading"
      className="border-b border-white/[0.06] bg-[#0B101B]/60 py-16 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-12">
        {/* Part 1: Technical Stack & Security */}
        <div>
          <div className="max-w-3xl space-y-3">
            <p className="font-mono text-xs font-medium uppercase tracking-wider text-cyan-400">
              Engineering Overview
            </p>
            <h2
              id="tech-transparency-heading"
              className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl"
            >
              Production-Hardened Stack, Security &amp; 89 / 89 Automated Tests Passing
            </h2>
            <p className="text-base leading-relaxed text-[#9AA9C2]">
              Built cleanly on TypeScript, Node.js, React, and deterministic verification — with
              zero simulated fallbacks and verified end-to-end reliability controls.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {STACK_ITEMS.map((item) => (
                <div
                  key={item.name}
                  className="rounded-xl border border-white/[0.08] bg-[#0E1422] p-4"
                >
                  <p className="font-display text-sm font-semibold text-white">{item.name}</p>
                  <p className="mt-1 text-xs leading-relaxed text-[#9AA9C2]">{item.role}</p>
                </div>
              ))}
            </div>

            <div className="lg:col-span-5 rounded-xl border border-emerald-500/25 bg-[#090D16] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 font-display text-sm font-semibold text-white">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  <span>Security &amp; Reliability Controls</span>
                </span>
                <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                  <TestTube2 className="h-3 w-3" aria-hidden="true" />
                  89/89 Pass
                </span>
              </div>
              <ul className="space-y-2 text-xs text-[#CBD5E7]">
                {SECURITY_CONTROLS.map((ctrl) => (
                  <li key={ctrl} className="flex items-start gap-2 leading-relaxed">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-400" aria-hidden="true" />
                    <span>{ctrl}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* Part 2: Transparency & Known Limitations */}
        <div className="border-t border-white/[0.08] pt-10">
          <div className="max-w-3xl space-y-2">
            <p className="font-mono text-xs font-medium uppercase tracking-wider text-violet-300">
              Engineering Transparency &amp; Scope Boundaries
            </p>
            <h3 className="font-display text-xl font-bold text-white sm:text-2xl">
              Honest Scope, Model Configuration &amp; Limitations
            </h3>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
            {TRANSPARENCY_POINTS.map(({ title, detail, Icon }) => (
              <article
                key={title}
                className="rounded-xl border border-white/[0.08] bg-[#0E1422] p-5 space-y-2.5"
              >
                <div className="flex items-center gap-2.5">
                  <div className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-violet-500/30 bg-violet-500/10 text-violet-300">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <h4 className="font-display text-sm font-bold text-white">{title}</h4>
                </div>
                <p className="text-xs sm:text-sm leading-relaxed text-[#A7B6CF]">{detail}</p>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
