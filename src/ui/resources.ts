// Data of the original game, embedded in the page by the build.
import { parseBlaster, parsePalette, unpackImage } from '../formats/assets.ts';
import { parseDemo } from '../formats/demo.ts';
import { parseLevels } from '../formats/level.ts';

const GAME_PALETTE = 1;

const packed = JSON.parse(document.getElementById('assets')!.textContent!) as Record<string, string>;
const asset = (name: string) => Uint8Array.from(atob(packed[name]!), c => c.charCodeAt(0));

export const levels = parseLevels(asset('LEVELS.DAT'));
export const demos = Array.from({ length: 10 }, (_, i) => parseDemo(asset(`DEMO${i}.BIN`)));
export const graphics = { moving: asset('MOVING.DAT'), fixed: asset('FIXED.DAT') };
export const panel = { background: unpackImage(asset('PANEL.DAT'), 320, 24), font: asset('CHARS8.DAT') };
export const palette = parsePalette(asset('PALETTES.DAT'), GAME_PALETTE);
export const samples = parseBlaster(asset('BLASTER.SND'));
export const musicDriver = asset('ADLIB.SND');
