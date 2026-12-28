import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { TILE_COUNT } from '../src/engine/tiles.ts';
import { language, LANGUAGES } from '../src/i18n/index.ts';

const src = new URL('../src/', import.meta.url);
const languages = Object.entries(LANGUAGES);

test('English is the default', () => assert.equal(language, 'en'));

test('every language names every tile and has no empty strings', () => {
  for (const [id, { messages }] of languages) {
    assert.equal(messages.tiles.length, TILE_COUNT, id);
    assert.equal(new Set(messages.tiles).size, TILE_COUNT, id);
    for (const [key, value] of Object.entries(messages)) if (typeof value === 'string') assert.ok(value.trim(), `${id}.${key}`);
  }
});

test('every language has the labels used in index.html', () => {
  const keys = [...readFileSync(new URL('ui/index.html', src), 'utf8').matchAll(/data-(?:text|title)="(\w+)"/g)].map(m => m[1]!);
  assert.ok(keys.length > 20);
  for (const [id, { messages }] of languages) for (const k of keys) assert.equal(typeof messages[k as keyof typeof messages], 'string', `${id}.${k}`);
});

test('the English and Greek texts contain no Russian letters', () => {
  for (const id of ['en', 'el']) assert.doesNotMatch(readFileSync(new URL(`i18n/${id}.ts`, src), 'utf8'), /[а-яё]/i);
});

test('interface text is not hard-coded in the screens', () => {
  for (const dir of ['ui/', 'modern/', 'editor/']) for (const name of readdirSync(new URL(dir, src))) {
    const code = readFileSync(new URL(dir + name, src), 'utf8').replace(/\/\*[^]*?\*\/|\/\/.*/g, '');
    assert.doesNotMatch(code, /[а-яё]/i, dir + name);
  }
});
