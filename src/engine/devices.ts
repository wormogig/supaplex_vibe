// Disks, terminals and bugs.
import { DiskState, DOWN, LEFT, RIGHT, toSigned, UP } from './cells.ts';
import { explode } from './explosions.ts';
import { T } from './tiles.ts';
import type { World } from './world.ts';

const RED_DISK_BURNS = 0x28;
/** How rarely the terminal screen flickers before and after activation. */
const TERMINAL_IDLE_MASK = 0x7f;
const TERMINAL_USED_MASK = 7;
const BUG_PHASES = 14;
const NEIGHBOURS = [UP + LEFT, UP, UP + RIGHT, LEFT, RIGHT, DOWN + LEFT, DOWN, DOWN + RIGHT];

/** exe:27af */
export function updateOrangeDisk(w: World, p: number): void {
  const s = w.state(p);
  if (toSigned(s) < DiskState.Loosened) {
    if (w.isEmpty(p + DOWN)) loosenOrangeDisk(w, p, DiskState.Loosened);
  } else if (s < DiskState.Falling) {
    if (w.isEmpty(p + DOWN)) w.set(p, T.OrangeDisk);
    else w.setState(p, s + 1 === DiskState.Loosened + 2 ? DiskState.Falling : s + 1);
  } else {
    w.show(p, { kind: 'fall', tile: T.OrangeDisk, phase: s & 7 });
    if ((s + 1) & 7) w.setState(p, s + 1);
    else landOrangeDisk(w, p);
  }
}

export function loosenOrangeDisk(w: World, p: number, state: number): void {
  w.setState(p, state);
  w.setState(p + DOWN, DiskState.SpaceBelow);
}

function landOrangeDisk(w: World, p: number): void {
  const q = p + DOWN;
  w.set(p, T.Space);
  w.set(q, T.OrangeDisk);
  if (w.isEmpty(q + DOWN)) loosenOrangeDisk(w, q, DiskState.Falling);
  else if (w.tile(q + DOWN) !== T.Explosion) explode(w, q);
}

/** exe:2c40: a red disk left by Murphy. */
export function updateRedDisk(w: World): void {
  if (w.redDiskFuse <= 1) return;
  if (w.isEmpty(w.redDiskCell)) w.set(w.redDiskCell, T.RedDisk);
  w.show(w.redDiskCell, { kind: 'redDisk' });
  if (++w.redDiskFuse < RED_DISK_BURNS) return;
  explode(w, w.redDiskCell);
  w.redDiskFuse = 0;
}

/** exe:247f */
export function updateTerminal(w: World, p: number): void {
  const s = toSigned((w.state(p) + 1) & 0xff);
  if (s <= 0) {
    w.setState(p, s);
    return;
  }
  w.setState(p, -(w.random() & (w.terminalUsed ? TERMINAL_USED_MASK : TERMINAL_IDLE_MASK)));
  w.show(p, { kind: 'terminalScroll' });
}

/** exe:23ea: a negative state means the bug is not sparking and can be eaten. */
export function updateBug(w: World, p: number): void {
  if (w.frame & 3) return;
  let s = toSigned((w.state(p) + 1) & 0xff);
  if (s >= BUG_PHASES) s = -((w.random() & 0x3f) + 0x20);
  w.setState(p, s);
  if (s < 0) return;
  if (NEIGHBOURS.some(d => w.tile(p + d) === T.Murphy)) w.play('bug');
  w.show(p, { kind: 'bug', phase: s });
}
