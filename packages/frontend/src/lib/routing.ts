import { useEffect, useState } from 'react';

export type Route =
  | { view: 'document'; documentId: string; share?: string }
  | { view: 'dashboard' };

export function parseRoute(search: string): Route {
  const params = new URLSearchParams(search);
  if (params.get('view') === 'dashboard') {
    return { view: 'dashboard' };
  }
  const doc = params.get('doc');
  const share = params.get('share');
  return {
    view: 'document',
    documentId: doc && doc.trim().length > 0 ? doc.trim() : 'demo',
    share: share && share.trim().length > 0 ? share.trim() : undefined,
  };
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
