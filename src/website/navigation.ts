export type AppMode = 'website' | 'console';

/**
 * Resolves initial UI mode from URL query string (`/?mode=console` -> console, default -> website).
 */
export function resolveInitialAppMode(search: string): AppMode {
  try {
    const params = new URLSearchParams(search);
    return params.get('mode') === 'console' ? 'console' : 'website';
  } catch {
    return 'website';
  }
}

/**
 * Updates browser URL query state cleanly without triggering page reloads.
 */
export function syncModeToUrl(mode: AppMode): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (mode === 'console') {
      url.searchParams.set('mode', 'console');
    } else {
      url.searchParams.delete('mode');
    }
    const nextUrl = `${url.pathname}${url.search}${url.hash}`;
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextUrl !== currentUrl) {
      window.history.pushState({}, '', nextUrl);
    }
  } catch {
    // Ignore history restrictions in sandboxed contexts
  }
}

export const GITHUB_REPO_URL = 'https://github.com/kishore-aiml/veriloop';
export const GITHUB_PROFILE_URL = 'https://github.com/kishore-aiml';
export const LINKEDIN_URL = 'https://linkedin.com/in/kishorej2008';
