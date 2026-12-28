// Zonks and infotrons: falling, rolling, hitting what is below.
import {
  DOWN, Dir, type Direction, ENEMY_TRAIL, isRound, LEFT, Mark, offsetOf, RIGHT, RoundState, UP, word,
} from './cells.ts';
import { explode } from './explosions.ts';
import { isPushingSideways } from './murphy-state.ts';
import { T } from './tiles.ts';
import type { World } from './world.ts';

/** The phase in which the abandoned cell is freed for its neighbours. */
const LEAVE_PHASE = 6;
const TAIL_PHASE = 4;
const PHASES = 8;
const TILT_PHASES = 2;
/** Explosion delay of an orange disk hit by a zonk. */
const DISK_FUSE = 6;

const canRollInto = (cell: number) => cell === T.Space || cell === Mark.Reserved || cell === Mark.RollTail;
const canStartRolling = (cell: number) => cell === T.Zonk || cell === T.Infotron;

/** exe:0d00 (zonk), exe:117a (infotron). */
export function updateRound(w: World, p: number, t: number): void {
  const frozen = t === T.Zonk && w.zonksFrozen;
  if (w.at(p) === t) {
    if (frozen) return;
    const below = w.at(p + DOWN);
    if (below === T.Space) w.setState(p, RoundState.AboutToFall);
    else if (!isRound(below) || !(tryTiltLeft(w, p) || tryTiltRight(w, p, t))) return;
  }
  const s = w.state(p);
  const motion = s & 0xf0;
  const phase = s & 15;
  // Freezing does not stop a fall or roll that has already begun.
  if (motion === RoundState.Falling) return fall(w, p, t, phase);
  if (motion === RoundState.RollingLeft) return roll(w, p, t, Dir.Left, phase);
  if (motion === RoundState.RollingRight) return roll(w, p, t, Dir.Right, phase);
  if (frozen) return;
  if (motion === RoundState.AboutToFall) loosen(w, p, t, phase);
  else if (motion === RoundState.TiltLeft) tilt(w, p, t, Dir.Left, phase);
  else if (motion === RoundState.TiltRight) tilt(w, p, t, Dir.Right, phase);
  else if (motion === RoundState.WaitingBelow) fallFurther(w, p, t);
}

// ---------------------------------------------------------------- falling

function loosen(w: World, p: number, t: number, phase: number): void {
  if (phase + 1 < TILT_PHASES) {
    w.setState(p, RoundState.AboutToFall + phase + 1);
  } else if (w.isEmpty(p + DOWN)) {
    w.set(p, Mark.Vacated);
    w.set(p + DOWN, word(RoundState.Falling, t));
  }
}

function fallFurther(w: World, p: number, t: number): void {
  const below = w.at(p + DOWN);
  if (below !== T.Space && below !== Mark.FallingInto) return;
  w.set(p, Mark.Vacated);
  w.set(p + DOWN, word(RoundState.Falling + 1, t));
  w.show(p, { kind: 'fall', tile: t, phase: 0 });
}

function fall(w: World, p: number, t: number, phase: number): void {
  w.show(p + UP, { kind: 'fall', tile: t, phase: phase & 7 });
  const next = phase + 1;
  if (next < PHASES) {
    w.setState(p, RoundState.Falling + next);
    if (next === LEAVE_PHASE) leaveRound(w, p + UP, t);
    return;
  }
  w.setState(p, 0);
  if (t === T.Zonk) {
    if (!w.zonksFrozen) landZonk(w, p);
  } else {
    landInfotron(w, p);
  }
}

/** exe:0e42 */
function landZonk(w: World, p: number): void {
  const q = p + DOWN;
  const t = w.tile(q);
  if (keepFalling(w, p, T.Zonk)) return;
  if (t === T.Murphy) {
    if (isPushingSideways(w.state(q))) return;
    squashLeavingEnemy(w, q, LEFT);
    explode(w, q);
  } else if (t === T.SnikSnak || t === T.Electron) {
    explode(w, q);
  } else if (w.at(q) === word(Dir.Left + 1, ENEMY_TRAIL)) {
    squashLeavingEnemy(w, q, LEFT);
    explode(w, q);
  } else if (w.at(q) === word(Dir.Right + 1, ENEMY_TRAIL)) {
    squashLeavingEnemy(w, q, RIGHT);
    explode(w, q);
  } else if (w.at(q) === T.OrangeDisk) {
    w.fuses[q] = DISK_FUSE;
  } else {
    settle(w, p, T.Zonk);
  }
}

/** exe:1294 */
function landInfotron(w: World, p: number): void {
  const q = p + DOWN;
  const t = w.tile(q);
  if (keepFalling(w, p, T.Infotron)) return;
  if (t === T.Murphy) {
    if (!isPushingSideways(w.state(q))) explode(w, q);
  } else if (t === T.SnikSnak || t === T.Electron
    || w.at(q) === T.RedDisk || w.at(q) === T.YellowDisk || w.at(q) === T.OrangeDisk) {
    explode(w, q);
  } else {
    settle(w, p, T.Infotron);
  }
}

