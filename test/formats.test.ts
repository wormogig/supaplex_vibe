import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseBlaster } from '../src/formats/assets.ts';
import { T } from '../src/engine/tiles.ts';
import { checkLevel, createLevel } from '../src/formats/level-check.ts';
import { parseLevel, parseLevels, serializeLevel } from '../src/formats/level.ts';

const read = (n: string) => new Uint8Array(readFileSync(new URL('../../supaplex/' + n, import.meta.url)));

test('111 levels survive reading and writing without loss', () => {
  const raw = read('LEVELS.DAT');
  const levels = parseLevels(raw);
  assert.equal(levels.length, 111);
  assert.equal(levels[0]!.title, '------- WARM UP -------');
  levels.forEach((l, i) => assert.deepEqual(serializeLevel(l), raw.slice(i * 1536, (i + 1) * 1536), l.title));
});

test('special port records point at special port tiles', () => {
  for (const l of parseLevels(read('LEVELS.DAT'))) {
    for (const p of l.specialPorts) {
      const t = l.tiles[p.y * 60 + p.x]!;
      assert.ok(t >= 0x0d && t <= 0x10, `${l.title}: ${p.x},${p.y} -> ${t}`);
    }
  }
});

test('seven sounds are read from BLASTER.SND', () => {
  const s = parseBlaster(read('BLASTER.SND'));
  assert.equal(s.size, 7);
  for (const [name, v] of s) assert.ok(v.data.length > 50 && v.rate > 3000 && v.rate < 30000, `${name}: ${v.data.length} @ ${v.rate}`);
});

test('the check finds no errors in the original levels', () => {
  for (const l of parseLevels(read('LEVELS.DAT'))) {
    assert.deepEqual(checkLevel(l).filter(p => p.severity === 'error'), [], l.title);
  }
});

test('a new level lacks only an exit', () => {
  const l = createLevel();
  assert.deepEqual(checkLevel(l).map(p => p.kind), ['noExit']);
  l.tiles[62] = T.Exit;
  assert.deepEqual(checkLevel(l), []);
  assert.deepEqual(parseLevel(serializeLevel(l)).tiles, l.tiles);
});

test('the check finds a hole in the wall and an unreachable infotron count', () => {
  const l = createLevel();
  l.tiles[62] = T.Exit;
  l.tiles[5] = T.Space;
  l.infotronsNeeded = 3;
  assert.equal(checkLevel(l).filter(p => p.severity === 'error').length, 2);
});
