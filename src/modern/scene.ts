// Where everything is, for the modern view. No drawing: only positions and how they changed in the last frame.
import { Dir, type Direction, DiskState, isHorizontal, RoundState, toSigned } from '../engine/cells.ts';
import type { Engine } from '../engine/engine.ts';
import type { MurphyAction, Visual } from '../engine/events.ts';
import { DURATION } from '../engine/murphy-state.ts';
import { T } from '../engine/tiles.ts';
import { HEIGHT, WIDTH } from '../formats/level.ts';

/** Positions are in eighths of a cell: objects move exactly one eighth per frame. */
export const UNITS = 8;
/** Steps by direction. */
export const LOOK = [[0, -1], [-1, 0], [0, 1], [1, 0]] as const;
const DX = [0, -1, 0, 1] as const;
const DY = [-1, 0, 1, 0] as const;
const ENEMY_MOVING = 0x10;
const ENEMY_MOVING_END = 0x30;

/** x, y: where the object is at the end of the frame; dx, dy: how far it moved during the frame. */
export interface Thing { tile: number; state: number; x: number; y: number; dx: number; dy: number }

export type Pose =
  | { kind: 'stand' }
  | { kind: 'look'; dir: Direction }
  | { kind: 'push'; dir: Direction }
  | { kind: 'holdDisk' }
  | { kind: 'yawn'; phase: number }
  | { kind: 'sleep'; toLeft: boolean; phase: number };

export interface MurphyView {
  x: number; y: number; dx: number; dy: number;
  pose: Pose;
  /** The action of this frame and its progress at the start and end of the frame. */
  action?: { name: MurphyAction; dir: Direction; from: number; to: number; cell: number };
}

const key = (x: number, y: number) => y * WIDTH * UNITS * 2 + x;

export class Scene {
  murphy: MurphyView = { x: 0, y: 0, dx: 0, dy: 0, pose: { kind: 'stand' } };
  readonly usedTerminals = new Set<number>();
  /** The cell with a burning red disk and how many frames it has burned. */
  redDisk: { cell: number; frames: number } | undefined;
  private engine: Engine;
  private moves = new Map<number, [dx: number, dy: number]>();

  constructor(engine: Engine) {
    this.engine = engine;
    this.step();
  }

  /** Called after every Engine.step. */
  step(): void {
    this.moves.clear();
    const burning = this.redDisk;
    this.redDisk = undefined;
    const { murphyX, murphyY } = this.engine;
    this.murphy = { x: murphyX * UNITS, y: murphyY * UNITS, dx: 0, dy: 0, pose: this.murphy.pose };
    for (const v of this.engine.visuals) {
      this.read(v);
      if (v.kind === 'redDisk') this.redDisk = { cell: v.cell, frames: burning?.cell === v.cell ? burning.frames + 1 : 0 };
    }
  }

  /** How much of Murphy's action is done; alpha is the part of the current frame that has passed. */
  progress(alpha: number): number {
    const a = this.murphy.action;
    return a ? a.from + (a.to - a.from) * alpha : 0;
  }

  /** The cell Murphy acts on without moving. */
  get targetCell(): number {
    const a = this.murphy.action;
    return a ? a.cell + LOOK[a.dir][0] + LOOK[a.dir][1] * WIDTH : -1;
  }

  /** undefined if there is nothing to draw. */
  thingAt(x: number, y: number): Thing | undefined {
    const word = this.engine.cell(x, y);
    const tile = word & 0xff, state = word >> 8;
    if (tile === T.Space || tile === T.Murphy || tile > T.ChipBottom) return undefined;
    const pushed = this.pushedOffset(x, y);
    const [ox, oy] = pushed ?? offset(tile, state);
    const thing = { tile, state, x: x * UNITS + ox, y: y * UNITS + oy, dx: 0, dy: 0 };
    const move = pushed ? [Math.sign(ox), Math.sign(oy)] : this.moves.get(key(thing.x, thing.y));
    if (move && (isMovable(tile) || pushed)) [thing.dx, thing.dy] = move as [number, number];
    return thing;
  }

  /** The object Murphy is pushing: until the push ends it is recorded in its old cell. */
  private pushedOffset(x: number, y: number): [number, number] | undefined {
    const a = this.murphy.action;
    if (!a || !a.name.startsWith('push') || a.to >= 1) return undefined;
    if (y * WIDTH + x !== a.cell + DX[a.dir] + DY[a.dir] * WIDTH) return undefined;
    return [DX[a.dir] * a.to * UNITS, DY[a.dir] * a.to * UNITS];
  }

  private moved(cell: number, dir: Direction, phase: number): void {
    const x = (cell % WIDTH) * UNITS + DX[dir] * (phase + 1), y = Math.floor(cell / WIDTH) * UNITS + DY[dir] * (phase + 1);
    // An object can both fall and start rolling in one frame: the shifts add up.
    const [px, py] = this.moves.get(key(x - DX[dir], y - DY[dir])) ?? [0, 0];
    this.moves.set(key(x, y), [px + DX[dir], py + DY[dir]]);
  }

