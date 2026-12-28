import { T, TILE_COUNT } from '../engine/tiles.ts';
import { CELLS, HEIGHT, type Level, LEVEL_BYTES, MAX_SPECIAL_PORTS, WIDTH } from './level.ts';

export type ProblemKind =
  | 'noMurphy' | 'extraMurphy' | 'noExit' | 'tooFewInfotrons' | 'unknownTile' | 'openBorder'
  | 'tooManyPorts' | 'settingsWithoutPort' | 'portWithoutSettings';

/** The text for each kind of problem is in i18n. */
export interface LevelProblem {
  /** An error makes the level impossible to start or complete; a warning is only a hint. */
  severity: 'error' | 'warning';
  kind: ProblemKind;
  /** Numbers for the text of the problem. */
  args: number[];
  /** The level cannot even be started. */
  blocksPlay: boolean;
  x?: number;
  y?: number;
}

export const isBorder = (x: number, y: number) => x === 0 || y === 0 || x === WIDTH - 1 || y === HEIGHT - 1;
export const isSpecialPort = (t: number) => t >= T.SpecialPortRight && t <= T.SpecialPortUp;
export const isSolid = (t: number) => t === T.Wall || (t >= T.Hardware1 && t <= T.Hardware10);

/** An empty walled field with Murphy in the top left corner. */
export function createLevel(title = 'NEW LEVEL'): Level {
  const tiles = new Uint8Array(CELLS);
  for (let i = 0; i < CELLS; i++) if (isBorder(i % WIDTH, Math.floor(i / WIDTH))) tiles[i] = T.Wall;
  tiles[WIDTH + 1] = T.Murphy;
  return {
    tiles, title, gravity: 0, freezeZonks: 0, infotronsNeeded: 0, specialPorts: [],
    rawHeader: new Uint8Array(LEVEL_BYTES - CELLS),
  };
}

export function checkLevel(level: Level): LevelProblem[] {
  const problems: LevelProblem[] = [];
  const add = (severity: LevelProblem['severity'], kind: ProblemKind, cell?: number, blocksPlay = false, args: number[] = []) =>
    problems.push({ severity, kind, args, blocksPlay, ...(cell === undefined ? {} : { x: cell % WIDTH, y: Math.floor(cell / WIDTH) }) });
  const find = (t: number) => [...level.tiles.keys()].filter(i => level.tiles[i] === t);

  const murphies = find(T.Murphy);
  if (murphies.length === 0) add('error', 'noMurphy', undefined, true);
  murphies.slice(1).forEach(i => add('warning', 'extraMurphy', i));
  if (find(T.Exit).length === 0) add('error', 'noExit');

  const infotrons = find(T.Infotron).length + find(T.Electron).length * 9;
  if (level.infotronsNeeded > infotrons) {
    add('error', 'tooFewInfotrons', undefined, false, [level.infotronsNeeded, infotrons]);
  }

  level.tiles.forEach((t, i) => {
    if (t >= TILE_COUNT) add('error', 'unknownTile', i, true, [t]);
    if (isBorder(i % WIDTH, Math.floor(i / WIDTH)) && !isSolid(t)) add('error', 'openBorder', i, true);
  });

  if (level.specialPorts.length > MAX_SPECIAL_PORTS) add('error', 'tooManyPorts', undefined, false, [MAX_SPECIAL_PORTS]);
  const configured = new Set(level.specialPorts.map(p => p.y * WIDTH + p.x));
  configured.forEach(i => { if (!isSpecialPort(level.tiles[i] ?? 0)) add('warning', 'settingsWithoutPort', i); });
  level.tiles.forEach((t, i) => {
    if (isSpecialPort(t) && !configured.has(i)) add('warning', 'portWithoutSettings', i);
  });
  return problems;
}
