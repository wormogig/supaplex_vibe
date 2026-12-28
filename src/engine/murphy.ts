import { CELLS, WIDTH } from '../formats/level.ts';
import {
  Dir, type Direction, DiskState, DOWN, ENEMY_TRAIL, isHorizontal, LEFT, MARGIN, Mark, offsetOf, RIGHT, RoundState,
  toSigned, UP, word,
} from './cells.ts';
import { loosenOrangeDisk } from './devices.ts';
import type { MurphyAction } from './events.ts';
import { explode } from './explosions.ts';
import { Key } from './keys.ts';
import { DURATION, EATEN_INFOTRON_STATE, murphyState, TARGET_STATE } from './murphy-state.ts';
import { leaveMurphy } from './round.ts';
import { T } from './tiles.ts';
import { LEVEL_END_DELAY, type World } from './world.ts';

/** How many frames to push before the object moves. */
const PUSH_DELAY = 8;
const PLANT_DELAY = 0x40;
/** From this moment the disk is visible in Murphy's hands. */
const PLANT_VISIBLE = 0x20;
/** An explosion can be walked out of when it is burning out. */
const EXPLOSION_COOLED = 4;

/** Boredom: counted once every four frames. */
const YAWNS = [500, 1000, 1600];
const YAWN_LENGTH = 22;
const SLEEP_START = 1622;
const SLEEP_END = 1654;
const IDLE_AFTER_TERMINAL = 10;
const IDLE_WITHOUT_SUPPORT = 0x24;

type PushAction = 'pushZonk' | 'pushYellowDisk' | 'pushOrangeDisk';
const PUSHED: Record<PushAction, number> = {
  pushZonk: T.Zonk, pushYellowDisk: T.YellowDisk, pushOrangeDisk: T.OrangeDisk,
};

export class Murphy {
  cell: number;
  /** Where Murphy was at the start of the frame: the explosion is centred there if he dies. */
  blastCell: number;
  private readonly w: World;
  private key: number = Key.None;
  private facingLeft = false;
  private idleTicks = 0;
  private spaceReleased = false;
  private action: MurphyAction = 'walk';
  private dir: Direction = Dir.Up;
  private frame = 0;
  private delay = 0;

  constructor(w: World) {
    this.w = w;
    this.cell = this.blastCell = MARGIN + Math.max(0, w.level.tiles.indexOf(T.Murphy));
  }

  /** exe:5e40 */
  update(key: number): void {
    const { w, cell: p } = this;
    if (w.tile(p) !== T.Murphy) return;
    this.key = key;
    this.blastCell = p;
    if (w.at(p) !== T.Murphy) {
      this.animate();
      return;
    }
    const falling = this.isFalling();
    if (key === Key.None) {
      this.spaceReleased = true;
      if (falling) this.enter('walk', Dir.Down);
      else this.idle();
      return;
    }
    const effective = falling && !this.isDigging(key) ? Key.Down : key;
    if (effective === Key.Space) {
      this.plantRedDisk();
      return;
    }
    this.spaceReleased = false;
    if (effective > Key.SnapRight) return;
    const dir = ((effective - 1) & 3) as Direction;
    if (dir === Dir.Left) this.facingLeft = true;
    if (dir === Dir.Right) this.facingLeft = false;
    if (effective <= Key.Right) this.go(dir, effective);
    else this.snap(dir);
  }

  private isFalling(): boolean {
    const { w, cell: p } = this;
    const above = w.tile(p + UP);
    const held = above === T.PortUp || above === T.PortVertical || above === T.PortCross;
    return w.gravity !== 0 && !held && w.isEmpty(p + DOWN);
  }

  /** Under gravity Murphy can hold on only by digging into base. */
  private isDigging(key: number): boolean {
    return (key === Key.Up || key === Key.Left || key === Key.Right)
      && this.w.at(this.cell + offsetOf((key - 1) as Direction)) === T.Base;
  }

  // --------------------------------------------------------------- decisions

