// What happened during a frame. The engine knows nothing about sprites and sound files:
// graphics and sound decide for themselves how to present these events.
import type { Direction } from './cells.ts';

export type Sound = 'explosion' | 'infotron' | 'push' | 'fall' | 'bug' | 'base' | 'exit';

export type MurphyAction =
  | 'walk' | 'dig' | 'collect' | 'takeRedDisk'
  | 'snapBase' | 'snapInfotron' | 'snapRedDisk'
  | 'port' | 'pushZonk' | 'pushYellowDisk' | 'pushOrangeDisk'
  | 'plantRedDisk' | 'exit';

/** cell is the cell number row by row, from zero. The order of events matters: later ones are drawn over earlier ones. */
export type Visual =
  /** The object falls from cell into the one below. */
  | { kind: 'fall'; cell: number; tile: number; phase: number }
  /** The object rolls; cell is the left cell of the pair. */
  | { kind: 'roll'; cell: number; tile: number; toLeft: boolean; phase: number }
  | { kind: 'enemyTurn'; cell: number; tile: number; clockwise: boolean; phase: number }
  /** The enemy is entering cell. */
  | { kind: 'enemyMove'; cell: number; tile: number; dir: Direction; phase: number }
  | { kind: 'explosion'; cell: number; leavesInfotron: boolean; phase: number }
  | { kind: 'erase'; cell: number }
  | { kind: 'redDisk'; cell: number }
  | { kind: 'bug'; cell: number; phase: number }
  | { kind: 'terminalScroll'; cell: number }
  | { kind: 'terminalUsed'; cell: number }
  | { kind: 'murphyMove'; cell: number; action: MurphyAction; dir: Direction; facingLeft: boolean; frame: number }
  | { kind: 'murphyPose'; cell: number; pose: 'stand' | 'pushLeft' | 'pushRight' | 'plantRedDisk' }
  | { kind: 'murphyLook'; cell: number; dir: Direction }
  | { kind: 'murphyYawn'; cell: number; phase: number }
  | { kind: 'murphySleep'; cell: number; toLeft: boolean; phase: number };

type WithoutCell<V> = V extends Visual ? Omit<V, 'cell'> : never;
export type VisualBody = WithoutCell<Visual>;
