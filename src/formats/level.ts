// Reading and writing LEVELS.DAT.
export const WIDTH = 60;
export const HEIGHT = 24;
export const CELLS = WIDTH * HEIGHT;
export const LEVEL_BYTES = 1536;
export const TITLE_LENGTH = 23;
export const MAX_SPECIAL_PORTS = 10;

export interface SpecialPort {
  x: number;
  y: number;
  gravity: number;
  freezeZonks: number;
  freezeEnemies: number;
  unused: number;
}

export interface Level {
  /** Tile codes row by row, WIDTH * HEIGHT. */
  tiles: Uint8Array;
  title: string;
  gravity: number;
  /** 2 means zonks are frozen. */
  freezeZonks: number;
  /** 0 means every infotron of the level is needed. */
  infotronsNeeded: number;
  specialPorts: SpecialPort[];
  /** The original 96 header bytes: they preserve unused fields when the level is written back. */
  rawHeader: Uint8Array;
}

export function parseLevel(b: Uint8Array): Level {
  if (b.length !== LEVEL_BYTES) throw new Error(`A level must be ${LEVEL_BYTES} bytes, got ${b.length}`);
  const h = b.slice(CELLS);
  const specialPorts: SpecialPort[] = [];
  for (let i = 0; i < Math.min(h[31]!, MAX_SPECIAL_PORTS); i++) {
    const o = 32 + i * 6;
    const cell = ((h[o]! << 8) | h[o + 1]!) >> 1;
    specialPorts.push({
      x: cell % WIDTH, y: Math.floor(cell / WIDTH),
      gravity: h[o + 2]!, freezeZonks: h[o + 3]!, freezeEnemies: h[o + 4]!, unused: h[o + 5]!,
    });
  }
  return {
    tiles: b.slice(0, CELLS),
    title: String.fromCharCode(...h.subarray(6, 6 + TITLE_LENGTH)),
    gravity: h[4]!, freezeZonks: h[29]!, infotronsNeeded: h[30]!, specialPorts, rawHeader: h,
  };
}

export function serializeLevel(l: Level): Uint8Array {
  if (l.specialPorts.length > MAX_SPECIAL_PORTS) throw new Error(`At most ${MAX_SPECIAL_PORTS} special ports`);
  const out = new Uint8Array(LEVEL_BYTES);
  out.set(l.tiles);
  const h = out.subarray(CELLS);
  h.set(l.rawHeader);
  h[4] = l.gravity;
  const title = l.title.padEnd(TITLE_LENGTH).slice(0, TITLE_LENGTH);
  for (let i = 0; i < TITLE_LENGTH; i++) h[6 + i] = title.charCodeAt(i);
  h[29] = l.freezeZonks;
  h[30] = l.infotronsNeeded;
  h[31] = l.specialPorts.length;
  l.specialPorts.forEach((p, i) => {
    const word = (p.y * WIDTH + p.x) * 2;
    h.set([word >> 8, word & 255, p.gravity, p.freezeZonks, p.freezeEnemies, p.unused], 32 + i * 6);
  });
  return out;
}

export function parseLevels(b: Uint8Array): Level[] {
  return Array.from({ length: Math.floor(b.length / LEVEL_BYTES) }, (_, i) =>
    parseLevel(b.slice(i * LEVEL_BYTES, (i + 1) * LEVEL_BYTES)));
}
