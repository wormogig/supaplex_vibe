import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Engine } from '../src/engine/engine.ts';
import { T } from '../src/engine/tiles.ts';
import { DemoPlayer, parseDemo } from '../src/formats/demo.ts';
import { HEIGHT, parseLevel, parseLevels, WIDTH } from '../src/formats/level.ts';
import { Scene } from '../src/modern/scene.ts';
import { randomGame, randomLevelStart } from '../tools/random-game.ts';

const read = (n: string) => new Uint8Array(readFileSync(new URL('../../supaplex/' + n, import.meta.url)));
const MOVING = new Set<number>([T.Zonk, T.Infotron, T.OrangeDisk, T.YellowDisk, T.SnikSnak, T.Electron]);

/** Smoothness: an object starts a frame exactly where a similar object ended the previous one. */
function checkContinuity(name: string, engine: Engine, nextKey: () => number | undefined): number {
  const scene = new Scene(engine);
  let before = new Set<string>(), beforeMurphy = '', moves = 0;
  const look = () => {
    const now = new Set<string>();
    for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++) {
      const t = scene.thingAt(x, y);
      // An electron's explosion produces an infotron.
      if (t?.tile === T.Explosion) now.add(`${T.Infotron}:${t.x},${t.y}`);
      if (!t || !MOVING.has(t.tile)) continue;
      now.add(`${t.tile}:${t.x},${t.y}`);
      if (!before.size) continue;
      const from = `${t.tile}:${t.x - t.dx},${t.y - t.dy}`;
      assert.ok(before.has(from), `${name}, frame ${engine.frame}, cell ${x},${y}: missing ${from}`);
      if (t.dx || t.dy) moves++;
    }
    const m = scene.murphy;
    const near = (v: number) => v.toFixed(3);
    const start = `${near(m.x - m.dx)},${near(m.y - m.dy)}`;
    const alive = (engine.cell(engine.murphyX, engine.murphyY) & 0xff) === T.Murphy;
    if (beforeMurphy && alive) assert.equal(start, beforeMurphy, `${name}, frame ${engine.frame}: Murphy jumped`);
    beforeMurphy = `${near(m.x)},${near(m.y)}`;
    before = now;
  };
  look();
  for (let key = nextKey(); key !== undefined && !engine.finished; key = nextKey()) {
    engine.step(key);
    scene.step();
    look();
  }
  return moves;
}

test('nothing jumps in the modern view: demos', () => {
  const levels = parseLevels(read('LEVELS.DAT'));
  let moves = 0;
  for (let n = 0; n < 10; n++) {
    const demo = parseDemo(read(`DEMO${n}.BIN`)), p = new DemoPlayer(demo);
    moves += checkContinuity(`demo ${n}`, new Engine(levels[demo.level - 1]!, 1), () => (p.finished ? undefined : p.next()));
  }
  assert.ok(moves > 10000, String(moves));
});

test('nothing jumps in the modern view: random levels', () => {
  for (let n = 0; n < 60; n++) {
    const game = randomGame(randomLevelStart(n));
    let frames = 0;
    checkContinuity(`random level ${n}`, new Engine(parseLevel(game.raw), game.seed), () => (frames++ < 400 ? game.nextKey() : undefined));
  }
});