  private go(dir: Direction, key: number): void {
    const { w, cell: p } = this;
    const q = p + offsetOf(dir);
    // The repeat is needed if touch() has cleared a burnt-out explosion.
    do {
      const cell = w.at(q);
      const t = w.tile(q);
      const farFree = w.isEmpty(q + offsetOf(dir));
      // On the left the original compares disks together with their state, on the other sides only the tile.
      const disk = dir === Dir.Left ? cell : t;
      if (cell === T.Space) return this.enter('walk', dir);
      if (cell === T.Base || t === T.Bug) return this.dig(dir);
      if (cell === T.Infotron) return this.collect(dir);
      if (cell === T.Exit) return this.exit();
      if (t === T.Terminal) return this.useTerminal(dir);
      if (isPort(t, dir)) return farFree ? this.enterPort(dir) : undefined;
      if (disk === T.RedDisk) return this.takeRedDisk(dir);
      if (disk === T.YellowDisk) return farFree ? this.push('pushYellowDisk', dir) : undefined;
      if (isHorizontal(dir) && (cell === T.Zonk || cell === T.OrangeDisk)) {
        // An object with nothing under it cannot be pushed to the right.
        if (!farFree || (dir === Dir.Right && w.isEmpty(q + DOWN))) return;
        return this.push(cell === T.Zonk ? 'pushZonk' : 'pushOrangeDisk', dir);
      }
    } while (this.touch(q, key));
  }

  /** The action with Space: eat a neighbouring cell without moving. */
  private snap(dir: Direction): void {
    const { w, cell: p } = this;
    const q = p + offsetOf(dir);
    const t = w.tile(q);
    if (w.at(q) === T.Base || t === T.Bug) {
      if (!this.tameBug(q)) return;
      this.look(dir);
      w.play('base');
      this.start('snapBase', dir);
    } else if (w.at(q) === T.Infotron) {
      this.look(dir);
      w.play('infotron');
      w.setState(q, EATEN_INFOTRON_STATE);
      this.start('snapInfotron', dir);
    } else if (t === T.Terminal) {
      this.useTerminal(dir);
    } else if (t === T.RedDisk) {
      w.setState(q, TARGET_STATE);
      this.start('snapRedDisk', dir);
    }
  }

  // -------------------------------------------------------------- actions

  /** Marks Murphy's cell with the state of the action and shows the first frame. */
  private start(action: MurphyAction, dir: Direction, delay = 0): void {
    this.w.setState(this.cell, murphyState(action, dir));
    this.action = action;
    this.dir = dir;
    this.frame = 0;
    this.delay = delay;
    this.animate();
  }

  /** Moves to the next cell at once; the animation catches up. */
  private enter(action: MurphyAction, dir: Direction): void {
    const { w } = this;
    w.set(this.cell, word(TARGET_STATE, T.Space));
    this.cell += offsetOf(dir);
    w.set(this.cell, T.Murphy);
    this.start(action, dir);
  }

  private dig(dir: Direction): void {
    if (!this.tameBug(this.cell + offsetOf(dir))) return;
    this.w.play('base');
    this.enter('dig', dir);
  }

  /** false: the bug was sparking and Murphy blew up. */
  private tameBug(q: number): boolean {
    const { w } = this;
    if (w.at(q) === T.Base) return true;
    if (toSigned(w.state(q)) >= 0) {
      explode(w, this.cell);
      return false;
    }
    w.set(q, T.Base);
    return true;
  }

  private collect(dir: Direction): void {
    this.w.play('infotron');
    this.enter('collect', dir);
  }

  private exit(): void {
    const { w } = this;
    if (w.infotronsLeft !== 0) return;
    w.play('exit');
    w.won = true;
    w.endCountdown = LEVEL_END_DELAY;
    this.start('exit', Dir.Up);
  }

  private useTerminal(dir: Direction): void {
    const { w } = this;
    this.look(dir);
    if (w.terminalUsed) {
      this.idleTicks = IDLE_AFTER_TERMINAL;
      return;
    }
    w.show(this.cell + offsetOf(dir), { kind: 'terminalUsed' });
    w.terminalUsed = true;
    for (let p = MARGIN; p < MARGIN + CELLS; p++) if (w.tile(p) === T.YellowDisk) explode(w, p);
  }

  private enterPort(dir: Direction): void {
    this.w.setState(this.cell + 2 * offsetOf(dir), TARGET_STATE);
    this.start('port', dir);
  }

