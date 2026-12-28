// The modern view: vector drawings, smooth motion, the field fills the window.
import { Dir, INFOTRON_BIT, toSigned } from '../engine/cells.ts';
import type { Engine } from '../engine/engine.ts';
import { T } from '../engine/tiles.ts';
import { type Level, WIDTH } from '../formats/level.ts';
import { msg } from '../i18n/index.ts';
import { FRAMES_PER_SECOND, type PanelInfo } from '../render/screen.ts';
import type { View } from '../ui/view.ts';
import * as art from './art.ts';
import { enemyHeading, FIELD, Scene, type Thing, UNITS } from './scene.ts';

/** This many cells are always visible, as in the classic view. A large window shows more. */
const MIN_COLUMNS = 20;
const MIN_ROWS = 11;
/** The bar below the field, in page pixels. */
const HUD_HEIGHT = 46;
/** Room for the hint line below the picture. */
const HINT_HEIGHT = 40;
const LOOK = [[0, -1], [-1, 0], [0, 1], [1, 0]] as const;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const isBase = (t: number) => t === T.Base || t === T.Bug;

export class ModernView implements View {
  readonly canvas: HTMLCanvasElement;
  readonly smooth = true;
  private readonly ctx: CanvasRenderingContext2D;
  private engine!: Engine;
  private level!: Level;
  private scene!: Scene;
  /** Drawings rendered in advance for the current cell size. */
  private sprites = new Map<string, HTMLCanvasElement>();
  private size = 0;
  private ratio = 1;
  private alpha = 1;
  /** Game time in seconds: it stops while paused. */
  private time = 0;
  private originX = 0;
  private originY = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
  }

  start(engine: Engine, level: Level): void {
    this.engine = engine;
    this.level = level;
    this.scene = new Scene(engine);
  }

  step(): void { this.scene.step(); }

  fit(): void {
    this.ratio = devicePixelRatio || 1;
    const [w, h] = [innerWidth, Math.max(200, innerHeight - HINT_HEIGHT)];
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.canvas.width = Math.round(w * this.ratio);
    this.canvas.height = Math.round(h * this.ratio);
    const size = Math.max(8, Math.floor(Math.min(this.canvas.width / MIN_COLUMNS, (this.canvas.height - HUD_HEIGHT * this.ratio) / MIN_ROWS)));
    if (size !== this.size) this.sprites.clear();
    this.size = size;
  }

  /** alpha is the progress from the previous game frame to the last one. */
  draw(info: PanelInfo, alpha: number): void {
    const { ctx, size, scene } = this;
    this.alpha = alpha;
    this.time = Math.max(0, this.engine.frame - 1 + alpha) / FRAMES_PER_SECOND;
    const viewW = this.canvas.width, viewH = this.canvas.height - Math.round(HUD_HEIGHT * this.ratio);
    const m = scene.murphy;
    const [mx, my] = [(m.x - m.dx * (1 - alpha)) / UNITS, (m.y - m.dy * (1 - alpha)) / UNITS];
    this.originX = camera(mx, viewW, FIELD.width, size);
    this.originY = camera(my, viewH, FIELD.height, size);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = art.FLOOR;
    ctx.fillRect(0, 0, viewW, this.canvas.height);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, viewW, viewH);
    ctx.clip();
    // One spare cell: an object can be recorded next to the place where it is seen.
    const x0 = Math.max(0, Math.floor(-this.originX / size) - 1), x1 = Math.min(FIELD.width, Math.ceil((viewW - this.originX) / size) + 1);
    const y0 = Math.max(0, Math.floor(-this.originY / size) - 1), y1 = Math.min(FIELD.height, Math.ceil((viewH - this.originY) / size) + 1);
    const later: Thing[] = [];
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const thing = scene.thingAt(x, y);
        if (!thing) continue;
        if (!this.drawStill(thing, x, y)) later.push(thing);
      }
    }
    this.drawEaten();
    if (scene.redDisk) this.drawRedDisk(scene.redDisk.cell, scene.redDisk.frames);
    later.filter(t => t.tile !== T.Explosion).forEach(t => this.drawThing(t));
    this.drawMurphy(mx, my);
    ctx.globalCompositeOperation = 'lighter';
    later.filter(t => t.tile === T.Explosion).forEach(t => this.drawBlast(t));
    ctx.restore();
    this.drawVignette(viewW, viewH);
    this.drawHud(info, viewH);
  }

  // ------------------------------------------------------------- drawings

  /** span is the width of the drawing in cells: glow needs extra room. */
  private sprite(name: string, span: number, paint: art.Paint): HTMLCanvasElement {
    let s = this.sprites.get(name);
    if (s) return s;
    s = document.createElement('canvas');
    s.width = s.height = Math.ceil(this.size * span);
    const c = s.getContext('2d')!;
    c.translate(s.width / 2, s.height / 2);
    c.scale(this.size / 100, this.size / 100);
    paint(c);
    this.sprites.set(name, s);
    return s;
  }

  /** x, y is a cell position, possibly fractional. */
  private put(s: HTMLCanvasElement, x: number, y: number, angle = 0, scale = 1): void {
    const { ctx, size } = this;
    const cx = this.originX + (x + 0.5) * size, cy = this.originY + (y + 0.5) * size;
    if (!angle && scale === 1) {
      ctx.drawImage(s, Math.round(cx - s.width / 2), Math.round(cy - s.height / 2));
      return;
    }
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    ctx.drawImage(s, -s.width / 2, -s.height / 2);
    ctx.restore();
  }

  private cycle(name: string, span: number, frames: number, seconds: number, shift: number, paint: (frame: number) => art.Paint): HTMLCanvasElement {
    const frame = Math.floor(((this.time / seconds + shift) % 1) * frames);
    return this.sprite(`${name}${frame}`, span, paint(frame));
  }

  /** Tiles that stay in place. false: the object is drawn later, over them. */
  private drawStill({ tile, state }: Thing, x: number, y: number): boolean {
    // In a level file the same code means a wall with a red lamp.
    if (tile === T.Explosion) return false;
    const cell = y * WIDTH + x;
    if (isBase(tile)) {
      // drawEaten draws the cell being eaten.
      if (this.scene.murphy.action?.name === 'snapBase' && this.targetCell() === cell) return true;
      this.drawBase(x, y);
      const phase = toSigned(state);
      if (tile === T.Bug && phase >= 0) this.put(this.sprite(`sparks${phase}`, 1.3, art.sparks(Math.min(phase, art.BUG_FRAMES - 1))), x, y);
      return true;
    }
    if (tile === T.Terminal) {
      const used = this.scene.usedTerminals.has(cell);
      const s = this.cycle(`terminal${used}`, 1, art.TERMINAL_FRAMES, used ? 1 : 4, (cell % 7) / 7, f => art.terminal(f, used));
      this.put(s, x, y);
      return true;
    }
    if (tile === T.Exit && this.engine.infotronsLeft === 0) {
      this.put(this.sprite('openExit', 1.4, art.openExit), x, y);
      return true;
    }
    if (tile === T.RedDisk || tile === T.YellowDisk || tile === T.OrangeDisk) return false;
    // The engine reduces walls and chips to one code, so the look is taken from the level.
    const look = tile === T.Wall || tile === T.Chip ? this.level.tiles[cell]! : tile;
    const paint = art.still(look) ?? art.still(tile);
    if (!paint) return false;
    this.put(this.sprite(`still${look}`, 1, paint), x, y);
    return true;
  }

  private drawBase(x: number, y: number): void {
    const { ctx, size } = this;
    const variant = (x * 7 + y * 13 + ((x * y) >> 2)) % art.BASE_VARIANTS;
    this.put(this.sprite(`base${variant}`, 1, art.base(variant)), x, y);
    // A light and a dark edge where the base ends.
    const left = Math.round(this.originX + x * size), top = Math.round(this.originY + y * size), edge = Math.max(1, Math.round(size * 0.06));
    const isOpen = (dx: number, dy: number) => {
      const tx = x + dx, ty = y + dy;
      return tx >= 0 && ty >= 0 && tx < FIELD.width && ty < FIELD.height && !isBase(this.engine.cell(tx, ty) & 0xff);
    };
    ctx.fillStyle = '#4fc08c';
    if (isOpen(0, -1)) ctx.fillRect(left, top, size, edge);
    if (isOpen(-1, 0)) ctx.fillRect(left, top, edge, size);
    ctx.fillStyle = '#052418';
    if (isOpen(0, 1)) ctx.fillRect(left, top + size - edge, size, edge);
    if (isOpen(1, 0)) ctx.fillRect(left + size - edge, top, edge, size);
  }

  private drawThing(t: Thing): void {
    const x = (t.x - t.dx * (1 - this.alpha)) / UNITS, y = (t.y - t.dy * (1 - this.alpha)) / UNITS;
    const shift = ((t.x * 3 + t.y * 5) % 31) / 31;
    switch (t.tile) {
      case T.Zonk:
        this.put(this.sprite('zonkBody', 1, art.zonkBody), x, y);
        // The angle depends only on the position: the stone rolls without slipping.
        this.put(this.sprite('zonkMarks', 1, art.zonkMarks), x, y, x * 2.1);
        this.put(this.sprite('zonkLight', 1, art.zonkLight), x, y);
        return;
      case T.Infotron: {
        const a = this.scene.murphy.action;
        const eaten = a?.name === 'snapInfotron' && t.x / UNITS + (t.y / UNITS) * WIDTH === this.targetCell();
        this.drawInfotron(x, y, eaten ? 1 - this.progress() : 1);
        return;
      }
      case T.Electron:
        this.put(this.cycle('electron', 1.3, art.ELECTRON_FRAMES, 0.7, 0, art.electron), x, y);
        return;
      case T.SnikSnak: {
        const swing = Math.abs(((this.time * 2.6 + shift) % 1) * 2 - 1);
        const frame = Math.round(swing * (art.SNIK_FRAMES - 1));
        const since = (((this.engine.frame - 1) & 3) + this.alpha) / 4;
        this.put(this.sprite(`snik${frame}`, 1.1, art.snikSnak(frame)), x, y, (-enemyHeading(t.state, since) * Math.PI) / 2);
        return;
      }
      default: {
        const a = this.scene.murphy.action;
        const eaten = t.tile === T.RedDisk && (a?.name === 'snapRedDisk' || a?.name === 'takeRedDisk')
          && t.x / UNITS + (t.y / UNITS) * WIDTH === this.targetCell();
        const paint = art.still(t.tile);
        if (paint) this.put(this.sprite(`still${t.tile}`, 1, paint), x, y, 0, eaten ? Math.max(0.01, 1 - this.progress()) : 1);
      }
    }
  }

  private drawInfotron(x: number, y: number, scale: number): void {
    if (scale <= 0) return;
    this.put(this.cycle('infotron', 1.2, art.INFOTRON_FRAMES, 1.6, ((Math.round(x) * 3 + Math.round(y) * 5) % 31) / 31, art.infotron), x, y, 0, scale);
  }

  private drawRedDisk(cell: number, frames: number): void {
    const x = cell % WIDTH, y = Math.floor(cell / WIDTH);
    const pulse = 1 + 0.12 * Math.sin(((frames + this.alpha) ** 1.5) / 4);
    this.put(this.sprite(`still${T.RedDisk}`, 1, art.redDisk), x, y, 0, pulse);
  }

  private drawBlast(t: Thing): void {
    const blue = (t.state & INFOTRON_BIT) !== 0;
    const phase = (t.state & 0x7f) + (((this.engine.frame - 1) & 3) + this.alpha) / 4;
    const frame = clamp(Math.floor((phase / 9) * art.BLAST_FRAMES), 0, art.BLAST_FRAMES - 1);
    const x = t.x / UNITS, y = t.y / UNITS;
    if (blue) this.drawInfotron(x, y, clamp((phase - 4) / 4, 0, 1));
    // Each cell has its own rotation, otherwise identical sparks form a grid.
    this.put(this.sprite(`blast${blue}${frame}`, 2.4, art.blast(frame, blue)), x, y, x * 2.3 + y * 4.1);
  }

  // --------------------------------------------------------------- Murphy

  private progress(): number {
    const a = this.scene.murphy.action;
    return a ? a.from + (a.to - a.from) * this.alpha : 0;
  }

  /** The cell Murphy acts on without moving. */
  private targetCell(): number {
    const a = this.scene.murphy.action;
    return a ? a.cell + LOOK[a.dir][0] + LOOK[a.dir][1] * WIDTH : -1;
  }

  /** What Murphy is eating: it is already gone from the field or about to go. */
  private drawEaten(): void {
    const a = this.scene.murphy.action;
    if (!a) return;
    const t = this.progress();
    const isSnap = a.name === 'snapBase';
    const cell = isSnap ? this.targetCell() : a.cell;
    const x = cell % WIDTH, y = Math.floor(cell / WIDTH);
    if (a.name === 'dig' || isSnap) {
      const { ctx, size } = this;
      const eaten = clamp(isSnap ? t : t - 0.15, 0, 1);
      const [dx, dy] = LOOK[a.dir];
      const left = this.originX + (x + (dx > 0 ? eaten : 0)) * size, top = this.originY + (y + (dy > 0 ? eaten : 0)) * size;
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, top, size * (dx ? 1 - eaten : 1), size * (dy ? 1 - eaten : 1));
      ctx.clip();
      this.drawBase(x, y);
      ctx.restore();
    } else if (a.name === 'collect') {
      this.drawInfotron(x, y, 1 - t);
    } else if (a.name === 'takeRedDisk' && (a.dir === Dir.Left || a.dir === Dir.Right) && t < 1) {
      this.put(this.sprite(`still${T.RedDisk}`, 1, art.redDisk), x, y, 0, Math.max(0.01, 1 - t));
    }
  }

  private drawMurphy(x: number, y: number): void {
    const { engine, scene } = this;
    if ((engine.cell(engine.murphyX, engine.murphyY) & 0xff) !== T.Murphy) return;
    const { pose, action } = scene.murphy;
    const t = this.progress();
    const face: art.Face = { lookX: 0, lookY: 0, mouth: 0, eyes: this.time % 3.7 < 0.13 ? 0 : 1 };
    let [scale, angle] = [1, 0];
    if (pose.kind === 'look' || pose.kind === 'push') [face.lookX, face.lookY] = LOOK[pose.dir];
    if (pose.kind === 'push') face.eyes = 0.55;
    if (pose.kind === 'yawn') {
      face.mouth = Math.sin((clamp(pose.phase, 0, 11) / 11) * Math.PI);
      face.eyes = 1 - 0.8 * face.mouth;
    }
    if (pose.kind === 'sleep') {
      face.eyes = clamp(0.5 - pose.phase * 0.25, 0, 1);
      angle = (pose.toLeft ? -1 : 1) * 0.12 * (pose.phase + 1);
    }
    if (action && /^(dig|collect|snap|take)/.test(action.name)) face.mouth = Math.abs(Math.sin(t * Math.PI * 2));
    if (action?.name === 'exit') { scale = Math.max(0.01, 1 - t); angle = t * 9; }

    const { ctx, size } = this;
    ctx.save();
    ctx.translate(this.originX + (x + 0.5) * size, this.originY + (y + 0.5) * size);
    ctx.scale((size / 100) * scale, (size / 100) * scale);
    ctx.rotate(angle);
    art.murphy(face)(ctx);
    if (pose.kind === 'holdDisk') {
      ctx.translate(0, 26);
      ctx.scale(0.5, 0.5);
      art.redDisk(ctx);
    }
    ctx.restore();
    // Inside a port Murphy passes through the pipe.
    if (action?.name === 'port') {
      const px = this.targetCell() % WIDTH, py = Math.floor(this.targetCell() / WIDTH);
      const thing = scene.thingAt(px, py);
      if (thing) this.drawStill(thing, px, py);
    }
  }

  // -------------------------------------------------------------- decoration

  private drawVignette(w: number, h: number): void {
    const { ctx } = this;
    const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.45, w / 2, h / 2, Math.hypot(w, h) * 0.58);
    g.addColorStop(0, '#00000000');
    g.addColorStop(1, '#00000080');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  private drawHud(info: PanelInfo, top: number): void {
    const { ctx, ratio } = this;
    const width = this.canvas.width / ratio, middle = HUD_HEIGHT / 2;
    ctx.save();
    ctx.translate(0, top);
    ctx.scale(ratio, ratio);
    ctx.fillStyle = '#11161e';
    ctx.fillRect(0, 0, width, HUD_HEIGHT);
    ctx.fillStyle = '#2b3644';
    ctx.fillRect(0, 0, width, 1);
    ctx.textBaseline = 'middle';
    const text = (s: string, x: number, color: string, align: CanvasTextAlign, font = '600 18px system-ui, sans-serif') => {
      ctx.font = font;
      ctx.textAlign = align;
      ctx.fillStyle = color;
      ctx.fillText(s, x, middle + 1);
      return ctx.measureText(s).width;
    };
    const number = text(String(info.levelNumber).padStart(3, '0'), 20, '#7f8fa3', 'left');
    text([info.title.replace(/^[-\s]+|[-\s]+$/g, ''), info.player && `(${info.player})`].filter(Boolean).join(' '), 32 + number, '#eef3f8', 'left');
    const seconds = Math.floor(info.frame / FRAMES_PER_SECOND);
    text(`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`, width / 2, '#eef3f8', 'center', '600 20px ui-monospace, monospace');
    const icon = (paint: art.Paint, x: number) => {
      ctx.save();
      ctx.translate(x, middle);
      ctx.scale(0.3, 0.3);
      paint(ctx);
      ctx.restore();
    };
    const left = info.infotronsLeft;
    const used = text(left ? String(left) : msg.exitOpen, width - 20, left ? '#8fd4ff' : '#3dff9a', 'right');
    icon(art.infotron(0), width - 42 - used);
    if (info.redDisks) {
      const x = width - 90 - used;
      icon(art.redDisk, x - 22 - text(String(info.redDisks), x, '#ff8a7a', 'right'));
    }
    ctx.restore();
  }
}

/** Field offset: Murphy stays in the middle, but the camera does not go past the edge. */
function camera(at: number, view: number, count: number, size: number): number {
  const field = count * size;
  if (field <= view) return Math.round((view - field) / 2);
  return Math.round(clamp(view / 2 - (at + 0.5) * size, view - field, 0));
}
