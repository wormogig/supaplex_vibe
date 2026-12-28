// Turns engine events into the picture of the field and moves the camera after Murphy.
import { Dir } from '../engine/cells.ts';
import type { Visual } from '../engine/events.ts';
import { T } from '../engine/tiles.ts';
import { WIDTH, type Level } from '../formats/level.ts';
import { rom } from './rom.ts';
import { ENEMY, FALL, murphyAnimation, POSE, ROLL_LEFT, ROLL_RIGHT, SPRITE } from './sprites.ts';
import { type GameGraphics, STRIDE, Video } from './video.ts';

/** Vertically moving objects are drawn with two empty rows that erase their trail. */
const TALL = 18;

type MurphyMove = Extract<Visual, { kind: 'murphyMove' }>;
type EnemyMove = Extract<Visual, { kind: 'enemyMove' }>;

export class FieldRenderer {
  readonly video: Video;
  /** Murphy's position in field pixels. */
  murphyX: number;
  murphyY: number;

  constructor(graphics: GameGraphics, level: Level) {
    this.video = new Video(graphics);
    this.video.drawField(level.tiles);
    const start = Math.max(0, level.tiles.indexOf(T.Murphy));
    this.murphyX = (start % WIDTH) * 16;
    this.murphyY = Math.floor(start / WIDTH) * 16;
  }

  apply(visuals: readonly Visual[]): void { for (const v of visuals) this.show(v); }

  private show(v: Visual): void {
    switch (v.kind) {
      case 'fall': return this.draw(v.cell, FALL[v.tile]!, 2, TALL, v.phase * 2);
      case 'roll': return this.draw(v.cell, (v.toLeft ? ROLL_LEFT : ROLL_RIGHT)[v.tile]! + v.phase * 2, 4);
      case 'enemyTurn': return this.draw(v.cell, ENEMY[v.tile]! + (v.phase + (v.clockwise ? 8 : 0)) * 2);
      case 'enemyMove': return this.moveEnemy(v);
      case 'explosion':
        return this.draw(v.cell, (v.leavesInfotron ? SPRITE.explosionToInfotron : SPRITE.explosion) + v.phase * 2);
      case 'erase': return this.draw(v.cell, SPRITE.blank);
      case 'redDisk': return this.draw(v.cell, SPRITE.redDisk);
      case 'bug': return this.draw(v.cell, SPRITE.bug + v.phase * 2);
      case 'terminalScroll': return this.video.scrollTerminal(this.video.addressOf(v.cell));
      case 'terminalUsed': return this.draw(v.cell, SPRITE.terminalUsed);
      case 'murphyMove': return this.moveMurphy(v);
      case 'murphyPose': return this.draw(v.cell, POSE[v.pose]);
      case 'murphyLook': return this.draw(v.cell, SPRITE.murphyLook + v.dir * 2);
      case 'murphyYawn': return this.draw(v.cell, SPRITE.murphyYawn + v.phase * 2);
      case 'murphySleep':
        return this.draw(v.cell, (v.toLeft ? SPRITE.murphySleepLeft : SPRITE.murphySleepRight) + v.phase * 2);
    }
  }

  /** sprite is a place in the EXE table; width is in bytes of 8 pixels. */
  private draw(cell: number, sprite: number, width = 2, height = 16, dy = 0): void {
    this.video.copy(this.video.addressOf(cell) + dy * STRIDE, rom(sprite), width, height);
  }

  private moveEnemy({ cell, tile, dir, phase }: EnemyMove): void {
    const sprite = ENEMY[tile]! + (16 + dir * 8 + phase) * 2;
    if (dir === Dir.Up) this.draw(cell + WIDTH, sprite, 2, TALL, -2 * (phase + 1));
    else if (dir === Dir.Down) this.draw(cell - WIDTH, sprite, 2, TALL, 2 * phase);
    else this.draw(dir === Dir.Left ? cell : cell - 1, sprite, 4);
  }

  /** Animation description: offset, step, width, height, frame list, Murphy's shift per frame. */
  private moveMurphy({ cell, action, dir, facingLeft, frame }: MurphyMove): void {
    const table = murphyAnimation(action, dir, facingLeft);
    const field = (i: number) => rom(table + i * 2);
    const signed = (i: number) => (field(i) << 16) >> 16;
    const [step, width, height, frames] = [signed(1), field(2), field(3), field(4)];
    this.murphyX += signed(5);
    this.murphyY += signed(6);
    const inPort = action === 'port';
    const at = this.video.addressOf(cell) + signed(0) + (inPort ? 0 : step * frame);
    this.video.copy(at, rom(frames + frame * 2), width, height);
    // Parts of Murphy are visible on both sides of a port: the second sequence follows the first one.
    if (inPort) this.video.copy(at + step, rom(frames + (frame + 9) * 2), width, height);
  }
}
