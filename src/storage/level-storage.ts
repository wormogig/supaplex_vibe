import type { Level } from '../formats/level.ts';

export interface OwnLevel { id: string; level: Level }

/**
 * Where the player's own levels are kept. Only LevelStore calls it: it loads everything once at start,
 * keeps it in memory and never runs two writes at the same time.
 * A failed operation rejects; the game then goes on with what it has in memory.
 */
export interface LevelStorage {
  /** In the order in which the levels were created. */
  load(): Promise<OwnLevel[]>;
  /** Creates the level or replaces the one with the same id. The game makes the ids, and they are unique across devices. */
  save(level: OwnLevel): Promise<void>;
  remove(id: string): Promise<void>;
}
