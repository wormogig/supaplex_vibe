/**
 * Where the player's progress is kept. Only Progress calls it: it loads everything once at start,
 * keeps it in memory and never runs two writes at the same time.
 * A failed operation rejects; the game then goes on with what it has in memory.
 */
export interface ProgressStorage {
  /** Indices of the completed original levels, counting from zero. */
  load(): Promise<number[]>;
  add(level: number): Promise<void>;
}
