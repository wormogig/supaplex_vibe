// Exports data for docs/ORIGINAL.md: animations.json (sprite coordinates in pixels, without video memory addresses)
// and *-checkpoints.json (field states in demos and random levels, for verifying any other implementation).
// Usage: npm run docs:data
import { readFileSync, writeFileSync } from 'node:fs';
import { DURATION } from '../src/engine/murphy-state.ts';
import type { MurphyAction } from '../src/engine/events.ts';
import type { Direction } from '../src/engine/cells.ts';
import { T } from '../src/engine/tiles.ts';
import { chooseRandomLevels, demoCheckpoints, randomCheckpoints } from './checkpoints.ts';
import { rom } from '../src/render/rom.ts';
import { BORDER, ENEMY, FALL, murphyAnimation, POSE, ROLL_LEFT, ROLL_RIGHT, SPRITE } from '../src/render/sprites.ts';
import { movingAddress, STRIDE, Video } from '../src/render/video.ts';

type Point = [x: number, y: number];
const SHEET_BYTES = 40;
const read = (n: string) => new Uint8Array(readFileSync(new URL('../../supaplex/' + n, import.meta.url)));
const graphics = { moving: read('MOVING.DAT'), fixed: read('FIXED.DAT') };
const video = new Video(graphics);
const rows = graphics.moving.length / (SHEET_BYTES * 4);

const points = new Map<number, Point>();
for (let y = 0; y < rows; y++) for (let x = 0; x < SHEET_BYTES; x++) points.set(movingAddress(x, y), [x * 8, y]);

/** The place of a sprite in MOVING.DAT; also checks that copying by address gives the same pixels. */
function locate(table: number, widthBytes: number, height: number): Point {
  const source = rom(table);
  const p = points.get(source);
  if (!p) throw new Error(`address ${source.toString(16)} is outside MOVING.DAT`);
  const probe = 0xf000;
  video.copy(probe, source, widthBytes, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < widthBytes; x++) {
      const at = (p[1] + y) * 160 + p[0] / 8 + x;
      const m = graphics.moving;
      const expected = p[0] / 8 + x < SHEET_BYTES && p[1] + y < rows
        ? (m[at]! | (m[at + 40]! << 8) | (m[at + 80]! << 16) | (m[at + 120]! << 24)) >>> 0 : -1;
      if (video.mem[probe + y * STRIDE + x] !== expected) throw new Error(`sprite ${table.toString(16)}: pixels do not match`);
    }
  }
  return p;
}

const list = (table: number, count: number, widthBytes = 2, height = 16) => ({
  width: widthBytes * 8, height, frames: Array.from({ length: count }, (_, i) => locate(table + i * 2, widthBytes, height)),
});

const signed = (v: number) => (v << 16) >> 16;
/** Converts a video memory offset to a shift in pixels. */
function shift(offset: number): Point {
  const dy = Math.round(offset / STRIDE);
  return [(offset - dy * STRIDE) * 8, dy];
}

const DIRECTIONS = ['up', 'left', 'down', 'right'] as const;
function murphy(action: MurphyAction, dir: Direction, facingLeft: boolean) {
  const table = murphyAnimation(action, dir, facingLeft);
  const field = (i: number) => rom(table + i * 2);
  const [width, height, frames] = [field(2), field(3), field(4)];
  const count = DURATION[action](dir);
  const port = action === 'port';
  return {
    offset: shift(signed(field(0))),
    [port ? 'secondOffset' : 'stepPerFrame']: shift(signed(field(1))),
    murphyMovesPerFrame: [signed(field(5)), signed(field(6))],
    ...list(frames, count, width, height),
    ...(port ? { secondFrames: list(frames + 18, count, width, height).frames } : {}),
  };
}

const murphyActions = Object.fromEntries((Object.keys(DURATION) as MurphyAction[]).map(action => [action, Object.fromEntries(
  ([0, 1, 2, 3] as Direction[]).filter(dir => murphyAnimation(action, dir, true) >= 0x0dfe).flatMap(dir => {
    const left = murphy(action, dir, true), right = murphy(action, dir, false);
    return JSON.stringify(left) === JSON.stringify(right)
      ? [[DIRECTIONS[dir], left]]
      : [[DIRECTIONS[dir] + 'FacingLeft', left], [DIRECTIONS[dir] + 'FacingRight', right]];
  }))]));

const enemy = (t: number) => ({
  turnCounterClockwise: list(ENEMY[t]!, 8), turnClockwise: list(ENEMY[t]! + 16, 8),
  moveUp: list(ENEMY[t]! + 32, 8, 2, 18), moveLeft: list(ENEMY[t]! + 48, 8, 4),
  moveDown: list(ENEMY[t]! + 64, 8, 2, 18), moveRight: list(ENEMY[t]! + 80, 8, 4),
});
const round = (t: number) => ({
  fall: list(FALL[t]!, 1, 2, 18), rollLeft: list(ROLL_LEFT[t]!, 8, 4), rollRight: list(ROLL_RIGHT[t]!, 8, 4),
});

const data = {
  about: 'Coordinates [x, y] in pixels of the MOVING.DAT sheet (320 x 462). Drawing rules: docs/ORIGINAL.md, section 10.',
  murphy: {
    actions: murphyActions,
    poses: Object.fromEntries(Object.entries(POSE).map(([k, v]) => [k, list(v, 1)])),
    look: list(SPRITE.murphyLook, 4), yawn: list(SPRITE.murphyYawn, 12),
    sleepLeft: list(SPRITE.murphySleepLeft, 3), sleepRight: list(SPRITE.murphySleepRight, 3),
  },
  zonk: round(T.Zonk), infotron: round(T.Infotron), orangeDisk: { fall: list(FALL[T.OrangeDisk]!, 1, 2, 18) },
  snikSnak: enemy(T.SnikSnak), electron: enemy(T.Electron),
  explosion: list(SPRITE.explosion, 8), explosionToInfotron: list(SPRITE.explosionToInfotron, 8),
  bug: list(SPRITE.bug, 14), blank: list(SPRITE.blank, 1), redDisk: list(SPRITE.redDisk, 1), terminalUsed: list(SPRITE.terminalUsed, 1),
  border: Object.fromEntries(Object.entries(BORDER).map(([k, v]) => [k, list(v, 1, 1, k === 'bottom' ? 9 : 8)])),
};
const compact = JSON.stringify(data, null, 1).replace(/\[\s+(-?\d+),\s+(-?\d+)\s+\]/g, '[$1, $2]').replace(/\[(?:\s*\[-?\d+, -?\d+\],?)+\s*\]/g, m => m.replace(/\s*\n\s*/g, ' '));
writeFileSync(new URL('../docs/animations.json', import.meta.url), compact + '\n');
const save = (name: string, rows: unknown[]) => {
  writeFileSync(new URL('../docs/' + name, import.meta.url), `[\n${rows.map(r => JSON.stringify(r)).join(',\n')}\n]\n`);
  console.log(`docs/${name}: ${rows.length} records`);
};
save('demo-checkpoints.json', Array.from({ length: 10 }, (_, i) => demoCheckpoints(i)));
save('random-checkpoints.json', chooseRandomLevels().map(n => randomCheckpoints(n)));
console.log('docs/animations.json written, all sprite pixels checked against MOVING.DAT');
