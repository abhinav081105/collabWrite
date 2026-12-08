import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

let loaded = false;

function applyFile(file: string): void {
  const content = readFileSync(file, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.startsWith('#')) continue;
    const separator = trimmed.indexOf('=');
    if (separator === -1) continue;
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key.length > 0 && !(key in process.env)) process.env[key] = value;
  }
}

/**
 * Loads the nearest `.env` file walking up from the current working directory.
 * Dependency-free so the backend can read server-side secrets (e.g. AI keys)
 * without shipping them to the browser. Existing `process.env` values win.
 */
export function loadEnvFile(fileName = '.env'): void {
  if (loaded) return;
  loaded = true;

  let dir = process.cwd();
  for (let depth = 0; depth < 6; depth += 1) {
    const candidate = path.join(dir, fileName);
    if (existsSync(candidate)) {
      applyFile(candidate);
      return;
    }
    const parent = path.dirname(dir);
    if (parent === dir) return;
    dir = parent;
  }
}
