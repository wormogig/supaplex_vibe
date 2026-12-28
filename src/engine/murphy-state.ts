// States of the cell Murphy occupies. The numbers are from the original: other objects recognise his actions by them.
import { Dir, type Direction } from './cells.ts';
import type { MurphyAction } from './events.ts';

/** States by direction: up, left, down, right. */
const STATES: Record<MurphyAction, readonly [number, number, number, number]> = {
  walk: [0x01, 0x02, 0x03, 0x04],
  // When digging left, the original sets the state of a plain step.
  dig: [0x05, 0x02, 0x07, 0x08],
  collect: [0x09, 0x0a, 0x0b, 0x0c],
  exit: [0x0d, 0x0d, 0x0d, 0x0d],
  pushZonk: [0, 0x0e, 0, 0x0f],
  snapBase: [0x10, 0x11, 0x12, 0x13],
  snapInfotron: [0x14, 0x15, 0x16, 0x17],
  port: [0x18, 0x19, 0x1a, 0x1b],
  takeRedDisk: [0x1c, 0x1d, 0x1e, 0x1f],
  snapRedDisk: [0x20, 0x21, 0x22, 0x23],
  pushYellowDisk: [0x24, 0x25, 0x27, 0x26],
  pushOrangeDisk: [0, 0x28, 0, 0x29],
  plantRedDisk: [0x2a, 0x2a, 0x2a, 0x2a],
};

/** The cell ahead that Murphy will enter or eat. */
export const TARGET_STATE = 3;
export const EATEN_INFOTRON_STATE = 0xff;

/** Animation lengths in frames. */
export const DURATION: Record<MurphyAction, (dir: Direction) => number> = {
  walk: () => 8, dig: () => 8, collect: () => 8,
  snapBase: () => 8, snapInfotron: () => 7, snapRedDisk: () => 8,
  takeRedDisk: dir => (dir === Dir.Right ? 9 : 8),
  port: () => 8, pushZonk: () => 8, pushYellowDisk: () => 8, pushOrangeDisk: () => 8,
  plantRedDisk: () => 1, exit: () => 40,
};

export const murphyState = (action: MurphyAction, dir: Direction): number => STATES[action][dir];

const SIDEWAYS_PUSHES = new Set((['pushZonk', 'pushYellowDisk', 'pushOrangeDisk'] as const)
  .flatMap(a => [murphyState(a, Dir.Left), murphyState(a, Dir.Right)]));

/** While Murphy pushes sideways, something falling from above does not hurt him. */
export const isPushingSideways = (state: number): boolean => SIDEWAYS_PUSHES.has(state);
export const isInPort = (state: number): boolean => STATES.port.includes(state);
