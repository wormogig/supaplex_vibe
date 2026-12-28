// Model of EGA video memory: 64K addresses, each holding 8 pixels of 4 bits.
// Drawing uses the same copies at the same addresses as the original,
// so all intermediate animation phases match the DOS version.
import { rom } from './rom.ts';
import { BORDER } from './sprites.ts';

export const STRIDE = 122;
/** Address of the top left corner of the level field. */
const LEVEL_BASE = 0x4964;
/** Address of the top left corner of the screen without scrolling: 8 rows below the start of the field. */
const SCREEN_BASE = 0x4d34;
const SPRITES_BASE = 0x0b72;
/** The sprite area ends here; copying continues in the next column, 40 bytes on. */
const SPRITES_END = 0x4d34;
const COLUMN_WRAP = 0x4d0c;

export interface GameGraphics {
  /** MOVING.DAT: 320 pixels wide, 4 planes row by row. */
  moving: Uint8Array;
  /** FIXED.DAT: 40 tiles of 16x16 in a 640x16 strip. */
  fixed: Uint8Array;
}

/** Eight pixels of four planes in one word: plane p takes byte p. */
const packPlanes = (b: Uint8Array, at: number, planeStep: number): number =>
  (b[at]! | (b[at + planeStep]! << 8) | (b[at + 2 * planeStep]! << 16) | (b[at + 3 * planeStep]! << 24)) >>> 0;

/** Address of byte x in row y of the MOVING.DAT sheet. */
export function movingAddress(x: number, y: number): number {
  let a = SPRITES_BASE + y * STRIDE;
  while (a >= SPRITES_END) a -= COLUMN_WRAP;
  return a + x;
}

export class Video {
  readonly mem = new Uint32Array(0x10000);
  private readonly fixed = new Uint32Array(80 * 16);

  constructor(g: GameGraphics) {
    for (let y = 0; y < Math.floor(g.moving.length / 160); y++) {
      for (let x = 0; x < 40; x++) {
        this.mem[movingAddress(x, y)] = packPlanes(g.moving, y * 160 + x, 40);
      }
    }
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 80; x++) this.fixed[y * 80 + x] = packPlanes(g.fixed, y * 320 + x, 80);
    }
  }

  /**
   * exe:1ac7: the initial view of the field. Edge cells are not drawn whole: their upper half
   * would overwrite the sprites stored right before the screen. A narrow frame is drawn instead.
   */
  drawField(tiles: Uint8Array): void {
    for (let y = 1; y < 23; y++) for (let x = 1; x < 59; x++) this.drawTile(x, y, tiles[y * 60 + x]!);
    const at = (row: number, column: number) => SCREEN_BASE + row * STRIDE + column;
    const [left, right, side, bottom] = [1, 118, 8, 360];
    for (let x = 2; x < right; x++) {
      this.copy(at(0, x), rom(BORDER.top), 1, 8);
      this.copy(at(bottom, x), rom(BORDER.bottom), 1, 9);
    }
    for (let y = side; y < bottom; y += 8) {
      this.copy(at(y, left), rom(BORDER.left), 1, 8);
      this.copy(at(y, right), rom(BORDER.right), 1, 8);
    }
    this.copy(at(0, left), rom(BORDER.topLeft), 1, 8);
    this.copy(at(0, right), rom(BORDER.topRight), 1, 8);
    this.copy(at(bottom, left), rom(BORDER.bottomLeft), 1, 8);
    this.copy(at(bottom, right), rom(BORDER.bottomRight), 1, 8);
  }

  private drawTile(column: number, row: number, tile: number): void {
    const at = LEVEL_BASE + row * 16 * STRIDE + column * 2;
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 2; x++) this.mem[at + y * STRIDE + x] = this.fixed[y * 80 + tile * 2 + x]!;
    }
  }

  /** Address of the top left corner of the cell. */
  addressOf(cell: number): number {
    return LEVEL_BASE + Math.floor(cell / 60) * 16 * STRIDE + (cell % 60) * 2;
  }

  /** Copies a rectangle of width bytes (8 pixels each) by height rows. */
  copy(dst: number, src: number, width: number, height: number): void {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) this.mem[(dst + x) & 0xffff] = this.mem[(src + x) & 0xffff]!;
      dst += STRIDE;
      src += STRIDE;
      if (src >= SPRITES_END) src -= COLUMN_WRAP;
    }
  }

  /** The running lines on the terminal screen. */
  scrollTerminal(dst: number): void {
    for (let x = 0; x < 2; x++) {
      const at = (row: number) => (dst + x + row * STRIDE) & 0xffff;
      this.mem[at(10)] = this.mem[at(2)]!;
      for (let row = 2; row <= 10; row++) this.mem[at(row)] = this.mem[at(row + 1)]!;
    }
  }

  /** Unpacks a window of the field into palette indices. */
  readWindow(out: Uint8Array, outWidth: number, scrollX: number, scrollY: number, width: number, height: number): void {
    for (let y = 0; y < height; y++) {
      const line = SCREEN_BASE + (scrollY + y) * STRIDE;
      for (let x = 0; x < width; x++) {
        const px = scrollX + x;
        const v = this.mem[(line + (px >> 3)) & 0xffff]!;
        const bit = 7 - (px & 7);
        out[y * outWidth + x] =
          ((v >>> bit) & 1) | (((v >>> (8 + bit)) & 1) << 1) | (((v >>> (16 + bit)) & 1) << 2) | (((v >>> (24 + bit)) & 1) << 3);
      }
    }
  }
}