  private read(v: Visual): void {
    const m = this.murphy;
    switch (v.kind) {
      case 'fall': return this.moved(v.cell, Dir.Down, v.phase);
      // The event names the left cell of the pair; an object rolling left comes from the right one.
      case 'roll': return this.moved(v.toLeft ? v.cell + 1 : v.cell, v.toLeft ? Dir.Left : Dir.Right, v.phase);
      case 'enemyMove': return this.moved(v.cell - DX[v.dir] - DY[v.dir] * WIDTH, v.dir, v.phase);
      case 'terminalUsed': this.usedTerminals.add(v.cell); return;
      case 'murphyLook': m.pose = { kind: 'look', dir: v.dir }; return;
      case 'murphyYawn': m.pose = { kind: 'yawn', phase: v.phase }; return;
      case 'murphySleep': m.pose = { kind: 'sleep', toLeft: v.toLeft, phase: v.phase }; return;
      case 'murphyPose':
        m.pose = v.pose === 'stand' ? { kind: 'stand' } : v.pose === 'plantRedDisk' ? { kind: 'holdDisk' }
          : { kind: 'push', dir: v.pose === 'pushLeft' ? Dir.Left : Dir.Right };
        return;
      case 'murphyMove': return this.moveMurphy(v.cell, v.action, v.dir, v.frame);
    }
  }

  private moveMurphy(cell: number, name: MurphyAction, dir: Direction, frame: number): void {
    const length = DURATION[name](dir);
    const from = frame / length, to = (frame + 1) / length;
    const x = (cell % WIDTH) * UNITS, y = Math.floor(cell / WIDTH) * UNITS;
    const place = (t: number): [number, number] => {
      const s = travel(name, dir, t) * UNITS;
      return [x + DX[dir] * s, y + DY[dir] * s];
    };
    const [x0, y0] = place(from), [x1, y1] = place(to);
    const pose: Pose = name.startsWith('push') ? { kind: 'push', dir } : name === 'exit' || name === 'plantRedDisk' ? { kind: 'stand' } : { kind: 'look', dir };
    this.murphy = { x: x1, y: y1, dx: x1 - x0, dy: y1 - y0, pose, action: { name, dir, from, to, cell } };
    // The last frame of a push: the object is already recorded in its new cell.
    if (name.startsWith('push') && to === 1) this.moved(cell + DX[dir] + DY[dir] * WIDTH, dir, UNITS - 1);
  }
}

/** How many cells Murphy is from the cell he is recorded in, at progress t of the action. */
function travel(name: MurphyAction, dir: Direction, t: number): number {
  switch (name) {
    // Already recorded in the new cell and catching up with it.
    case 'walk': case 'dig': case 'collect': return t - 1;
    case 'takeRedDisk': return isHorizontal(dir) ? t - 1 : t;
    case 'pushZonk': case 'pushYellowDisk': case 'pushOrangeDisk': return t;
    case 'port': return 2 * t;
    default: return 0;
  }
}

const isMovable = (t: number) => t === T.Zonk || t === T.Infotron || t === T.OrangeDisk || t === T.YellowDisk || t === T.SnikSnak || t === T.Electron;

/** Shift of an object from the cell it is recorded in, according to its state. */
function offset(tile: number, state: number): [number, number] {
  if (tile === T.Zonk || tile === T.Infotron) {
    const phase = state & 15;
    switch (state & 0xf0) {
      case RoundState.Falling: return [0, phase - UNITS];
      case RoundState.RollingLeft: return [UNITS - phase, 0];
      case RoundState.RollingRight: return [phase - UNITS, 0];
      case RoundState.TiltLeft: return [-phase, 0];
      case RoundState.TiltRight: return [phase, 0];
    }
  } else if (tile === T.OrangeDisk && toSigned(state) >= DiskState.Falling) {
    return [0, state & 7];
  } else if ((tile === T.SnikSnak || tile === T.Electron) && state >= ENEMY_MOVING && state < ENEMY_MOVING_END) {
    const dir = (state - ENEMY_MOVING) >> 3, left = UNITS - (state & 7);
    return [-DX[dir]! * left, -DY[dir]! * left];
  }
  return [0, 0];
}

/** Where an enemy faces, in quarter turns counterclockwise from up. since is the part of the turn, 0-1. */
export function enemyHeading(state: number, since: number): number {
  if (state >= ENEMY_MOVING) return (state - ENEMY_MOVING) >> 3;
  if (state === 0) return 0;
  const eighths = (state & 7) - 1 + since;
  return (state & 8 ? -eighths : eighths) / 2;
}

export const FIELD = { width: WIDTH, height: HEIGHT } as const;
