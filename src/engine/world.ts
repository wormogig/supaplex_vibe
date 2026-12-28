// Level state shared by all the rules.
import { CELLS, type Level } from '../formats/level.ts';
import { MARGIN } from './cells.ts';
import type { Sound, Visual, VisualBody } from './events.ts';
import { T } from './tiles.ts';

/** How many frames the level goes on after death or exit. */
export const LEVEL_END_DELAY = 0x40;

export class World {
  readonly level: Level;
  private readonly cells = new Uint16Array(CELLS + 2 * MARGIN);
  /** Delayed explosions: >0 normal, <0 leaving infotrons. */
  readonly fuses = new Int8Array(CELLS + 2 * MARGIN);

  frame = 0;
  gravity: number;
  zonksFrozen: boolean;
  enemiesFrozen = false;
  infotronsLeft = 0;

  redDisks = 0;
  /** 0: none, 1: Murphy is holding the disk, more: the fuse is burning. */
  redDiskFuse = 0;
  redDiskCell = MARGIN;
  terminalUsed = false;

  /** An explosion has touched Murphy. */
  murphyHit = false;
  won = false;
  finished = false;
  /** Frames until the level ends after death or exit. */
  endCountdown = 0;

  /** Events of the current frame. */
  visuals: Visual[] = [];
  sounds: Sound[] = [];
  private seed: number;

  constructor(level: Level, seed: number) {
    this.level = level;
    this.seed = seed & 0xffff;
    this.gravity = level.gravity;
    this.zonksFrozen = level.freezeZonks === 2;
    this.cells.set(level.tiles, MARGIN);
    this.cells.set(level.rawHeader, MARGIN + CELLS);
  }

  at(p: number): number { return this.cells[p]!; }
  set(p: number, word: number): void { this.cells[p] = word; }
  tile(p: number): number { return this.cells[p]! & 0xff; }
  state(p: number): number { return this.cells[p]! >> 8; }
  setState(p: number, state: number): void { this.cells[p] = (this.cells[p]! & 0xff) | ((state & 0xff) << 8); }
  isEmpty(p: number): boolean { return this.cells[p] === T.Space; }
  /** Frees the cell unless there is an explosion in it. */
  clear(p: number): void { if (this.tile(p) !== T.Explosion) this.set(p, T.Space); }

  show(p: number, visual: VisualBody): void { this.visuals.push({ ...visual, cell: p - MARGIN } as Visual); }
  play(sound: Sound): void { this.sounds.push(sound); }

  random(): number {
    this.seed = (this.seed * 0x5e5 + 0x31) & 0xffff;
    return this.seed >> 1;
  }
}