function keepFalling(w: World, p: number, t: number): boolean {
  const below = w.at(p + DOWN);
  if (below !== T.Space && below !== Mark.FallingInto) return false;
  w.set(p, word(RoundState.WaitingBelow, t));
  w.set(p + DOWN, Mark.FallingInto);
  return true;
}

/** A zonk has crushed an enemy that is already moving to the next cell. */
function squashLeavingEnemy(w: World, q: number, side: number): void {
  if (w.tile(q + side) === T.Electron) w.set(q, T.Electron);
  w.clear(q + side);
}

/** The object has landed; from a round support it rolls on at once. */
function settle(w: World, p: number, t: number): void {
  const q = p + DOWN;
  w.play('fall');
  if (!isRound(w.at(q))) return;
  if (canRollInto(w.at(q + LEFT))) {
    // If the left is blocked, the original falls through to the normal tilt rule and runs the first phase at once.
    if (!tryTiltLeft(w, p) && tryTiltRight(w, p, t)) updateRound(w, p, t);
  } else if (canRollInto(w.at(q + RIGHT)) && w.isEmpty(p + RIGHT)) {
    startTilt(w, p, Dir.Right);
  }
}

// ------------------------------------------------------------- rolling

function startTilt(w: World, p: number, dir: Direction): void {
  w.setState(p, dir === Dir.Left ? RoundState.TiltLeft : RoundState.TiltRight);
  w.set(p + offsetOf(dir), Mark.Reserved);
}

function tryTiltLeft(w: World, p: number): boolean {
  if (!canRollInto(w.at(p + DOWN + LEFT)) || !w.isEmpty(p + LEFT)) return false;
  startTilt(w, p, Dir.Left);
  return true;
}

function tryTiltRight(w: World, p: number, t: number): boolean {
  if (!canRollInto(w.at(p + DOWN + RIGHT))) return false;
  const belowFallingZonk = t === T.Zonk && w.at(p + RIGHT) === Mark.FallingInto && w.tile(p + UP + RIGHT) === T.Zonk;
  if (!w.isEmpty(p + RIGHT) && !belowFallingZonk) return false;
  startTilt(w, p, Dir.Right);
  return true;
}

function tilt(w: World, p: number, t: number, dir: Direction, phase: number): void {
  const toLeft = dir === Dir.Left;
  const side = offsetOf(dir);
  w.show(toLeft ? p + LEFT : p, { kind: 'roll', tile: t, toLeft, phase });
  if (phase + 1 < TILT_PHASES) {
    w.setState(p, w.state(p) + 1);
    return;
  }
  const beside = w.at(p + side);
  if (!w.isEmpty(p + side + DOWN) || (beside !== T.Space && beside !== Mark.Reserved)) return;
  w.set(p, Mark.Vacated);
  w.set(p + side, word((toLeft ? RoundState.RollingLeft : RoundState.RollingRight) + TILT_PHASES, t));
  w.set(p + side + DOWN, t === T.Zonk ? Mark.Vacated : Mark.FallingInto);
}

/** p is the cell the object is rolling into. */
function roll(w: World, p: number, t: number, dir: Direction, phase: number): void {
  const toLeft = dir === Dir.Left;
  const behind = p - offsetOf(dir);
  w.show(toLeft ? p : p + LEFT, { kind: 'roll', tile: t, toLeft, phase });
  const next = phase + 1;
  if (next === TAIL_PHASE) w.set(behind, Mark.RollTail);
  if (next < PHASES) {
    w.setState(p, w.state(p) + 1);
    if (next === LEAVE_PHASE) leaveRound(w, behind, t);
  } else if (t === T.Zonk) {
    w.set(p, Mark.Vacated);
    w.set(p + DOWN, word(RoundState.Falling, t));
  } else {
    w.set(p, word(RoundState.WaitingBelow, t));
  }
}

// ----------------------------------------------------- a cell has been freed

/** exe:164f, exe:16ca: the object has left the cell; a similar neighbour above may roll into it. */
function leaveRound(w: World, p: number, t: number): void {
  w.clear(p);
  const other = t === T.Zonk ? T.Infotron : T.Zonk;
  const free = w.isEmpty(p + UP) || (w.at(p + UP) === Mark.FallingInto && w.tile(p + 2 * UP) === other);
  if (free) rollFromAbove(w, p, cell => cell === t);
}

/** exe:1571: the same for a cell freed by Murphy. */
export function leaveMurphy(w: World, p: number): void {
  w.clear(p);
  const above = w.at(p + UP);
  if (canStartRolling(above)) w.setState(p + UP, RoundState.AboutToFall);
  else if (above === T.Space || above === Mark.FallingInto) rollFromAbove(w, p, canStartRolling);
}

function rollFromAbove(w: World, p: number, suits: (cell: number) => boolean): void {
  if (suits(w.at(p + UP + LEFT)) && isRound(w.at(p + LEFT))) startTilt(w, p + UP + LEFT, Dir.Right);
  else if (suits(w.at(p + UP + RIGHT)) && isRound(w.at(p + RIGHT))) startTilt(w, p + UP + RIGHT, Dir.Left);
}
