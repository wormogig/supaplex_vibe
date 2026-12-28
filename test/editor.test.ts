import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LevelEditor } from '../src/editor/level-editor.ts';
import { T } from '../src/engine/tiles.ts';
import { createLevel } from '../src/formats/level-check.ts';
import { parseLevel, serializeLevel } from '../src/formats/level.ts';

test('a line has no gaps and a stroke is undone as a whole', () => {
  const e = new LevelEditor(createLevel());
  const before = serializeLevel(e.level);
  e.beginChange();
  e.line(2, 5, 12, 8, T.Zonk);
  for (let x = 2; x <= 12; x++) assert.ok([5, 6, 7, 8].some(y => e.tileAt(x, y) === T.Zonk), String(x));
  const after = serializeLevel(e.level);
  e.undo();
  assert.deepEqual(serializeLevel(e.level), before);
  e.redo();
  assert.deepEqual(serializeLevel(e.level), after);
});

test('there is always one Murphy and the border stays a wall', () => {
  const e = new LevelEditor(createLevel());
  e.paint(10, 10, T.Murphy);
  assert.equal(e.level.tiles.filter(t => t === T.Murphy).length, 1);
  assert.equal(e.tileAt(1, 1), T.Space);
  assert.ok(e.paint(0, 5, T.Space));
  assert.equal(e.tileAt(0, 5), T.Wall);
});

test('special port settings live and die with the port', () => {
  const e = new LevelEditor(createLevel());
  e.paint(5, 5, T.SpecialPortUp);
  e.setPort(5, 5, { gravity: 1, freezeZonks: 2, freezeEnemies: 1 });
  e.paint(5, 5, T.SpecialPortLeft);
  const port = parseLevel(serializeLevel(e.level)).specialPorts[0]!;
  assert.deepEqual([port.x, port.y, port.gravity, port.freezeZonks, port.freezeEnemies], [5, 5, 1, 2, 1]);
  e.paint(5, 5, T.Base);
  assert.equal(e.level.specialPorts.length, 0);
  for (let x = 1; x <= 10; x++) assert.equal(e.paint(x, 7, T.SpecialPortUp), undefined);
  assert.ok(e.paint(11, 7, T.SpecialPortUp));
});

test('the title is reduced to the characters of the game font', () => {
  const e = new LevelEditor(createLevel());
  e.setProperties({ title: 'my επίπεδο level!', gravity: 0, freezeZonks: 0, infotronsNeeded: 999 });
  assert.equal(e.level.title, 'MY  LEVEL!');
  assert.equal(e.level.infotronsNeeded, 255);
});
