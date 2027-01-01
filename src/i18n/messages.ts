import type { Refusal } from '../editor/level-editor.ts';
import type { ProblemKind } from '../formats/level-check.ts';

/** All text of the game in one language. index.html can name the plain strings in data-text and data-title. */
export interface Messages {
  language: string;
  demos: string; ownLevels: string; gameLevels: string;
  newLevel: string; create: string; openFile: string;
  keyG: string; keyN: string; keys: string;
  style: Record<'classic' | 'modern' | '3d', string>;
  music: Record<'on' | 'off', string>;
  completed(done: number, all: number): string;
  level(n: number): string;
  paused: string; effectsOff: string;
  speed(x: number): string;
  exitOpen: string;

  emptyLevel: string;
  copyOf(title: string): string;
  untitled: string;
  edit: string; remove: string;
  confirmRemove(title: string): string;
  levelsAdded(n: number): string;
  notLevelFile: string;

  backToMenu: string; play: string; undo: string; redo: string; download: string;
  title: string; needed: string; neededHint: string; gravity: string; zonksFrozen: string;
  portSets: string; portGravity: string; portZonks: string; portEnemies: string;
  editorHint: string; notSaved: string; unknownCell: string;
  /** Tile names, indexed by tile code. */
  tiles: readonly string[];
  refusals: Record<Refusal['kind'], (...args: number[]) => string>;
  problems: Record<ProblemKind, (...args: number[]) => string>;
}
