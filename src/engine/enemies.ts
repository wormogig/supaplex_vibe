// Snik snaks (exe:75b0) and electrons (exe:7a6f): they follow the wall on their left.
import { Dir, type Direction, ENEMY_TRAIL, LEFT, Mark, offsetOf, RIGHT, turn, UP, word } from './cells.ts';
import { explode } from './explosions.ts';
import { isInPort } from './murphy-state.ts';
import { T } from './tiles.ts';
import type { World } from './world.ts';

/** Below 16: turning in place (clockwise from 8); then 8 motion phases per direction. */
const CLOCKWISE = 8;
const MOVING = 0x10;
const MOVING_END = 0x30;
const PHASES = 8;
const LEAVE_PHASE = 7;

const movingState = (dir: Direction) => MOVING + dir * PHASES;

/** The first motion when the level is loaded. */
export function launchEnemy(w: World, p: number, t: number): void {
  if (w.isEmpty(p + LEFT)) {
    w.setState(p, 1);
  } else if (w.isEmpty(p + UP)) {
    w.set(p + UP, word(movingState(Dir.Up), t));
    w.set(p, Mark.Vacated);
  } else if (w.isEmpty(p + RIGHT)) {
    w.set(p + RIGHT, word(movingState(Dir.Right), t));
    w.set(p, Mark.Vacated);
  }
}

export function updateEnemy(w: World, p: number, t: number): void {
  if (w.enemiesFrozen) return;
  const s = w.state(p);
  if (s < MOVING) {
    turnInPlace(w, p, t, s);
    return;
  }
  if (s >= MOVING_END) return;
  const dir = ((s - MOVING) >> 3) as Direction;
  const phase = s & 7;
  w.show(p, { kind: 'enemyMove', tile: t, dir, phase });
  if (phase + 1 === LEAVE_PHASE) w.clear(p - offsetOf(dir));
  if (phase + 1 < PHASES) w.setState(p, s + 1);
  else chooseDirection(w, p, t, dir);
}

function turnInPlace(w: World, p: number, t: number, s: number): void {
  const clockwise = (s & CLOCKWISE) !== 0;
  const phase = s & 7;
  const tick = w.frame & 3;
  if (tick === 0) {
    w.show(p, { kind: 'enemyTurn', tile: t, clockwise, phase });
    w.setState(p, ((phase + 1) & 7) | (s & CLOCKWISE));
    return;
  }
  // An enemy can set off only when it faces straight.
  if (tick !== 3 || (phase & 1)) return;
  const dir = turn(Dir.Up, clockwise ? -(phase >> 1) : phase >> 1);
  const q = p + offsetOf(dir);
  if (w.isEmpty(q)) depart(w, p, t, dir);
  // Snik snaks do not touch Murphy while he passes through a port.
  else if (w.tile(q) === T.Murphy && (t === T.Electron || !isInPort(w.state(q)))) explode(w, p);
}

function depart(w: World, p: number, t: number, dir: Direction): void {
  w.set(p, word(dir + 1, ENEMY_TRAIL));
  w.set(p + offsetOf(dir), word(movingState(dir), t));
}

/** Left, straight, right, back. */
function chooseDirection(w: World, p: number, t: number, dir: Direction): void {
  w.set(p, t);
  const beckons = (d: Direction) => w.isEmpty(p + offsetOf(d)) || w.tile(p + offsetOf(d)) === T.Murphy;
  const ahead = p + offsetOf(dir);
  const turnLeft = 2 * dir + 1;
  if (beckons(turn(dir, 1))) w.setState(p, turnLeft);
  else if (w.isEmpty(ahead)) depart(w, p, t, dir);
  else if (w.tile(ahead) === T.Murphy) explode(w, p);
  else if (beckons(turn(dir, -1))) w.setState(p, CLOCKWISE + 2 * turn(Dir.Up, -dir) + 1);
  else w.setState(p, turnLeft);
}
