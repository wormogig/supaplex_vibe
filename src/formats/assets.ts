// Graphics, sound and font from the original game files.
import type { Sound } from '../engine/events.ts';

/** A palette from PALETTES.DAT (16 colours of 4 bytes, components 0..15) as RGBA words for ImageData. */
export function parsePalette(b: Uint8Array, index: number): Uint32Array {
  return Uint32Array.from({ length: 16 }, (_, i) => {
    const o = index * 64 + i * 4;
    const c = (k: number) => Math.min(255, b[o + k]! * 17);
    return ((255 << 24) | (c(2) << 16) | (c(1) << 8) | c(0)) >>> 0;
  });
}

/** Turns a row-planar picture (4 planes) into colour indices. */
export function unpackImage(b: Uint8Array, width: number, height: number): Uint8Array {
  const stride = width / 8;
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let v = 0;
      for (let p = 0; p < 4; p++) v |= ((b[(y * 4 + p) * stride + (x >> 3)]! >> (7 - (x & 7))) & 1) << p;
      out[y * width + x] = v;
    }
  }
  return out;
}

/** CHARS8.DAT: 64 characters starting with the space; font rows come in blocks of 64 bytes. */
export function drawText(out: Uint8Array, outWidth: number, font: Uint8Array, text: string, x: number, y: number, color: number): void {
  for (let i = 0; i < text.length; i++) {
    const c = text.toUpperCase().charCodeAt(i) - 32;
    for (let row = 0; row < 7; row++) {
      const bits = c >= 0 && c < 64 ? font[row * 64 + c]! : 0;
      for (let k = 0; k < 8; k++) out[(y + row) * outWidth + x + i * 8 + k] = (bits >> (7 - k)) & 1 ? color : 0;
    }
  }
}

export interface Sample { rate: number; data: Float32Array }

const SOUND_ORDER: Sound[] = ['explosion', 'infotron', 'push', 'fall', 'bug', 'base', 'exit'];
/** Address table of the seven Creative Voice recordings inside the BLASTER.SND driver. */
const VOICE_TABLE = 0x8fa8;

export function parseBlaster(b: Uint8Array): Map<Sound, Sample> {
  const u16 = (a: number) => b[a]! | (b[a + 1]! << 8);
  // The order in the driver's table matches the sound numbers.
  return new Map(SOUND_ORDER.map((name, i) => [name, parseVoice(b, u16(VOICE_TABLE + i * 2))]));
}

function parseVoice(b: Uint8Array, start: number): Sample {
  let p = start + (b[start + 20]! | (b[start + 21]! << 8));
  let rate = 8000;
  const pcm: number[] = [];
  while (p < b.length && b[p] !== 0) {
    const type = b[p]!;
    const size = b[p + 1]! | (b[p + 2]! << 8) | (b[p + 3]! << 16);
    if (type === 1) {
      rate = Math.round(1e6 / (256 - b[p + 4]!));
      for (let i = p + 6; i < p + 4 + size; i++) pcm.push((b[i]! - 128) / 128);
    }
    p += 4 + size;
  }
  return { rate, data: Float32Array.from(pcm) };
}
