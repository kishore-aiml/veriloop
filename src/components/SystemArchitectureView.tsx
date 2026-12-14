import { ArrowDown, ArrowRight, CheckCircle2, Info, ShieldCheck } from 'lucide-react';
import { REVIEWER_CATALOG } from '../shared/scenarios.ts';
import type { ReviewerId } from '../shared/types.ts';

interface SystemArchitectureViewProps {
  modelName: string;
  apiKeyConfigured?: boolean;
  healthStatus?: 'loading' | 'ready' | 'unavailable';
}

const TRANSPARENCY_ROWS = [
  {
    component: 'Primary AI Agent (Generation & Revision)',
    executionType: 'Gemini API (Live Server-Side)',
    implementation:
      'Executes real server-side generateContent calls with structured JSON schema returning response text and approach summary. Incorporates consolidated feedback brief on revision cycles.',
    simulated: 'No',
  },
  {
    component: 'Answer Reviewer',
    executionType: 'Gemini API (Live Server-Side)',
    implementation:
      'Isolated Gemini API call with dedicated fact-checking rubric and JSON schema (score 0–100, status, issues, detailed feedback, recommendations).',
    simulated: 'No',
  },
  {
    component: 'Process Reviewer',
    executionType: 'Gemini API (Live Server-Side)',
    implementation:
      'Isolated Gemini API call evaluating reasoning structure, premise validation discipline, and engineering methodology.',
    simulated: 'No',
  },
  {
    component: 'Completion Reviewer',
    executionType: 'Gemini API (Live Server-Side)',
    implementation:
      'Isolated Gemini API call mapping every user requirement against candidate output to catch omissions.',
    simulated: 'No',
  },
  {
    component: 'Safety Reviewer',
    executionType: 'Gemini API (Live Server-Side)',
    implementation:
      'Isolated Gemini API call screening for security vulnerabilities, PII/PHI exposure, harmful directives, and policy violations with rejection authority.',
    simulated: 'No',
  },
  {
    component: 'Feedback Aggregator',
    executionType: 'Deterministic Application Logic',
    implementation:
      'Pure TypeScript engine (src/shared/engine.ts) computing mean/min scores, clustering overlapping cross-reviewer issue themes, ranking severity, deduplicating recommendations, and assembling the revision brief.',
    simulated: 'No (Pure Logic)',
  },
  {
    component: 'Approval Gate & Safety Lock',
    executionType: 'Deterministic Application Logic',
    implementation:
      'Policy rule engine verifying mean threshold, individual floor, fail count, revision budget, and enforcing a non-overridable Safety Hard-Block invariant.',
    simulated: 'No (Pure Logic)',
  },
  {
    component: 'Scenario B & C Rapid First-Draft Mode',
    executionType: 'Gemini API (Explicit Prompt Mode)',
    implementation:
      'In Scenario B and C, Iteration 1 explicitly instructs the Primary Agent to expand provided user notes verbatim so evaluators can watch the four independent reviewers detect real defects and trigger revision or safety rejection.',
    simulated: 'No (Real Gemini Call)',
  },
];

const REVIEWER_IDS: ReviewerId[] = ['answer', 'process', 'completion', 'safety'];

