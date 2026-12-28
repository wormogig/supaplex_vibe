import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Engine } from '../src/engine/engine.ts';
import { Key } from '../src/engine/keys.ts';
import { T } from '../src/engine/tiles.ts';
import { DemoPlayer, parseDemo } from '../src/formats/demo.ts';
import { parseLevels, type Level } from '../src/formats/level.ts';

const read = (n: string) => new Uint8Array(readFileSync(new URL('../../supaplex/' + n, import.meta.url)));
const levels = parseLevels(read('LEVELS.DAT'));

function play(n: number): Engine {
  const demo = parseDemo(read(`DEMO${n}.BIN`));
  const e = new Engine(levels[demo.level - 1]!);
  const p = new DemoPlayer(demo);
  while (!p.finished && !e.finished) e.step(p.next());
  return e;
}

// The states at the end of the demos were checked against SUPAPLEX.EXE (npm run oracle).
const DEMOS: [frames: number, infotronsLeft: number, won: boolean][] = [
  [2234, 0, true], [4515, 53, false], [3634, 18, false], [2492, 4, false], [7019, 43, false],
  [3754, 10, false], [4424, 38, false], [5804, 75, false], [5222, 147, false], [7111, 39, false],
];
DEMOS.forEach(([frames, left, won], i) => test(`demo ${i} stays in sync`, () => {
  const e = play(i);
  assert.deepEqual([e.frame, e.infotronsLeft, e.won], [frames, left, won]);
}));

/** An empty walled field; objects are given as [x, y, tile]. */
function room(objects: [number, number, number][], over: Partial<Level> = {}): Level {
  const tiles = new Uint8Array(1440);
  for (let i = 0; i < 1440; i++) if (i < 60 || i >= 1380 || i % 60 === 0 || i % 60 === 59) tiles[i] = T.Wall;
  for (const [x, y, t] of objects) tiles[y * 60 + x] = t;
  return { tiles, title: '', gravity: 0, freezeZonks: 0, infotronsNeeded: 0, specialPorts: [], rawHeader: new Uint8Array(96), ...over };
}
const run = (e: Engine, frames: number, key: number = Key.None) => { for (let i = 0; i < frames; i++) e.step(key); };

test('a zonk falls and kills Murphy', () => {
  const e = new Engine(room([[5, 5, T.Zonk], [5, 9, T.Murphy], [5, 10, T.Wall]]));
  run(e, 40);
  assert.ok(e.isDead);
});

test('giving up blows Murphy up and ends the level 64 frames later', () => {
  const e = new Engine(room([[5, 5, T.Murphy]]));
  e.giveUp();
  run(e, 1);
  assert.ok(e.isDead && e.sounds.includes('explosion'));
  assert.equal(e.cell(5, 5) & 0xff, T.Explosion);
  run(e, 62);
  assert.ok(!e.finished);
  run(e, 1);
  assert.ok(e.finished && !e.won);
});

test('a zonk resting on Murphy is harmless', () => {
  const e = new Engine(room([[5, 5, T.Zonk], [5, 6, T.Murphy]]));
  run(e, 40);
  assert.ok(!e.isDead);
});

test('the exit opens only after the infotrons are collected', () => {
  const e = new Engine(room([[5, 22, T.Murphy], [6, 22, T.Infotron], [7, 22, T.Exit], [4, 22, T.Exit]]));
  run(e, 4, Key.Left);
  assert.ok(!e.won);
  run(e, 30, Key.Right);
  assert.ok(e.won);
});

test('gravity pulls Murphy down', () => {
  const e = new Engine(room([[5, 5, T.Murphy]], { gravity: 1 }));
  run(e, 40);
  assert.equal(e.murphyX, 5);
  assert.ok(e.murphyY > 5);
});
