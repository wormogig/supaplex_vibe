import { LevelEditor } from '../editor/level-editor.ts';
import { T, TILE_COUNT } from '../engine/tiles.ts';
import { unpackImage } from '../formats/assets.ts';
import { checkLevel, isSpecialPort } from '../formats/level-check.ts';
import { HEIGHT, type Level, WIDTH } from '../formats/level.ts';
import { msg, onLanguage } from '../i18n/index.ts';
import { downloadLevel } from './level-files.ts';

const TILE = 16;
export interface EditorActions {
  /** Resolves to false if saving failed. */
  onSave(level: Level): Promise<boolean>;
  onPlay(level: Level): void;
  onClose(): void;
}
interface Cell { x: number; y: number }

export class EditorScreen {
  private readonly root: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly tiles: HTMLCanvasElement;
  private readonly buttons: HTMLElement[];
  private editor: LevelEditor | undefined;
  private actions: EditorActions | undefined;
  private tile: number = T.Base;
  private stroke: { last: Cell; tile: number } | undefined;
  private hover: Cell | undefined;
  private port: Cell | undefined;

  constructor(root: HTMLElement, fixed: Uint8Array, palette: Uint32Array) {
    this.root = root;
    this.canvas = root.querySelector('canvas')!;
    this.ctx = this.canvas.getContext('2d')!;
    this.tiles = drawTiles(fixed, palette);
    this.buttons = Array.from({ length: TILE_COUNT }, (_, t) => this.tileButton(t));
    root.querySelector('#tiles')!.append(...this.buttons);

    this.canvas.oncontextmenu = e => e.preventDefault();
    this.canvas.onpointerdown = e => this.startStroke(e);
    this.canvas.onpointermove = e => this.move(e);
    this.canvas.onpointerup = this.canvas.onpointercancel = () => this.endStroke();
    this.canvas.onpointerleave = () => { this.hover = undefined; this.draw(); };
    this.on('#ed-undo', () => this.travel('undo'));
    this.on('#ed-redo', () => this.travel('redo'));
    this.on('#ed-play', () => this.actions?.onPlay(this.editor!.level));
    this.on('#ed-download', () => downloadLevel(this.editor!.level));
    this.on('#ed-close', () => this.close());
    for (const id of ['title', 'gravity', 'freeze', 'needed']) this.field(id).onchange = () => this.readProperties();
    for (const id of ['port-gravity', 'port-zonks', 'port-enemies']) this.field(id).onchange = () => this.readPort();
    addEventListener('keydown', e => { if (!root.hidden) this.onKey(e); });
    onLanguage(() => {
      this.buttons.forEach((b, t) => { b.title = msg.tiles[t]!; });
      this.choose(this.tile);
    });
  }

  open(level: Level, actions: EditorActions): void {
    this.editor = new LevelEditor(level);
    this.actions = actions;
    this.show();
  }

  /** Returns to editing after a test game: undo history and the selected tile are kept. */
  show(): void {
    this.root.hidden = false;
    this.stroke = this.hover = this.port = undefined;
    this.say('');
    this.refresh();
  }

  hide(): void { this.root.hidden = true; }

  private close(): void {
    this.hide();
    this.actions?.onClose();
  }

  private on(selector: string, action: () => void): void { this.root.querySelector<HTMLElement>(selector)!.onclick = action; }
  private field(id: string): HTMLInputElement { return this.root.querySelector<HTMLInputElement>('#ed-' + id)!; }
  private say(text: string): void { this.root.querySelector('#ed-message')!.textContent = text; }

  private tileButton(t: number): HTMLElement {
    const button = document.createElement('button');
    const icon = document.createElement('canvas');
    icon.width = icon.height = TILE;
    icon.getContext('2d')!.drawImage(this.tiles, -t * TILE, 0);
    button.append(icon);
    button.onclick = () => this.choose(t);
    return button;
  }

