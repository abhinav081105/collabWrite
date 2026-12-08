export interface Collaborator {
  name: string;
  color: string;
}

const STORAGE_KEY = 'collabwrite:collaborator';
const COLORS = ['#2563eb', '#db2777', '#16a34a', '#d97706', '#7c3aed', '#0891b2'] as const;
const ADJECTIVES = ['Swift', 'Calm', 'Bright', 'Bold', 'Quiet', 'Keen'] as const;
const NOUNS = ['Otter', 'Falcon', 'Maple', 'Comet', 'Harbor', 'Lynx'] as const;

function randomItem<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)] as T;
}

function isCollaborator(value: unknown): value is Collaborator {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.name === 'string' && typeof candidate.color === 'string';
}

export function colorForKey(key: string): string {
  let hash = 0;
  for (let index = 0; index < key.length; index += 1) {
    hash = (hash * 31 + key.charCodeAt(index)) >>> 0;
  }
  return COLORS[hash % COLORS.length] as string;
}

export function collaboratorForUser(name: string, id: string): Collaborator {
  return { name, color: colorForKey(id) };
}

export function getCollaborator(storage: Storage = window.sessionStorage): Collaborator {
  const stored = storage.getItem(STORAGE_KEY);
  if (stored) {
    try {
      const parsed: unknown = JSON.parse(stored);
      if (isCollaborator(parsed)) return parsed;
    } catch {
      // fall through and generate a fresh identity
    }
  }

  const collaborator: Collaborator = {
    name: `${randomItem(ADJECTIVES)} ${randomItem(NOUNS)}`,
    color: randomItem(COLORS),
  };
  storage.setItem(STORAGE_KEY, JSON.stringify(collaborator));
  return collaborator;
}
