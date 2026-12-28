import type { Level } from '../formats/level.ts';
import type { LevelStorage, OwnLevel } from './level-storage.ts';

/** The player's own levels. Changes are visible at once and are saved in the background, one after another. */
export class LevelStore {
  private readonly storage: LevelStorage;
  private items: OwnLevel[];
  private writes: Promise<unknown> = Promise.resolve();

  private constructor(storage: LevelStorage, items: OwnLevel[]) {
    this.storage = storage;
    this.items = items;
  }

  static async load(storage: LevelStorage): Promise<LevelStore> {
    return new LevelStore(storage, await storage.load().catch(() => []));
  }

  get all(): readonly OwnLevel[] { return this.items; }
  get(id: string): Level | undefined { return this.items.find(i => i.id === id)?.level; }
  /** The number shown to the player, counting from one. */
  numberOf(id: string): number { return this.items.findIndex(i => i.id === id) + 1; }

  add(level: Level): string {
    const id = newId();
    this.items.push({ id, level });
    void this.write(() => this.storage.save({ id, level }));
    return id;
  }

  /** Resolves to false if the level could not be saved. */
  update(id: string, level: Level): Promise<boolean> {
    const item = this.items.find(i => i.id === id);
    if (item) item.level = level;
    return this.write(() => this.storage.save({ id, level }));
  }

  remove(id: string): Promise<boolean> {
    this.items = this.items.filter(i => i.id !== id);
    return this.write(() => this.storage.remove(id));
  }

  private write(operation: () => Promise<void>): Promise<boolean> {
    const result = this.writes.then(operation).then(() => true, () => false);
    this.writes = result;
    return result;
  }
}

/** crypto.randomUUID is not used: browsers offer it only on secure pages. */
const newId = (): string => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
