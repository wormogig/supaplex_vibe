import type { ProgressStorage } from './progress-storage.ts';

/** Completed original levels. */
export class Progress {
  private readonly storage: ProgressStorage;
  private readonly completed: Set<number>;
  private writes: Promise<void> = Promise.resolve();

  private constructor(storage: ProgressStorage, completed: number[]) {
    this.storage = storage;
    this.completed = new Set(completed);
  }

  static async load(storage: ProgressStorage): Promise<Progress> {
    return new Progress(storage, await storage.load().catch(() => []));
  }

  /** Resolves when everything added so far has been written or has failed. */
  get saved(): Promise<void> { return this.writes; }

  get count(): number { return this.completed.size; }
  has(level: number): boolean { return this.completed.has(level); }

  add(level: number): void {
    if (this.completed.has(level)) return;
    this.completed.add(level);
    // The game goes on even if saving fails.
    this.writes = this.writes.then(() => this.storage.add(level)).catch(() => {});
  }
}
