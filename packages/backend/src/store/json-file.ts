import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { JsonStorage } from './storage.js';

export async function readJsonFile<T>(filePath: string, fallback: T): Promise<T> {
  try {
    const raw = await readFile(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return fallback;
    throw error;
  }
}

export async function writeJsonFile(filePath: string, value: unknown): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  const temporary = `${filePath}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  await rename(temporary, filePath);
}

/** Reads a JSON document from remote storage when configured, else from disk. */
export async function readJsonWithStorage<T>(
  filePath: string,
  fallback: T,
  storage?: JsonStorage | null,
): Promise<T> {
  if (!storage) return readJsonFile(filePath, fallback);
  const raw = await storage.read(path.basename(filePath));
  return raw === null ? fallback : (JSON.parse(raw) as T);
}

/** Writes a JSON document to remote storage when configured, else to disk. */
export async function writeJsonWithStorage(
  filePath: string,
  value: unknown,
  storage?: JsonStorage | null,
): Promise<void> {
  if (!storage) {
    await writeJsonFile(filePath, value);
    return;
  }
  await storage.write(path.basename(filePath), `${JSON.stringify(value, null, 2)}\n`);
}

/**
 * Serializes async work so read-modify-write cycles on a single JSON file never
 * interleave. Each task runs after the previous one settles.
 */
export function createTaskQueue(): <T>(task: () => Promise<T>) => Promise<T> {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(task: () => Promise<T>): Promise<T> => {
    const run = tail.then(task, task);
    tail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };
}
