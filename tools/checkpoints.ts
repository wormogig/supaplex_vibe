// Checkpoints of the demos and random levels, for verifying an implementation in any language.
import { readFileSync } from 'node:fs';
import { crc32 } from 'node:zlib';
import { Engine } from '../src/engine/engine.ts';
import { DemoPlayer, parseDemo } from '../src/formats/demo.ts';
import { HEIGHT, parseLevel, parseLevels, WIDTH } from '../src/formats/level.ts';
import { randomGame, randomLevelStart } from './random-game.ts';

const read = (n: string) => new Uint8Array(readFileSync(new URL('../../supaplex/' + n, import.meta.url)));
const levels = parseLevels(read('LEVELS.DAT'));
export const CHECKPOINT_SEED = 1;
const EVERY = 500;
const RANDOM_EVERY = 50;
/** npm run oracle -- 600 0 400 checks the random levels with these numbers. */
export const RANDOM_FRAMES = 600;
export const RANDOM_CANDIDATES = 400;

/** The last item is the crc32 of the field: 1440 words of 2 bytes, low byte first. */
type Point = [frame: number, x: number, y: number, infotronsLeft: number, crc: string];

function pointOf(e: Engine): Point {
  const bytes = new Uint8Array(WIDTH * HEIGHT * 2);
  for (let i = 0; i < WIDTH * HEIGHT; i++) {
    const cell = e.cell(i % WIDTH, Math.floor(i / WIDTH));
    bytes[i * 2] = cell;
    bytes[i * 2 + 1] = cell >> 8;
  }
  return [e.frame, e.murphyX, e.murphyY, e.infotronsLeft, crc32(bytes).toString(16).padStart(8, '0')];
}

export interface DemoCheckpoints {
  demo: number;
  level: number;
  seed: number;
  won: boolean;
  points: Point[];
}

export interface RandomCheckpoints { number: number; seed: number; level: string; keys: string; points: Point[] }

export function demoCheckpoints(n: number): DemoCheckpoints {
  const demo = parseDemo(read(`DEMO${n}.BIN`));
  const e = new Engine(levels[demo.level - 1]!, CHECKPOINT_SEED);
  const player = new DemoPlayer(demo);
  const points = [pointOf(e)];
  while (!player.finished && !e.finished) {
    e.step(player.next());
    if (e.frame % EVERY === 0) points.push(pointOf(e));
  }
  if (e.frame % EVERY !== 0) points.push(pointOf(e));
  return { demo: n, level: demo.level, seed: CHECKPOINT_SEED, won: e.won, points };
}

export function randomCheckpoints(n: number, onFrame?: (e: Engine) => void): RandomCheckpoints {
  const game = randomGame(randomLevelStart(n));
  const e = new Engine(parseLevel(game.raw), game.seed);
  const points = [pointOf(e)];
  let keys = '';
  while (keys.length < RANDOM_FRAMES && !e.finished) {
    const key = game.nextKey();
    keys += key.toString(16);
    e.step(key);
    onFrame?.(e);
    if (e.frame % RANDOM_EVERY === 0) points.push(pointOf(e));
  }
  if (e.frame % RANDOM_EVERY !== 0) points.push(pointOf(e));
  return { number: n, seed: game.seed, level: Buffer.from(game.raw).toString('base64'), keys, points };
}

/** A set of levels that together contain everything found in any of the candidates. */
export function chooseRandomLevels(): number[] {
  const covers = Array.from({ length: RANDOM_CANDIDATES }, (_, n) => {
    const { raw } = randomGame(randomLevelStart(n));
    const { gravity, freezeZonks } = parseLevel(raw);
    const seen = new Set<string>();
    randomCheckpoints(n, e => e.visuals.forEach(v => {
      const what = v.kind === 'murphyMove' ? `${v.action} ${v.dir}` : 'tile' in v ? `${v.kind} ${v.tile}` : v.kind;
      seen.add(`${what}, gravity ${gravity}, freeze ${freezeZonks}`);
    }));
    return seen;
  });
  const missing = new Set(covers.flatMap(c => [...c]));
  const chosen: number[] = [];
  while (missing.size) {
    const gain = covers.map(c => [...c].filter(k => missing.has(k)).length);
    const best = gain.indexOf(Math.max(...gain));
    chosen.push(best);
    covers[best]!.forEach(k => missing.delete(k));
  }
  return chosen.sort((a, b) => a - b);
}
