// Checks that docs/ describes the real game: draws using only animations.json and the rules in section 10 of ORIGINAL.md.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Engine } from '../src/engine/engine.ts';
import type { Visual } from '../src/engine/events.ts';
import { unpackImage } from '../src/formats/assets.ts';
import { DemoPlayer, parseDemo } from '../src/formats/demo.ts';
import { parseLevels, type Level } from '../src/formats/level.ts';
import { FieldRenderer } from '../src/render/field-renderer.ts';
import { demoCheckpoints, randomCheckpoints } from '../tools/checkpoints.ts';

const read = (n: string) => new Uint8Array(readFileSync(new URL('../../supaplex/' + n, import.meta.url)));
const doc = (n: string) => JSON.parse(readFileSync(new URL('../docs/' + n, import.meta.url), 'utf8'));

interface Strip { width: number; height: number; frames: [number, number][] }
const A = doc('animations.json');
const W = 960, H = 384;
const sheet = unpackImage(read('MOVING.DAT'), 320, 462);
const tiles = unpackImage(read('FIXED.DAT'), 640, 16);
const ITEMS: Record<number, string> = { 1: 'zonk', 4: 'infotron', 8: 'orangeDisk', 17: 'snikSnak', 24: 'electron' };
const DIRS = ['up', 'left', 'down', 'right'], MOVES = ['moveUp', 'moveLeft', 'moveDown', 'moveRight'];

class DocRenderer {
  readonly px = new Uint8Array(W * H);

  constructor(level: Level) {
    for (let y = 1; y < 23; y++) for (let x = 1; x < 59; x++) {
      for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) {
        this.px[(y * 16 + j) * W + x * 16 + i] = tiles[j * 640 + level.tiles[y * 60 + x]! * 16 + i]!;
      }
    }
    const b = A.border;
    for (let x = 16; x < 944; x += 8) { this.blit(b.top, 0, x, 8); this.blit(b.bottom, 0, x, 368); }
    for (let y = 16; y < 368; y += 8) { this.blit(b.left, 0, 8, y); this.blit(b.right, 0, 944, y); }
    this.blit(b.topLeft, 0, 8, 8);
    this.blit(b.topRight, 0, 944, 8);
    this.blit(b.bottomLeft, 0, 8, 368);
    this.blit(b.bottomRight, 0, 944, 368);
  }

  private blit(s: Strip, frame: number, x: number, y: number, frames = s.frames): void {
    const [sx, sy] = frames[frame]!;
    for (let j = 0; j < s.height; j++) for (let i = 0; i < s.width; i++) this.px[(y + j) * W + x + i] = sheet[(sy + j) * 320 + sx + i]!;
  }

  show(v: Visual): void {
    const x = (v.cell % 60) * 16, y = Math.floor(v.cell / 60) * 16;
    switch (v.kind) {
      case 'fall': return this.blit(A[ITEMS[v.tile]!].fall, 0, x, y + v.phase * 2);
      case 'roll': return this.blit(A[ITEMS[v.tile]!][v.toLeft ? 'rollLeft' : 'rollRight'], v.phase, x, y);
      case 'enemyTurn': return this.blit(A[ITEMS[v.tile]!][v.clockwise ? 'turnClockwise' : 'turnCounterClockwise'], v.phase, x, y);
      case 'enemyMove': {
        const s = A[ITEMS[v.tile]!][MOVES[v.dir]!];
        if (v.dir === 0) return this.blit(s, v.phase, x, y + 16 - 2 * (v.phase + 1));
        if (v.dir === 2) return this.blit(s, v.phase, x, y - 16 + 2 * v.phase);
        return this.blit(s, v.phase, v.dir === 1 ? x : x - 16, y);
      }
      case 'explosion': return this.blit(v.leavesInfotron ? A.explosionToInfotron : A.explosion, v.phase, x, y);
      case 'erase': return this.blit(A.blank, 0, x, y);
      case 'redDisk': return this.blit(A.redDisk, 0, x, y);
      case 'bug': return this.blit(A.bug, v.phase, x, y);
      case 'terminalUsed': return this.blit(A.terminalUsed, 0, x, y);
      case 'terminalScroll':
        for (let i = 0; i < 16; i++) {
          const at = (row: number) => (y + row) * W + x + i;
          this.px[at(10)] = this.px[at(2)]!;
          for (let row = 2; row <= 10; row++) this.px[at(row)] = this.px[at(row + 1)]!;
        }
        return;
      case 'murphyPose': return this.blit(A.murphy.poses[v.pose], 0, x, y);
      case 'murphyLook': return this.blit(A.murphy.look, v.dir, x, y);
      case 'murphyYawn': return this.blit(A.murphy.yawn, v.phase, x, y);
      case 'murphySleep': return this.blit(v.toLeft ? A.murphy.sleepLeft : A.murphy.sleepRight, v.phase, x, y);
      case 'murphyMove': {
        const all = A.murphy.actions[v.action], dir = DIRS[v.dir]!;
        const s = all[dir] ?? all[dir + (v.facingLeft ? 'FacingLeft' : 'FacingRight')];
        const step = s.stepPerFrame ?? [0, 0];
        const [px, py] = [x + s.offset[0] + step[0] * v.frame, y + s.offset[1] + step[1] * v.frame];
        this.blit(s, v.frame, px, py);
        if (s.secondFrames) this.blit(s, v.frame, px + s.secondOffset[0], py + s.secondOffset[1], s.secondFrames);
      }
    }
  }
}

test('drawing from docs/animations.json matches the game in all demos', () => {
  const levels = parseLevels(read('LEVELS.DAT'));
  const [x, y, w, h] = [8, 8, 944, 368];
  const window = new Uint8Array(w * h);
  for (let n = 0; n < 10; n++) {
    const demo = parseDemo(read(`DEMO${n}.BIN`));
    const level = levels[demo.level - 1]!;
    const e = new Engine(level, 1), player = new DemoPlayer(demo);
    const real = new FieldRenderer({ moving: read('MOVING.DAT'), fixed: read('FIXED.DAT') }, level);
    const mine = new DocRenderer(level);
    const compare = () => {
      real.video.readWindow(window, w, x, 0, w, h);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        if (window[j * w + i] !== mine.px[(y + j) * W + x + i]) assert.fail(`demo ${n}, frame ${e.frame}, pixel ${x + i},${y + j}`);
      }
    };
    compare();
    while (!player.finished && !e.finished) {
      e.step(player.next());
      real.apply(e.visuals);
      e.visuals.forEach(v => mine.show(v));
      if (e.frame % 25 === 0) compare();
    }
    compare();
  }
});

test('the checkpoints in docs/ are up to date', () => {
  assert.deepEqual(doc('demo-checkpoints.json'), Array.from({ length: 10 }, (_, i) => demoCheckpoints(i)));
  for (const r of doc('random-checkpoints.json')) assert.deepEqual(r, randomCheckpoints(r.number));
});