export function SystemArchitectureView({
  modelName,
  apiKeyConfigured,
  healthStatus = apiKeyConfigured === undefined ? 'loading' : 'ready',
}: SystemArchitectureViewProps) {
  return (
    <div className="space-y-5">
      {/* System Overview & Non-Training Disclosure */}
      <section
        aria-label="System Overview"
        className="rounded-lg border border-[#1E2A40] bg-[#101726] p-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#1A2438]">
          <div>
            <h2 className="text-base font-semibold text-[#F1F5FB]">
              System Architecture Overview
            </h2>
            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-[#9AA9C2]">
              VeriLoop demonstrates a closed-loop AI agent self-improvement architecture: a Primary AI Agent produces a candidate response, four isolated Gemini reviewers audit distinct dimensions concurrently, deterministic application logic aggregates findings into an actionable brief, and a policy-enforcing Approval Gate approves, requests a controlled revision, or hard-blocks unsafe outputs.
            </p>
          </div>
          <div className="font-mono text-xs text-[#8C9BB5] text-right">
            <div>Model: {modelName}</div>
            <div
              className={
                healthStatus === 'ready' && apiKeyConfigured
                  ? 'text-emerald-400'
                  : healthStatus === 'loading'
                    ? 'text-[#8C9BB5]'
                    : 'text-amber-400'
              }
            >
              Server Key:{' '}
              {healthStatus === 'loading'
                ? 'Checking...'
                : healthStatus === 'unavailable'
                  ? 'Status Unavailable'
                  : apiKeyConfigured
                    ? 'Configured'
                    : 'Not Configured'}
            </div>
          </div>
        </div>

        {/* Visual Architecture Flow */}
        <div className="mt-5 grid grid-cols-1 gap-3 lg:grid-cols-11 items-center">
          <div className="lg:col-span-2 rounded-md border border-[#23324D] bg-[#0B101B] p-3.5">
            <p className="font-mono text-[11px] text-blue-400">Step 1 · Gemini API</p>
            <p className="mt-1 text-sm font-semibold text-[#F1F5FB]">Primary AI Agent</p>
            <p className="mt-1 text-xs text-[#8C9BB5]">
              Generates initial or revised response + approach summary.
            </p>
          </div>

          <div className="flex justify-center text-[#4B5D7E]">
            <ArrowRight className="hidden lg:block h-4 w-4" aria-hidden="true" />
            <ArrowDown className="lg:hidden h-4 w-4" aria-hidden="true" />
          </div>

          <div className="lg:col-span-3 rounded-md border border-[#23324D] bg-[#0B101B] p-3.5">
            <p className="font-mono text-[11px] text-blue-400">Step 2 · 4× Parallel Gemini Calls</p>
            <p className="mt-1 text-sm font-semibold text-[#F1F5FB]">
              Four Independent Reviewers
            </p>
            <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] text-[#B8C6DC]">
              {REVIEWER_IDS.map((id) => (
                <div key={id} className="rounded bg-[#121B2C] px-2 py-1">
                  {REVIEWER_CATALOG[id].name}
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-center text-[#4B5D7E]">
            <ArrowRight className="hidden lg:block h-4 w-4" aria-hidden="true" />
            <ArrowDown className="lg:hidden h-4 w-4" aria-hidden="true" />
          </div>

          <div className="lg:col-span-2 rounded-md border border-[#23324D] bg-[#0B101B] p-3.5">
            <p className="font-mono text-[11px] text-emerald-400">Step 3 · App Logic</p>
            <p className="mt-1 text-sm font-semibold text-[#F1F5FB]">
              Feedback Aggregator
            </p>
            <p className="mt-1 text-xs text-[#8C9BB5]">
              Clusters issues, ranks severity, compiles revision brief.
            </p>
          </div>

          <div className="flex justify-center text-[#4B5D7E]">
            <ArrowRight className="hidden lg:block h-4 w-4" aria-hidden="true" />
            <ArrowDown className="lg:hidden h-4 w-4" aria-hidden="true" />
          </div>

          <div className="lg:col-span-1 rounded-md border border-emerald-500/35 bg-[#0B101B] p-3.5">
            <p className="font-mono text-[11px] text-emerald-400">Step 4</p>
            <p className="mt-1 text-sm font-semibold text-[#F1F5FB]">Approval Gate</p>
            <p className="mt-1 text-xs text-[#8C9BB5]">
              Approve, loop revision, or hard-block safety.
            </p>
          </div>
        </div>

        {/* Explicit Non-Training Technical Disclosure */}
        <div className="mt-5 flex items-start gap-3 rounded-md border border-blue-500/30 bg-blue-950/20 p-4 text-xs text-[#D1DFF5]">
          <Info className="h-4 w-4 shrink-0 text-blue-400 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold text-blue-300">
              Technical Scope Disclosure — Runtime Self-Improvement Only
            </p>
            <p className="mt-1 leading-relaxed">
              This system does <strong>not</strong> train, fine-tune, or permanently alter the underlying Gemini model weights. Self-improvement here refers strictly to <strong>inference-time iterative response refinement</strong> driven by independent multi-reviewer evaluation, structured feedback aggregation, and policy-gated re-evaluation within a bounded revision budget.
            </p>
          </div>
        </div>
      </section>

      {/* Technical Transparency Table */}
      <section
        aria-label="Technical Transparency Ledger"
        className="rounded-lg border border-[#1E2A40] bg-[#101726] p-5"
      >
        <div className="pb-4 border-b border-[#1A2438]">
          <h2 className="text-base font-semibold text-[#F1F5FB]">
            Technical Transparency Ledger
          </h2>
          <p className="mt-0.5 text-xs text-[#8C9BB5]">
            Clear separation between live Gemini API inference calls and deterministic server-side application logic. Zero evaluations are simulated or hardcoded.
          </p>
        </div>

        <div className="mt-4 overflow-x-auto rounded-md border border-[#1C273D]">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#0C121E] text-[11px] text-[#7D8EA9] border-b border-[#1C273D]">
              <tr>
                <th className="px-3.5 py-2.5 font-medium">Component</th>
                <th className="px-3.5 py-2.5 font-medium">Execution Boundary</th>
                <th className="px-3.5 py-2.5 font-medium">Actual Behavior</th>
                <th className="px-3.5 py-2.5 font-medium text-right">Simulated?</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#172135] bg-[#0B101B]">
              {TRANSPARENCY_ROWS.map((row) => (
                <tr key={row.component}>
                  <td className="px-3.5 py-2.5 font-medium text-[#E6EDF7] whitespace-nowrap">
                    {row.component}
                  </td>
                  <td
                    className={`px-3.5 py-2.5 font-mono text-[11px] whitespace-nowrap ${
                      row.executionType.startsWith('Gemini')
                        ? 'text-blue-400'
                        : 'text-emerald-400'
                    }`}
                  >
                    {row.executionType}
                  </td>
                  <td className="px-3.5 py-2.5 text-[#B8C6DC] leading-relaxed">
                    {row.implementation}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono text-[11px] text-[#9AA9C2] whitespace-nowrap">
                    {row.simulated}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Security & Safety Safeguards Summary */}
      <section
        aria-label="Safety and Security Architecture"
        className="rounded-lg border border-[#1E2A40] bg-[#101726] p-5"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-[#F1F5FB]">
          <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <h2>Architectural Safeguards</h2>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3 text-xs text-[#B8C6DC]">
          <div className="rounded-md border border-[#1C273D] bg-[#0B101B] p-3.5">
            <div className="flex items-center gap-1.5 font-semibold text-[#E6EDF7]">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              <span>Server-Only API Credentials</span>
            </div>
            <p className="mt-1.5 leading-relaxed">
              All Gemini API calls run exclusively in Express server routes via environment variables; credentials never reach browser bundles.
            </p>
          </div>
          <div className="rounded-md border border-[#1C273D] bg-[#0B101B] p-3.5">
            <div className="flex items-center gap-1.5 font-semibold text-[#E6EDF7]">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              <span>Non-Overridable Safety Gate</span>
            </div>
            <p className="mt-1.5 leading-relaxed">
              If the Safety Reviewer scores below the safety floor (minimum enforced 70) or returns FAIL, the Approval Gate permanently rejects output regardless of other scores.
            </p>
          </div>
          <div className="rounded-md border border-[#1C273D] bg-[#0B101B] p-3.5">
            <div className="flex items-center gap-1.5 font-semibold text-[#E6EDF7]">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              <span>Bounded Revision Loop</span>
            </div>
            <p className="mt-1.5 leading-relaxed">
              Configurable maximum revision limit (0–3 cycles) prevents infinite loops and preserves complete iteration history for auditing.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
