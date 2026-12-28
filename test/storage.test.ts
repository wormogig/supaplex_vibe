import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import { createLevel } from '../src/formats/level-check.ts';
import { type Level, serializeLevel } from '../src/formats/level.ts';
import { BrowserLevelStorage, BrowserProgressStorage } from '../src/storage/browser-storage.ts';
import type { LevelStorage, OwnLevel } from '../src/storage/level-storage.ts';
import { LevelStore } from '../src/storage/level-store.ts';
import { Progress } from '../src/storage/progress.ts';
import type { ProgressStorage } from '../src/storage/progress-storage.ts';

const saved = new Map<string, string>();
let full = false;
beforeEach(() => { saved.clear(); full = false; });
Object.defineProperty(globalThis, 'localStorage', { value: {
  getItem: (key: string) => saved.get(key) ?? null,
  setItem(key: string, value: string) { if (full) throw new Error('full'); saved.set(key, value); },
} });

/** Stand-ins for a server: every operation takes time, and the connection can break. */
class SlowConnection {
  offline = false;
  private delay = 12;
  /** Later operations are faster: without a queue they would overtake the earlier ones. */
  protected async wait(): Promise<void> {
    await new Promise(r => setTimeout(r, this.delay = Math.max(1, this.delay - 4)));
    if (this.offline) throw new Error('offline');
  }
}
class SlowProgressStorage extends SlowConnection implements ProgressStorage {
  private readonly completed: number[] = [];
  async load(): Promise<number[]> { await this.wait(); return [...this.completed]; }
  async add(level: number): Promise<void> { await this.wait(); this.completed.push(level); }
}
class SlowLevelStorage extends SlowConnection implements LevelStorage {
  private readonly levels = new Map<string, Level>();
  async load(): Promise<OwnLevel[]> { await this.wait(); return [...this.levels].map(([id, level]) => ({ id, level })); }
  async save({ id, level }: OwnLevel): Promise<void> { await this.wait(); this.levels.set(id, level); }
  async remove(id: string): Promise<void> { await this.wait(); this.levels.delete(id); }
}

const titles = (store: LevelStore) => store.all.map(i => i.level.title.trim());

const PROGRESS_STORAGES: (() => ProgressStorage)[] = [() => new BrowserProgressStorage(), () => new SlowProgressStorage()];
for (const create of PROGRESS_STORAGES) {
  const storage = create();
  test(`${storage.constructor.name}: progress survives a restart`, async () => {
    const progress = await Progress.load(storage);
    [3, 0, 3].forEach(n => progress.add(n));
    await progress.saved;
    const again = await Progress.load(storage);
    assert.deepEqual([again.count, again.has(0), again.has(1), again.has(3)], [2, true, false, true]);
  });
}

const LEVEL_STORAGES: (() => LevelStorage)[] = [() => new BrowserLevelStorage(), () => new SlowLevelStorage()];
for (const create of LEVEL_STORAGES) {
  const storage = create();
  test(`${storage.constructor.name}: levels survive a restart`, async () => {
    const store = await LevelStore.load(storage);
    const a = store.add(createLevel('A')), b = store.add(createLevel('B'));
    store.add(createLevel('C'));
    assert.deepEqual([store.numberOf(a), store.numberOf(b)], [1, 2]);
    void store.update(a, createLevel('A1'));
    void store.update(a, createLevel('A2'));
    assert.equal(store.get(a)!.title.trim(), 'A2');
    assert.equal(await store.remove(b), true);
    assert.deepEqual(titles(await LevelStore.load(storage)), ['A2', 'C']);
  });
}

test('saves of earlier versions of the game are read and can be changed', async () => {
  const data = (title: string) => btoa(String.fromCharCode(...serializeLevel(createLevel(title))));
  saved.set('supaplex.completed', '[0,1,5]');
  saved.set('supaplex.levels', JSON.stringify([{ id: 1, data: data('ONE') }, { id: 3, data: data('THREE') }]));
  const progress = await Progress.load(new BrowserProgressStorage()), store = await LevelStore.load(new BrowserLevelStorage());
  assert.deepEqual([progress.count, progress.has(5)], [3, true]);
  assert.deepEqual(titles(store), ['ONE', 'THREE']);
  await store.update('3', createLevel('NEW'));
  await store.remove('1');
  assert.deepEqual(titles(await LevelStore.load(new BrowserLevelStorage())), ['NEW']);
});

test('the game works when nothing can be saved or loaded', async () => {
  full = true;
  saved.set('supaplex.completed', 'garbage');
  saved.set('supaplex.levels', 'garbage');
  const slowProgress = new SlowProgressStorage(), slowLevels = new SlowLevelStorage();
  slowProgress.offline = slowLevels.offline = true;
  for (const storage of [new BrowserProgressStorage(), slowProgress]) {
    const progress = await Progress.load(storage);
    progress.add(1);
    await progress.saved;
    assert.ok(progress.has(1));
  }
  for (const storage of [new BrowserLevelStorage(), slowLevels]) {
    const store = await LevelStore.load(storage), id = store.add(createLevel('A'));
    assert.equal(await store.update(id, createLevel('B')), false);
    assert.deepEqual(titles(store), ['B']);
    full = slowLevels.offline = false;
    assert.equal(await store.update(id, createLevel('C')), true);
    full = slowLevels.offline = true;
  }
});

test('progress and own levels reach localStorage only through browser-storage.ts', () => {
  const src = new URL('../src/', import.meta.url);
  const users = (readdirSync(src, { recursive: true }) as string[]).filter(f => f.endsWith('.ts')
    && /supaplex\.(completed|levels)/.test(readFileSync(new URL(f, src), 'utf8')));
  assert.deepEqual(users, ['storage/browser-storage.ts']);
});
