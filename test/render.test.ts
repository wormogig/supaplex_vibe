import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { MurphyAction } from '../src/engine/events.ts';
import type { Direction } from '../src/engine/cells.ts';
import { DURATION } from '../src/engine/murphy-state.ts';
import { parseLevels } from '../src/formats/level.ts';
import { FieldRenderer } from '../src/render/field-renderer.ts';
import { rom } from '../src/render/rom.ts';
import { murphyAnimation } from '../src/render/sprites.ts';
import { Video } from '../src/render/video.ts';

const read = (n: string) => new Uint8Array(readFileSync(new URL('../../supaplex/' + n, import.meta.url)));

test('the engine does not depend on rendering or the UI', () => {
  const dir = new URL('../src/engine/', import.meta.url);
  for (const f of readdirSync(dir)) assert.doesNotMatch(readFileSync(new URL(f, dir), 'utf8'), /from '\.\.\/(render|ui)\//, f);
});

test('drawing the field does not damage the sprites', () => {
  const graphics = { moving: read('MOVING.DAT'), fixed: read('FIXED.DAT') };
  const spritesEnd = 0x4d34;
  const field = new FieldRenderer(graphics, parseLevels(read('LEVELS.DAT'))[0]!);
  assert.deepEqual(field.video.mem.slice(0, spritesEnd), new Video(graphics).mem.slice(0, spritesEnd));
});

test('action durations match the frame counts in the EXE tables', () => {
  for (const action of Object.keys(DURATION) as MurphyAction[]) {
    for (const dir of [0, 1, 2, 3] as Direction[]) {
      for (const facingLeft of [false, true]) {
        const table = murphyAnimation(action, dir, facingLeft);
        if (!table) continue;
        let frames = 0;
        while (rom(rom(table + 8) + frames * 2) !== 0xffff) frames++;
        assert.equal(DURATION[action](dir), frames, `${action} ${dir}`);
      }
    }
  }
});
