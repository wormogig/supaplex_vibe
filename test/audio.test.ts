import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { AdlibSong } from '../src/audio/adlib-song.ts';
import { modernEffects, PEAKS } from '../src/audio/modern-effects.ts';
import { Opl2, OPL_RATE } from '../src/audio/opl2.ts';

test('the melody plays without stopping', () => {
  let notes = 0;
  const song = new AdlibSong(new Uint8Array(readFileSync(new URL('../../supaplex/ADLIB.SND', import.meta.url))), 0,
    (register, value) => { if ((register & 0xf0) === 0xb0 && register !== 0xbd && value & 0x20) notes++; });
  for (let minute = 0; minute < 5; minute++) {
    notes = 0;
    for (let i = 0; i < 3000; i++) song.tick();
    assert.ok(notes > 100, `minute ${minute}: ${notes} notes`);
  }
});

test('OPL2 plays a note at the right pitch and falls silent', () => {
  const chip = new Opl2();
  // Voice 0: the modulator is muted, the carrier is a pure sine.
  const setup = [[0x20, 0x21], [0x40, 0x3f], [0x60, 0xf0], [0x80, 0x0f], [0x23, 0x21], [0x43, 0], [0x63, 0xf0], [0x83, 0x0f]];
  for (const [register, value] of setup) chip.write(register!, value!);
  const fnum = 580, block = 4;
  chip.write(0xa0, fnum & 255);
  chip.write(0xb0, 0x20 | (block << 2) | (fnum >> 8));
  let crossings = 0, previous = 0;
  for (let i = 0; i < OPL_RATE; i++) {
    const v = chip.sample();
    if (previous < 0 && v >= 0) crossings++;
    previous = v;
  }
  assert.ok(Math.abs(crossings - (fnum * OPL_RATE) / 2 ** (20 - block)) <= 2, `${crossings} Hz`);
  chip.write(0xb0, (block << 2) | (fnum >> 8));
  for (let i = 0; i < OPL_RATE; i++) chip.sample();
  assert.equal(chip.sample(), 0);
});

test('modern effects: right loudness, no clicks at the edges, variants differ', () => {
  for (const rate of [44100, 48000]) {
    for (const [name, variants] of Object.entries(modernEffects(rate))) {
      for (const v of variants) {
        const peak = v.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
        assert.ok(Math.abs(peak - PEAKS[name as keyof typeof PEAKS]) < 1e-3, `${name}: ${peak}`);
        assert.ok(v.every(Number.isFinite) && Math.abs(v[0]!) < 1e-3 && Math.abs(v.at(-1)!) < 1e-3, name);
      }
      assert.equal(new Set(variants.map(v => v.slice(0, 500).join())).size, variants.length, name);
    }
  }
});
