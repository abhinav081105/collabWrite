import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import * as Y from 'yjs';

export interface DocumentStore {
  load(documentName: string): Promise<Uint8Array | null>;
  store(documentName: string, document: Y.Doc): Promise<void>;
}

export function documentFileName(documentName: string): string {
  const safe = documentName.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '');
  return `${safe.length > 0 ? safe : 'document'}.ybin`;
}

/**
 * A minimal file-system backed Yjs document store. Each document is persisted as
 * a single binary Yjs update, written atomically (temp file + rename).
 */
export function createFileStore(dataDir: string): DocumentStore {
  const resolve = (documentName: string): string =>
    path.join(dataDir, documentFileName(documentName));

  return {
    async load(documentName) {
      try {
        const buffer = await readFile(resolve(documentName));
        return new Uint8Array(buffer);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw error;
      }
    },

    async store(documentName, document) {
      await mkdir(dataDir, { recursive: true });
      const target = resolve(documentName);
      const temporary = `${target}.tmp`;
      const update = Y.encodeStateAsUpdate(document);
      await writeFile(temporary, update);
      await rename(temporary, target);
    },
  };
}
