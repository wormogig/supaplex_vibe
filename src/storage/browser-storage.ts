import { parseLevel, serializeLevel } from '../formats/level.ts';
import type { LevelStorage, OwnLevel } from './level-storage.ts';
import type { ProgressStorage } from './progress-storage.ts';

const COMPLETED = 'supaplex.completed';
const LEVELS = 'supaplex.levels';

/** Keeps progress in localStorage. */
export class BrowserProgressStorage implements ProgressStorage {
  async load(): Promise<number[]> { return read<number>(COMPLETED); }

  async add(level: number): Promise<void> {
    write(COMPLETED, [...new Set([...read<number>(COMPLETED), level])]);
  }
}

/** A level in the original file format, base64. Early versions of the game saved numeric ids. */
interface SavedLevel { id: string | number; data: string }

/** Keeps own levels in localStorage. */
export class BrowserLevelStorage implements LevelStorage {
  async load(): Promise<OwnLevel[]> {
    return read<SavedLevel>(LEVELS).map(s => ({ id: String(s.id), level: parseLevel(Uint8Array.from(atob(s.data), c => c.charCodeAt(0))) }));
  }

  async save({ id, level }: OwnLevel): Promise<void> {
    const saved = read<SavedLevel>(LEVELS), row = { id, data: btoa(String.fromCharCode(...serializeLevel(level))) };
    const at = saved.findIndex(s => String(s.id) === id);
    if (at < 0) saved.push(row);
    else saved[at] = row;
    write(LEVELS, saved);
  }

  async remove(id: string): Promise<void> {
    write(LEVELS, read<SavedLevel>(LEVELS).filter(s => String(s.id) !== id));
  }
}

/** Corrupted data counts as absent, so that it does not block saving for good. */
function read<Item>(key: string): Item[] {
  const text = localStorage.getItem(key);
  try {
    const saved: unknown = JSON.parse(text ?? '[]');
    return Array.isArray(saved) ? saved as Item[] : [];
  } catch { return []; }
}

/** Throws if the browser refuses: private windows may have no storage, and its size is limited. */
function write(key: string, items: unknown[]): void { localStorage.setItem(key, JSON.stringify(items)); }
