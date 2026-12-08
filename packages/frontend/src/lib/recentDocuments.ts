export interface RecentDocument {
  id: string;
  title: string;
  openedAt: string;
}

const STORAGE_KEY = 'collabwrite:recent';
const MAX_ENTRIES = 20;

function read(storage: Storage): RecentDocument[] {
  const raw = storage.getItem(STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is RecentDocument =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as RecentDocument).id === 'string' &&
        typeof (item as RecentDocument).title === 'string',
    );
  } catch {
    return [];
  }
}

export function listRecentDocuments(storage: Storage = window.localStorage): RecentDocument[] {
  return read(storage).sort((a, b) => b.openedAt.localeCompare(a.openedAt));
}

export function rememberDocument(
  id: string,
  title: string,
  storage: Storage = window.localStorage,
): void {
  const existing = read(storage).filter((item) => item.id !== id);
  const next: RecentDocument[] = [
    { id, title, openedAt: new Date().toISOString() },
    ...existing,
  ].slice(0, MAX_ENTRIES);
  storage.setItem(STORAGE_KEY, JSON.stringify(next));
}

export function forgetDocument(id: string, storage: Storage = window.localStorage): void {
  const next = read(storage).filter((item) => item.id !== id);
  storage.setItem(STORAGE_KEY, JSON.stringify(next));
}