  private takeRedDisk(dir: Direction): void {
    if (isHorizontal(dir)) {
      this.enter('takeRedDisk', dir);
    } else {
      this.w.setState(this.cell + offsetOf(dir), TARGET_STATE);
      this.start('takeRedDisk', dir);
    }
  }

  private push(action: PushAction, dir: Direction): void {
    const { w, cell: p } = this;
    // The mark of the occupied cell; for an orange disk pushed right the original uses the zonk mark.
    const mark = action === 'pushOrangeDisk' && dir === Dir.Right ? T.Zonk : PUSHED[action];
    w.setState(p + 2 * offsetOf(dir), mark);
    w.show(p, { kind: 'murphyPose', pose: dir === Dir.Left ? 'pushLeft' : 'pushRight' });
    this.start(action, dir, PUSH_DELAY);
  }

  /** exe:62e2 */
  private plantRedDisk(): void {
    const { w } = this;
    if (w.redDisks === 0 || w.redDiskFuse !== 0 || !this.spaceReleased) return;
    w.redDiskFuse = 1;
    w.redDiskCell = this.cell;
    this.start('plantRedDisk', Dir.Up, PLANT_DELAY);
  }

  /** exe:74b7: Murphy has run into a cell; true means the cell is cleared and the move must be repeated. */
  private touch(q: number, key: number): boolean {
    const { w } = this;
    const cell = w.at(q);
    const t = w.tile(q);
    const s = w.state(q);
    if (cell === Mark.Vacated || cell === Mark.RollTail || s === 0) return false;
    if (t >= T.OrangeDisk && t <= T.PortUp) return false;
    if (t === T.Zonk && isHarmlessZonk(s & 0xf0, key)) return false;
    if (t === T.Explosion && s >= EXPLOSION_COOLED && toSigned(s) >= 0) {
      w.set(q, T.Space);
      return true;
    }
    explode(w, q);
    return false;
  }

  private look(dir: Direction): void { this.w.show(this.cell, { kind: 'murphyLook', dir }); }
  private stand(): void { this.w.show(this.cell, { kind: 'murphyPose', pose: 'stand' }); }

  /** exe:5ea6 */
  private idle(): void {
    const { w, cell: p } = this;
    if (w.frame & 3) return;
    const n = ++this.idleTicks;
    if (n === 4) {
      this.stand();
      return;
    }
    for (const start of YAWNS) {
      if (n <= start) return;
      if (n <= start + YAWN_LENGTH) {
        w.show(p, { kind: 'murphyYawn', phase: (n - start) >> 1 });
        return;
      }
    }
    if (n > SLEEP_END) return;
    const phase = (n - SLEEP_START) >> 4;
    if (!w.isEmpty(p + LEFT)) w.show(p, { kind: 'murphySleep', toLeft: true, phase });
    else if (!w.isEmpty(p + RIGHT)) w.show(p, { kind: 'murphySleep', toLeft: false, phase });
    else this.idleTicks = IDLE_WITHOUT_SUPPORT;
  }

  // -------------------------------------------------------- progress and completion

  /** exe:6c2b */
  private animate(): void {
    const { w, action, dir, cell } = this;
    this.idleTicks = 0;
    if (this.delay > 0) {
      if (--this.delay === 0) w.play('push');
      if (action === 'plantRedDisk') this.holdRedDisk();
      else this.holdPush(PUSHED[action as PushAction]);
      return;
    }
    w.show(cell, { kind: 'murphyMove', action, dir, facingLeft: this.facingLeft, frame: this.frame });
    if (++this.frame < DURATION[action](dir)) return;
    w.setState(cell, 0);
    this.finish();
  }

  /** During the delay the key must be held, otherwise the push is cancelled. */
  private holdPush(pushed: number): void {
    const { w, cell: p } = this;
    const step = offsetOf(this.dir);
    if (this.key === this.dir + 1 && w.at(p + step) === pushed) return;
    w.set(p, T.Murphy);
    w.set(p + step, pushed);
    w.clear(p + 2 * step);
    this.stand();
  }

