import { WIDTH } from '../formats/level.ts';
import { T } from './tiles.ts';

/** The field is surrounded by service cells: the original also reads memory next to the level. */
export const MARGIN = 2 * WIDTH;

/** Directions counterclockwise; the key code is one greater. */
export const Dir = { Up: 0, Left: 1, Down: 2, Right: 3 } as const;
export type Direction = 0 | 1 | 2 | 3;

export const UP = -WIDTH;
export const LEFT = -1;
export const DOWN = WIDTH;
export const RIGHT = 1;
const OFFSETS = [UP, LEFT, DOWN, RIGHT] as const;
export const offsetOf = (dir: Direction): number => OFFSETS[dir];
export const turn = (dir: Direction, quarters: number): Direction => ((dir + quarters) & 3) as Direction;
export const isHorizontal = (dir: Direction): boolean => dir === Dir.Left || dir === Dir.Right;

/** Special values of a cell word (low byte is the tile, high byte the state). */
export const Mark = {
  /** The object has left, but its picture still occupies the cell. */
  Vacated: 0xffff,
  /** Reserved for an object about to roll in. */
  Reserved: 0x8888,
  /** An object is falling into this cell. */
  FallingInto: 0x9999,
  /** The tail of a rolling object. */
  RollTail: 0xaaaa,
} as const;

/** Low byte of a cell an enemy is leaving; the high byte is the direction plus one. */
export const ENEMY_TRAIL = 0xbb;

/** States of zonks and infotrons: the high nibble is the kind of motion, the low one the phase. */
export const RoundState = {
  Falling: 0x10, RollingLeft: 0x20, RollingRight: 0x30, AboutToFall: 0x40,
  TiltLeft: 0x50, TiltRight: 0x60, WaitingBelow: 0x70,
} as const;

export const DiskState = { Loosened: 0x20, Falling: 0x30, SpaceBelow: 0x08 } as const;

/** Explosion states: with the high bit set, an infotron remains afterwards. */
export const ELECTRON_BLAST = 0x801f;
export const INFOTRON_BIT = 0x80;

/** Objects that zonks and infotrons roll off. */
export const isRound = (word: number): boolean => word === T.Zonk || word === T.Infotron || word === T.Chip;
export const word = (state: number, tile: number): number => ((state & 0xff) << 8) | tile;
export const toSigned = (byte: number): number => (byte << 24) >> 24;