  private choose(t: number): void {
    this.tile = t;
    this.buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === t)));
    this.root.querySelector('#ed-tile')!.textContent = msg.tiles[t]!;
  }

  // ---------------------------------------------------------------- mouse

  private cellAt(e: PointerEvent): Cell {
    const r = this.canvas.getBoundingClientRect();
    const at = (v: number, size: number, count: number) => Math.max(0, Math.min(count - 1, Math.floor((v / size) * count)));
    return { x: at(e.clientX - r.left, r.width, WIDTH), y: at(e.clientY - r.top, r.height, HEIGHT) };
  }

  private startStroke(e: PointerEvent): void {
    const cell = this.cellAt(e);
    const under = this.editor!.tileAt(cell.x, cell.y);
    if (e.button === 1 || e.altKey) {
      e.preventDefault();
      this.choose(under);
      return;
    }
    const tile = e.button === 2 ? T.Space : this.tile;
    this.canvas.setPointerCapture(e.pointerId);
    this.stroke = { last: cell, tile };
    // Clicking with the same port only selects it.
    if (tile !== under) this.editor!.beginChange();
    this.port = undefined;
    this.paintTo(cell);
  }

  private move(e: PointerEvent): void {
    this.hover = this.cellAt(e);
    if (this.stroke) this.paintTo(this.hover);
    else this.draw();
  }

  private paintTo(cell: Cell): void {
    const { last, tile } = this.stroke!;
    const refusal = this.editor!.line(last.x, last.y, cell.x, cell.y, tile);
    this.say(refusal ? msg.refusals[refusal.kind](...refusal.args) : '');
    this.stroke!.last = cell;
    this.draw();
  }

  private endStroke(): void {
    if (!this.stroke) return;
    const { x, y } = this.stroke.last;
    this.stroke = undefined;
    if (isSpecialPort(this.editor!.tileAt(x, y))) this.port = { x, y };
    this.changed();
  }

  // ------------------------------------------------------------ changes

  private onKey(e: KeyboardEvent): void {
    if (e.target instanceof HTMLInputElement && e.target.type !== 'checkbox') return;
    if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyZ' || e.code === 'KeyY')) {
      e.preventDefault();
      this.travel(e.code === 'KeyY' || e.shiftKey ? 'redo' : 'undo');
    } else if (e.code === 'Escape' && !e.defaultPrevented) {
      this.close();
    }
  }

  private travel(way: 'undo' | 'redo'): void {
    if (this.stroke) return;
    this.editor![way]();
    this.port = undefined;
    this.changed();
  }

  private readProperties(): void {
    const editor = this.editor!;
    editor.beginChange();
    editor.setProperties({
      title: this.field('title').value,
      gravity: this.field('gravity').checked ? 1 : 0,
      freezeZonks: this.field('freeze').checked ? 2 : 0,
      infotronsNeeded: Number(this.field('needed').value),
    });
    this.changed();
  }

  private readPort(): void {
    if (!this.port) return;
    this.editor!.beginChange();
    this.editor!.setPort(this.port.x, this.port.y, {
      gravity: this.field('port-gravity').checked ? 1 : 0,
      freezeZonks: this.field('port-zonks').checked ? 2 : 0,
      freezeEnemies: this.field('port-enemies').checked ? 1 : 0,
    });
    this.changed();
  }

  private changed(): void {
    this.refresh();
    const editor = this.editor!;
    void this.actions!.onSave(editor.level).then(saved => {
      if (!saved && this.editor === editor) this.say(msg.notSaved);
    });
  }

  // --------------------------------------------------------------- display

  private refresh(): void {
    const { level, canUndo, canRedo } = this.editor!;
    this.field('title').value = level.title.trimEnd();
    this.field('gravity').checked = level.gravity !== 0;
    this.field('freeze').checked = level.freezeZonks === 2;
    this.field('needed').value = String(level.infotronsNeeded);
    this.root.querySelector<HTMLButtonElement>('#ed-undo')!.disabled = !canUndo;
    this.root.querySelector<HTMLButtonElement>('#ed-redo')!.disabled = !canRedo;

    const port = this.port && this.editor!.portAt(this.port.x, this.port.y);
    this.root.querySelector<HTMLElement>('#ed-port')!.hidden = !port;
    if (port) {
      this.field('port-gravity').checked = port.gravity !== 0;
      this.field('port-zonks').checked = port.freezeZonks === 2;
      this.field('port-enemies').checked = port.freezeEnemies === 1;
    }

    const problems = checkLevel(level);
    this.root.querySelector<HTMLButtonElement>('#ed-play')!.disabled = problems.some(p => p.blocksPlay);
    this.root.querySelector('#ed-problems')!.replaceChildren(...problems.map(p => {
      const item = document.createElement('li');
      item.className = p.severity;
      item.textContent = msg.problems[p.kind](...p.args) + (p.x === undefined ? '' : ` (${p.x}, ${p.y})`);
      return item;
    }));
    this.draw();
  }

  private draw(): void {
    const { ctx, editor } = this;
    if (!editor) return;
    editor.level.tiles.forEach((t, i) => {
      ctx.drawImage(this.tiles, t * TILE, 0, TILE, TILE, (i % WIDTH) * TILE, Math.floor(i / WIDTH) * TILE, TILE, TILE);
    });
    if (this.port) this.frame(this.port, '#f0c000');
    if (this.hover) this.frame(this.hover, '#ffffff');
    this.root.querySelector('#ed-cell')!.textContent = this.hover
      ? `${this.hover.x}, ${this.hover.y}: ${msg.tiles[editor.tileAt(this.hover.x, this.hover.y)] ?? msg.unknownCell}` : '';
  }

  private frame({ x, y }: Cell, color: string): void {
    this.ctx.strokeStyle = color;
    this.ctx.strokeRect(x * TILE + 0.5, y * TILE + 0.5, TILE - 1, TILE - 1);
  }
}

/** All tiles in one strip. */
function drawTiles(fixed: Uint8Array, palette: Uint32Array): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = TILE_COUNT * TILE;
  canvas.height = TILE;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(canvas.width, TILE);
  new Uint32Array(image.data.buffer).set(Uint32Array.from(unpackImage(fixed, canvas.width, TILE), c => palette[c]!));
  ctx.putImageData(image, 0, 0);
  // A special port looks like a normal one in the game; the editor marks it yellow.
  ctx.fillStyle = '#ffe000';
  for (let t = 0; t < TILE_COUNT; t++) if (isSpecialPort(t)) ctx.fillRect(t * TILE + 6, 6, 4, 4);
  return canvas;
}
