// The Supaplex game without graphics and sound. The order of updates, states and durations follow SUPAPLEX.EXE;
// notes such as "exe:1571" in the modules give the address of the matching procedure in the code segment.
import { CELLS, type Level, WIDTH } from '../formats/level.ts';
import { MARGIN, word } from './cells.ts';
import { updateBug, updateOrangeDisk, updateRedDisk, updateTerminal } from './devices.ts';
import { launchEnemy, updateEnemy } from './enemies.ts';
import type { Sound, Visual } from './events.ts';
import { explode, updateExplosion, updateFuses } from './explosions.ts';
import { Murphy } from './murphy.ts';
import { updateRound } from './round.ts';
import { T } from './tiles.ts';
import { LEVEL_END_DELAY, World } from './world.ts';

type Rule = (w: World, p: number, tile: number) => void;
const RULES = new Map<number, Rule>([
  [T.Zonk, updateRound],
  [T.Infotron, updateRound],
  [T.OrangeDisk, updateOrangeDisk],
  [T.SnikSnak, updateEnemy],
  [T.Electron, updateEnemy],
  [T.Terminal, updateTerminal],
  [T.Bug, updateBug],
  [T.Explosion, updateExplosion],
]);

export class Engine {
  private readonly w: World;
  private readonly murphy: Murphy;

  constructor(level: Level, seed = 0) {
    this.w = new World(level, seed);
    this.murphy = new Murphy(this.w);
    prepareCells(this.w);
  }

  get frame(): number { return this.w.frame; }
  get infotronsLeft(): number { return this.w.infotronsLeft; }
  get redDisks(): number { return this.w.redDisks; }
  get won(): boolean { return this.w.won; }
  get finished(): boolean { return this.w.finished; }
  get isDead(): boolean { return !this.w.won && this.w.endCountdown > 0; }
  /** Murphy is dead or has reached the exit; the last frames are running. */
  get isEnding(): boolean { return this.w.endCountdown > 0; }
  /** What to draw and what to play for the last frame. */
  get visuals(): readonly Visual[] { return this.w.visuals; }
  get sounds(): readonly Sound[] { return this.w.sounds; }

  /** The word of a field cell: tile and state. */
  cell(x: number, y: number): number { return this.w.at(MARGIN + y * WIDTH + x); }
  fuse(x: number, y: number): number { return this.w.fuses[MARGIN + y * WIDTH + x]!; }
  get murphyX(): number { return (this.murphy.cell - MARGIN) % WIDTH; }
  get murphyY(): number { return Math.floor((this.murphy.cell - MARGIN) / WIDTH); }

  /** A request to blow Murphy up. */
  giveUp(): void { if (this.w.endCountdown === 0) this.w.murphyHit = true; }

  step(key: number): void {
    const { w, murphy } = this;
    if (w.finished) return;
    w.visuals = [];
    w.sounds = [];
    murphy.update(key);
    updateObjects(w);
    if (w.murphyHit && w.endCountdown === 0) {
      w.murphyHit = false;
      explode(w, murphy.blastCell);
      w.endCountdown = LEVEL_END_DELAY;
    }
    updateRedDisk(w);
    updateFuses(w);
    w.frame = (w.frame + 1) & 0xffff;
    if (!w.finished && w.endCountdown > 0 && --w.endCountdown === 0) w.finished = true;
  }
}

/** exe:2276: first the list of active cells, then their updates in the same order. */
function updateObjects(w: World): void {
  const found: [p: number, tile: number, rule: Rule][] = [];
  for (let p = MARGIN + WIDTH + 1; p < MARGIN + CELLS - WIDTH - 1; p++) {
    const tile = w.tile(p);
    const rule = RULES.get(tile);
    if (rule) found.push([p, tile, rule]);
  }
  for (const [p, tile, rule] of found) {
    // An object processed earlier may have changed the cell.
    if (w.tile(p) === tile) rule(w, p, tile);
  }
}

/** exe:26bf: reduces similar tiles to one code and launches the enemies. */
function prepareCells(w: World): void {
  let infotrons = 0;
  for (let p = MARGIN; p < MARGIN + CELLS; p++) {
    const t = w.at(p);
    if (t === T.Infotron) infotrons++;
    else if (t === T.ChipLeft || t === T.ChipRight || t === T.ChipTop || t === T.ChipBottom) w.set(p, T.Chip);
    else if (t >= T.Hardware1 && t <= T.Hardware10) w.set(p, T.Wall);
    else if (t >= T.SpecialPortRight && t <= T.SpecialPortUp) w.set(p, word(1, t - T.SpecialPortRight + T.PortRight));
    else if (t === T.SnikSnak || t === T.Electron) launchEnemy(w, p, t);
  }
  w.infotronsLeft = (w.level.infotronsNeeded || infotrons) & 0xff;
}
