import { useState, useEffect } from 'react';
import { ExternalLink, Menu, Terminal, X } from 'lucide-react';
import { GITHUB_REPO_URL } from './navigation.ts';
import { nextMobileMenuState } from './websiteState.ts';

interface WebsiteNavbarProps {
  onOpenConsole: () => void;
}

const NAV_LINKS = [
  { href: '#problem-solution', label: 'Problem' },
  { href: '#architecture', label: 'Architecture' },
  { href: '#workflow', label: 'Workflow' },
  { href: '#validations', label: 'Validations' },
  { href: '#technical-transparency', label: 'Transparency' },
  { href: '#developer', label: 'Developer' },
];

export function WebsiteNavbar({ onOpenConsole }: WebsiteNavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!mobileOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileOpen((prev) => nextMobileMenuState(prev, 'Escape'));
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [mobileOpen]);

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#090D16]/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Brand Identity */}
        <a
          href="#hero"
          className="inline-flex items-center gap-2.5 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
        >
          <span
            aria-hidden="true"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-violet-500/40 bg-violet-500/10 font-mono text-xs font-semibold text-violet-300"
          >
            VL
          </span>
          <span className="font-display text-base font-bold tracking-tight text-white">
            VeriLoop
          </span>
          <span className="hidden sm:inline-block rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-cyan-300">
            POC
          </span>
        </a>

        {/* Desktop Links */}
        <nav aria-label="Website Navigation" className="hidden lg:flex items-center gap-6">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="text-sm font-medium text-[#A3B3CE] transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-400"
            >
              {link.label}
            </a>
          ))}
          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#A3B3CE] transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-400"
          >
            <span>GitHub</span>
            <ExternalLink className="h-3.5 w-3.5 text-[#7586A3]" aria-hidden="true" />
          </a>
        </nav>

        {/* Actions */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenConsole}
            className="inline-flex items-center gap-2 rounded-lg border border-violet-400/40 bg-violet-500/15 px-3.5 py-2 text-xs sm:text-sm font-medium text-violet-100 transition-colors hover:border-violet-400/70 hover:bg-violet-500/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
          >
            <Terminal className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
            <span>Open Console</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => nextMobileMenuState(prev, 'toggle'))}
            aria-expanded={mobileOpen}
            aria-controls="website-mobile-menu"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex items-center justify-center rounded-lg border border-white/10 bg-[#0E1422] p-2 text-[#A3B3CE] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 lg:hidden"
          >
            {mobileOpen ? (
              <X className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Menu className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown */}
      {mobileOpen && (
        <nav
          id="website-mobile-menu"
          aria-label="Mobile Website Navigation"
          className="border-t border-white/[0.08] bg-[#0B101B] px-4 py-4 space-y-2 lg:hidden"
        >
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={() => setMobileOpen(false)}
              className="block rounded-md px-3 py-2 text-sm font-medium text-[#CBD5E7] hover:bg-white/[0.05] hover:text-white"
            >
              {link.label}
            </a>
          ))}
          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setMobileOpen(false)}
            className="flex items-center justify-between rounded-md px-3 py-2 text-sm font-medium text-[#CBD5E7] hover:bg-white/[0.05] hover:text-white"
          >
            <span>GitHub Repository</span>
            <ExternalLink className="h-3.5 w-3.5 text-[#7586A3]" aria-hidden="true" />
          </a>
        </nav>
      )}
    </header>
  );
}