  private holdRedDisk(): void {
    const { w, cell: p } = this;
    if (this.key !== Key.Space) {
      w.set(p, T.Murphy);
      w.redDiskFuse = 0;
      this.stand();
    } else if (this.delay <= PLANT_VISIBLE) {
      w.show(p, { kind: 'murphyPose', pose: 'plantRedDisk' });
    }
  }

  /** exe:6d4c: consequences of a completed action. */
  private finish(): void {
    const { w, cell: p, dir, action } = this;
    const step = offsetOf(dir);
    switch (action) {
      case 'collect':
        this.countInfotron();
        this.arrive();
        break;
      case 'walk': case 'dig':
        this.arrive();
        break;
      case 'snapInfotron':
        this.countInfotron();
        w.clear(p + step);
        break;
      case 'snapBase':
        w.clear(p + step);
        break;
      case 'snapRedDisk':
        w.clear(p + step);
        w.redDisks++;
        break;
      case 'takeRedDisk':
        if (isHorizontal(dir)) {
          w.clear(p - step);
          w.set(p, T.Murphy);
        } else {
          this.moveTo(p + step);
        }
        w.redDisks++;
        break;
      case 'pushZonk': case 'pushYellowDisk': case 'pushOrangeDisk':
        this.finishPush(action);
        break;
      case 'port':
        this.moveTo(p + 2 * step);
        if (w.state(p + step) === 1) this.applySpecialPort(p + step);
        break;
      case 'plantRedDisk':
        w.set(p, T.Murphy);
        w.redDiskFuse = 2;
        w.redDisks--;
        w.play('push');
        break;
      case 'exit':
        w.finished = true;
        break;
    }
  }

  private countInfotron(): void { if (this.w.infotronsLeft > 0) this.w.infotronsLeft--; }

  private arrive(): void {
    const { w, cell: p, dir } = this;
    w.set(p, T.Murphy);
    // After a step down, the cell above Murphy is simply freed.
    if (dir === Dir.Down) w.clear(p + UP);
    else leaveMurphy(w, p - offsetOf(dir));
  }

  private moveTo(p: number): void {
    this.w.clear(this.cell);
    this.w.set(p, T.Murphy);
    this.cell = p;
  }

  private finishPush(action: PushAction): void {
    const { w } = this;
    const step = offsetOf(this.dir);
    const pushed = this.cell + 2 * step;
    this.moveTo(this.cell + step);
    w.set(pushed, PUSHED[action]);
    const below = w.tile(pushed + DOWN);
    // exe:6f5e: a pushed zonk crushes an enemy below it.
    if (action === 'pushZonk' && (below === T.SnikSnak || below === ENEMY_TRAIL)) explode(w, pushed + DOWN);
    if (action === 'pushOrangeDisk' && this.dir === Dir.Right && w.isEmpty(pushed + DOWN)) {
      loosenOrangeDisk(w, pushed, DiskState.Loosened);
    }
  }

  /** exe:7570 */
  private applySpecialPort(p: number): void {
    const { w } = this;
    const port = w.level.specialPorts.find(s => MARGIN + s.y * WIDTH + s.x === p);
    if (!port) return;
    w.gravity = port.gravity;
    w.zonksFrozen = port.freezeZonks === 2;
    w.enemiesFrozen = port.freezeEnemies === 1;
  }
}

function isPort(t: number, dir: Direction): boolean {
  switch (t) {
    case T.PortCross: return true;
    case T.PortVertical: return !isHorizontal(dir);
    case T.PortHorizontal: return isHorizontal(dir);
    case T.PortUp: return dir === Dir.Up;
    case T.PortLeft: return dir === Dir.Left;
    case T.PortDown: return dir === Dir.Down;
    case T.PortRight: return dir === Dir.Right;
    default: return false;
  }
}

/** A moving zonk does not blow Murphy up if it is leaving in the same direction or has not landed yet. */
function isHarmlessZonk(motion: number, key: number): boolean {
  if (key !== Key.Left && key !== Key.Right) return false;
  if (motion === RoundState.AboutToFall || motion === RoundState.WaitingBelow) return true;
  return key === Key.Left
    ? motion === RoundState.RollingLeft || motion === RoundState.TiltLeft
    : motion === RoundState.RollingRight || motion === RoundState.TiltRight;
}
