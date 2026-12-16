import { ExternalLink, Terminal } from 'lucide-react';
import {
  GITHUB_PROFILE_URL,
  GITHUB_REPO_URL,
  LINKEDIN_URL,
} from './navigation.ts';

interface DeveloperFooterSectionProps {
  onOpenConsole: () => void;
}

export function DeveloperFooterSection({ onOpenConsole }: DeveloperFooterSectionProps) {
  return (
    <>
      <section
        id="developer"
        aria-labelledby="developer-heading"
        className="border-b border-white/[0.06] py-16 sm:py-20"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl border border-white/[0.09] bg-[#0B101B] p-6 sm:p-8 lg:flex lg:items-center lg:justify-between lg:gap-8">
            <div className="space-y-3 max-w-2xl">
              <p className="font-mono text-xs font-medium uppercase tracking-wider text-violet-300">
                Project Attribution
              </p>
              <h2
                id="developer-heading"
                className="font-display text-2xl font-bold tracking-tight text-white"
              >
                Kishore J
              </h2>
              <p className="text-sm font-medium text-cyan-300">
                B.Tech Artificial Intelligence and Machine Learning Student · Creator of VeriLoop
              </p>
              <p className="text-sm leading-relaxed text-[#9AA9C2]">
                Built as a focused AI engineering proof of concept exploring reliable multi-agent
                critique, structured aggregation, fail-closed safety invariants, and controlled
                response refinement.
              </p>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3 lg:mt-0 lg:shrink-0">
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#101726] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:border-violet-400/50 hover:bg-[#152036] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
              >
                <span>VeriLoop Repo</span>
                <ExternalLink className="h-3.5 w-3.5 text-[#8C9BB5]" aria-hidden="true" />
              </a>

              <a
                href={GITHUB_PROFILE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#101726] px-4 py-2.5 text-sm font-medium text-[#CBD5E7] transition-colors hover:border-white/30 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
              >
                <span>GitHub Profile</span>
                <ExternalLink className="h-3.5 w-3.5 text-[#8C9BB5]" aria-hidden="true" />
              </a>

              <a
                href={LINKEDIN_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#101726] px-4 py-2.5 text-sm font-medium text-[#CBD5E7] transition-colors hover:border-cyan-400/50 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
              >
                <span>LinkedIn</span>
                <ExternalLink className="h-3.5 w-3.5 text-[#8C9BB5]" aria-hidden="true" />
              </a>

              <button
                type="button"
                onClick={onOpenConsole}
                className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-violet-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
              >
                <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Open Console</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      <footer className="bg-[#090D16] py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8 text-xs text-[#9AA9C2]">
          <div>
            <p className="font-display font-semibold text-[#CBD5E7]">
              VeriLoop · <span className="font-mono text-cyan-300">Generate. Evaluate. Improve. Approve.</span>
            </p>
            <p className="mt-1">
              Structured AI evaluation, deterministic approval policy, and bounded response revision.
            </p>
          </div>
          <p className="font-mono text-[11px] text-[#9AA9C2]">
            AI Agents · Multi-Agent Systems · LLM Evaluation · Human-Centred AI
          </p>
        </div>
      </footer>
    </>
  );
}
