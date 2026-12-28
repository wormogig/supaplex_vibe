// Level editing without any UI.
import { T } from '../engine/tiles.ts';
import { isBorder, isSolid, isSpecialPort } from '../formats/level-check.ts';
import {
  HEIGHT, type Level, MAX_SPECIAL_PORTS, parseLevel, serializeLevel, type SpecialPort, TITLE_LENGTH, WIDTH,
} from '../formats/level.ts';

const MAX_UNDO = 200;
export type LevelProperties = Pick<Level, 'title' | 'gravity' | 'freezeZonks' | 'infotronsNeeded'>;
export type PortSettings = Pick<SpecialPort, 'gravity' | 'freezeZonks' | 'freezeEnemies'>;

/** Why a tile cannot be placed; the text is in i18n. */
export interface Refusal { kind: 'border' | 'tooManyPorts'; args: number[] }

export class LevelEditor {
  level: Level;
  private undoStack: Uint8Array[] = [];
  private redoStack: Uint8Array[] = [];

  constructor(level: Level) { this.level = parseLevel(serializeLevel(level)); }

  get canUndo(): boolean { return this.undoStack.length > 0; }
  get canRedo(): boolean { return this.redoStack.length > 0; }

  /** Remembers the level: everything done before the next call is undone in one step. */
  beginChange(): void {
    this.undoStack.push(serializeLevel(this.level));
    if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
    this.redoStack = [];
  }

  undo(): void { this.swap(this.undoStack, this.redoStack); }
  redo(): void { this.swap(this.redoStack, this.undoStack); }

  private swap(from: Uint8Array[], to: Uint8Array[]): void {
    const saved = from.pop();
    if (!saved) return;
    to.push(serializeLevel(this.level));
    this.level = parseLevel(saved);
  }

  tileAt(x: number, y: number): number { return this.level.tiles[y * WIDTH + x]!; }
  portAt(x: number, y: number): SpecialPort | undefined { return this.level.specialPorts.find(p => p.x === x && p.y === y); }

  /** Returns the reason if the tile is refused. */
  paint(x: number, y: number, tile: number): Refusal | undefined {
    if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) return undefined;
    if (isBorder(x, y) && !isSolid(tile)) return { kind: 'border', args: [] };
    const { tiles, specialPorts } = this.level;
    const known = this.portAt(x, y);
    if (isSpecialPort(tile) && !known) {
      if (specialPorts.length >= MAX_SPECIAL_PORTS) return { kind: 'tooManyPorts', args: [MAX_SPECIAL_PORTS] };
      specialPorts.push({ x, y, gravity: 0, freezeZonks: 0, freezeEnemies: 0, unused: 0 });
    } else if (!isSpecialPort(tile) && known) {
      specialPorts.splice(specialPorts.indexOf(known), 1);
    }
    // A level has one Murphy: the new one replaces the old one.
    if (tile === T.Murphy) tiles.forEach((t, i) => { if (t === T.Murphy) tiles[i] = T.Space; });
    tiles[y * WIDTH + x] = tile;
    return undefined;
  }

  /** A line without gaps: the mouse can skip several cells. */
  line(x0: number, y0: number, x1: number, y1: number, tile: number): Refusal | undefined {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    let refusal: Refusal | undefined;
    for (let i = 0; i <= steps; i++) {
      refusal = this.paint(Math.round(x0 + ((x1 - x0) * i) / steps), Math.round(y0 + ((y1 - y0) * i) / steps), tile) ?? refusal;
    }
    return refusal;
  }

  setProperties(p: LevelProperties): void {
    // The game font has only these characters.
    const title = p.title.toUpperCase().replace(/[^ -_]/g, '').slice(0, TITLE_LENGTH);
    const infotronsNeeded = Math.max(0, Math.min(255, Math.floor(p.infotronsNeeded) || 0));
    Object.assign(this.level, { ...p, title, infotronsNeeded });
  }

  setPort(x: number, y: number, settings: PortSettings): void {
    const port = this.portAt(x, y);
    if (port) Object.assign(port, settings);
  }
}
