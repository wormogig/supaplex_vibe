// 3x3 explosions and chain reactions.
import { CELLS } from '../formats/level.ts';
import { DOWN, ELECTRON_BLAST, INFOTRON_BIT, LEFT, MARGIN, Mark, RIGHT, RoundState, UP, word } from './cells.ts';
import { T } from './tiles.ts';
import type { World } from './world.ts';

/** Frames until a disk or enemy touched by an explosion blows up. */
const CHAIN_DELAY = 13;
const LAST_PHASE = 8;

/** exe:294f. An electron leaves infotrons behind. */
export function explode(w: World, p: number): void {
  const centre = w.tile(p);
  if (centre === T.Wall) return;
  if (centre === T.Murphy) w.murphyHit = true;
  const electron = centre === T.Electron;
  const blast = electron ? ELECTRON_BLAST : T.Explosion;
  const delay = electron ? -CHAIN_DELAY : CHAIN_DELAY;
  // The order matters: neighbouring objects free each other's cells.
  for (const d of [UP + LEFT, UP, UP + RIGHT, LEFT, 0, RIGHT, DOWN + LEFT, DOWN, DOWN + RIGHT]) {
    if (d === 0) w.set(p, blast);
    else blastNeighbour(w, p + d, blast, delay);
  }
  w.play('explosion');
}

function blastNeighbour(w: World, p: number, blast: number, delay: number): void {
  switch (w.tile(p)) {
    case T.Wall:
      return;
    case T.Zonk: case T.Infotron:
      blastRound(w, p, blast);
      return;
    case T.Electron:
      // As in the original: next to an electron the sign of the delay is reversed.
      w.fuses[p] = -delay;
      w.set(p, ELECTRON_BLAST);
      return;
    case T.Murphy:
      w.murphyHit = true;
      break;
    case T.OrangeDisk: case T.YellowDisk: case T.SnikSnak:
      break;
    default:
      w.set(p, blast);
      return;
  }
  w.fuses[p] = delay;
  w.set(p, blast);
}

/** exe:2cd9, exe:2d49. Also frees the cells taken by the object's motion. */
function blastRound(w: World, p: number, blast: number): void {
  const zonk = w.tile(p) === T.Zonk;
  const motion = w.state(p) & 0xf0;
  w.set(p, blast);
  switch (motion) {
    case RoundState.Falling: case RoundState.WaitingBelow:
      erase(w, p + UP);
      if (w.at(p + DOWN) === Mark.FallingInto) erase(w, p + DOWN);
      break;
    case RoundState.RollingLeft: case RoundState.RollingRight:
      erase(w, p + (motion === RoundState.RollingLeft ? RIGHT : LEFT));
      if (zonk || w.at(p + DOWN) === Mark.FallingInto) erase(w, p + DOWN);
      break;
    case RoundState.TiltLeft:
      erase(w, p + LEFT);
      break;
    case RoundState.TiltRight:
      erase(w, p + RIGHT);
      break;
  }
}

function erase(w: World, p: number): void {
  if (w.tile(p) === T.Explosion) return;
  w.set(p, T.Space);
  w.show(p, { kind: 'erase' });
}

/** exe:2873 */
export function updateExplosion(w: World, p: number): void {
  if (w.frame & 3) return;
  const s = w.state(p);
  const leavesInfotron = (s & INFOTRON_BIT) !== 0;
  if (s === (INFOTRON_BIT | LAST_PHASE)) {
    w.set(p, T.Infotron);
    return;
  }
  w.setState(p, s + 1);
  w.show(p, { kind: 'explosion', leavesInfotron, phase: leavesInfotron ? s & 15 : s });
  if (s + 1 === LAST_PHASE) w.set(p, T.Space);
}

/** exe:2910 */
export function updateFuses(w: World): void {
  for (let p = MARGIN; p < MARGIN + CELLS; p++) {
    const f = w.fuses[p]!;
    if (f > 0) {
      w.fuses[p] = f - 1;
      if (f === 1) explode(w, p);
    } else if (f < 0) {
      w.fuses[p] = f + 1;
      if (f === -1) {
        w.set(p, word(0xff, T.Electron));
        explode(w, p);
      }
    }
  }
}
