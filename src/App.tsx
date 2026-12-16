import { Suspense, lazy, useEffect, useState } from 'react';
import {
  resolveInitialAppMode,
  syncModeToUrl,
  type AppMode,
} from './website/navigation.ts';

const LazyVeriLoopWebsite = lazy(() =>
  import('./website/VeriLoopWebsite.tsx').then((m) => ({
    default: m.VeriLoopWebsite,
  })),
);

const LazyConsoleWorkspace = lazy(() =>
  import('./website/ConsoleWorkspace.tsx').then((m) => ({
    default: m.ConsoleWorkspace,
  })),
);

function ModeLoadingFallback({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-screen bg-[#090D16] text-[#CBD5E7] flex items-center justify-center px-4 text-sm font-mono"
    >
      Loading {label}…
    </div>
  );
}

export default function App() {
  const [appMode, setAppMode] = useState<AppMode>(() =>
    resolveInitialAppMode(typeof window !== 'undefined' ? window.location.search : ''),
  );

  const switchAppMode = (nextMode: AppMode) => {
    setAppMode(nextMode);
    syncModeToUrl(nextMode);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      setAppMode(resolveInitialAppMode(window.location.search));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  if (appMode === 'console') {
    return (
      <Suspense fallback={<ModeLoadingFallback label="VeriLoop Evaluation Console" />}>
        <LazyConsoleWorkspace onOpenWebsite={() => switchAppMode('website')} />
      </Suspense>
    );
  }

  return (
    <Suspense fallback={<ModeLoadingFallback label="VeriLoop Showcase" />}>
      <LazyVeriLoopWebsite onOpenConsole={() => switchAppMode('console')} />
    </Suspense>
  );
}
