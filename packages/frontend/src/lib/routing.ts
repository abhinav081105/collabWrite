import { useEffect, useState } from 'react';

export type Route =
  | { view: 'document'; documentId: string; share?: string }
  | { view: 'dashboard' }
  | { view: 'profile' };

export function parseRoute(search: string): Route {
  const params = new URLSearchParams(search);
  const doc = params.get('doc');
  if (params.get('view') === 'profile') {
    return { view: 'profile' };
  }
  if (params.get('view') === 'dashboard' || !doc || doc.trim().length === 0) {
    return { view: 'dashboard' };
  }
  const share = params.get('share');
  return {
    view: 'document',
    documentId: doc.trim(),
    share: share && share.trim().length > 0 ? share.trim() : undefined,
  };
}

/**
 * Returns the password reset token when the app is opened from a reset link
 * (`/reset-password?token=...`), otherwise `null`. An empty string means the
 * page was opened without a token.
 */
export function resetTokenFromLocation(pathname: string, search: string): string | null {
  const normalized = pathname.replace(/\/+$/, '');
  if (!normalized.endsWith('/reset-password')) return null;
  return new URLSearchParams(search).get('token')?.trim() ?? '';
}

export function resetNoticeFromLocation(search: string): string | null {
  return new URLSearchParams(search).get('reset') === 'success'
    ? 'Password updated. Sign in with your new password.'
    : null;
}

export function navigateTo(documentId: string, share?: string): void {
  const params = new URLSearchParams({ doc: documentId });
  if (share) params.set('share', share);
  const url = `${window.location.pathname}?${params.toString()}`;
  window.history.pushState({}, '', url);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export function navigateToDashboard(): void {
  const url = `${window.location.pathname}?view=dashboard`;
  window.history.pushState({}, '', url);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export function navigateToProfile(): void {
  const url = `${window.location.pathname}?view=profile`;
  window.history.pushState({}, '', url);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

/** Replaces the current URL and notifies the app router to re-render. */
export function replaceLocation(url: string): void {
  window.history.replaceState({}, '', url);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export function createDocumentId(): string {
  return `doc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.search));

  useEffect(() => {
    const onPopState = () => setRoute(parseRoute(window.location.search));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  return route;
}
