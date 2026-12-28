// Checks the engine against the original: runs SUPAPLEX.EXE procedures in a small 8086 interpreter
// and compares the field, explosion timers and video memory after every frame. Needs objdump (binutils).
// Usage: npm run oracle -- [frames per level] [input variants] [random levels]
import { readFileSync } from 'node:fs';
import { Engine } from '../src/engine/engine.ts';
import { DemoPlayer, parseDemo } from '../src/formats/demo.ts';
import { parseLevel } from '../src/formats/level.ts';
import { FieldRenderer } from '../src/render/field-renderer.ts';
import { Video } from '../src/render/video.ts';
import { Cpu } from './cpu8086.ts';
import { randomGame, randomLevelStart } from './random-game.ts';

const GAME = new URL('../../supaplex/', import.meta.url).pathname;
const read = (n: string) => new Uint8Array(readFileSync(GAME + n));
const CS = 0x36c2 * 16, DS = 0x3f60 * 16, ES = 0xa0000;

function unpackExe(b: Uint8Array): Uint8Array {
  const u16 = (a: number) => b[a]! | (b[a + 1]! << 8);
  const header = u16(8) * 16, stub = u16(0x16) * 16;
  const img = b.slice(header);
  const out = new Uint8Array((img[stub + 12]! | (img[stub + 13]! << 8)) * 16);
  out.set(img.subarray(0, stub));
  let s = stub, d = out.length;
  while (out[s - 1] === 0xff) s--;
  for (;;) {
    const op = out[--s]!;
    s -= 2;
    const n = out[s]! | (out[s + 1]! << 8);
    d -= n;
    if ((op & 0xfe) === 0xb0) out.fill(out[--s]!, d, d + n);
    else { s -= n; out.copyWithin(d, s, s + n); }
    if (op & 1) return out;
  }
}

const exe = unpackExe(read('SUPAPLEX.EXE'));
const mem = new Uint8Array(0xb0000);

/** Drawing the panel and text and the player list do not affect the physics. */
const STUBS = new Set([0x839e, 0x84f6, 0x8071, 0x7fe1, 0x5319, 0x2306]);
mem.set(exe);
/** EGA plane mask: only plane 0 is compared. */
let sequencer = 0, planes = 15;
const cpu = new Cpu({
  memory: mem, cs: CS, ds: DS, es: ES, codeSize: 0x9000, stubs: STUBS,
  onOut(port, value) {
    if (port === 0x3c4) sequencer = value;
    else if (port === 0x3c5 && sequencer === 2) planes = value & 15;
  },
  canWrite: a => a < ES || (planes & 1) !== 0,
});
const call = (f: number) => cpu.call(f);
const rd = (a: number, w: number) => cpu.read(a, w);
const wr = (a: number, v: number, w: number) => cpu.write(a, v, w);

const g = { moving: read('MOVING.DAT'), fixed: read('FIXED.DAT') };
const levels = read('LEVELS.DAT');
const V = (a: number, w = 1) => rd(DS + a, w);

const seen = new Map<string, number>();
function compare(name: string, raw: Uint8Array, frames: number, nextKey: () => number | undefined, seed: number) {
  mem.fill(0);
  mem.set(exe);
  cpu.resetSegments();
  mem.set(raw, DS + 0x768);
  raw.forEach((b, i) => wr(DS + 0x17ba + i * 2, b, 2));
  mem.fill(0, DS + 0x23ba, DS + 0x23ba + 1536);
  for (let i = 0; i < 1440; i++) wr(DS + 0x60cb + i * 2, (0x4964 + Math.floor(i / 60) * 1952 + (i % 60) * 2) & 0xffff, 2);
  wr(DS + 0x6c2f, seed, 2);
  const level = parseLevel(raw);
  const sprites = new Video(g);
  // The sprites are loaded and the original draws the field itself: if the engine damages sprites, it shows up as a mismatch.
  for (let i = 0; i < 65536; i++) mem[ES + i] = sprites.mem[i]!;
  mem.set(g.fixed, DS + 0x379b);
  call(0x2675); call(0x1ac7); call(0x26bf); call(0x1790);
  const e = new Engine(level, seed);
  const field = new FieldRenderer(g, level);
  const video = field.video;
  let i = 0;
  for (; i < frames && !e.finished; i++) {
    const key = nextKey();
    if (key === undefined) break;
    mem[DS + 0x631] = key;
    call(0x2223); call(0x2c40); call(0x2910);
    wr(DS + 0x164d, V(0x164d, 2) + 1, 2);
    if (V(0x1668, 2)) wr(DS + 0x1668, V(0x1668, 2) - 1, 2);
    e.step(key);
    field.apply(e.visuals);
    for (const v of e.visuals) {
      const what = v.kind === 'murphyMove' ? `${v.action} ${v.dir}` : v.kind;
      seen.set(what, (seen.get(what) ?? 0) + 1);
    }
    const bad: string[] = [];
    for (let c = 0; c < 1440; c++) {
      const x = c % 60, y = Math.floor(c / 60);
      const a = V(0x17ba + c * 2, 2), b = e.cell(x, y);
      if (a !== b) bad.push(`cell ${x},${y}: exe ${a.toString(16)}, engine ${b.toString(16)}`);
      if (V(0x23ba + c) !== (e.fuse(x, y) & 255)) bad.push(`fuse ${x},${y}`);
    }
    if (V(0x164a) !== e.infotronsLeft) bad.push('infotrons');
    if (V(0x164c) !== (e.redDisks & 255)) bad.push('red disks');
    if (V(0xdd8, 2) !== (field.murphyX & 65535) || V(0xdda, 2) !== (field.murphyY & 65535)) bad.push('Murphy position');
    for (let a = 0; a < 65536 && bad.length < 4; a++) if (mem[ES + a] !== (video.mem[a]! & 255)) { bad.push('video ' + a.toString(16)); break; }
    if (bad.length) return { ok: false, frames: i, text: `${name}, frame ${i}, key ${key}, Murphy ${e.murphyX},${e.murphyY}: ${bad.slice(0, 4).join('; ')}` };
  }
  return { ok: true, frames: i, text: '' };
}

const original = (n: number) => levels.slice(n * 1536, (n + 1) * 1536);

const maxFrames = Number(process.argv[2] ?? 1500), variants = Number(process.argv[3] ?? 2), randomLevels = Number(process.argv[4] ?? 200);
let total = 0;
const failures: string[] = [];
for (let i = 0; i < 10; i++) {
  const demo = parseDemo(read(`DEMO${i}.BIN`));
  const p = new DemoPlayer(demo);
  const res = compare(`level ${demo.level}`, original(demo.level - 1), 1e5, () => (p.finished ? undefined : p.next()), 1);
  total += res.frames;
  console.log(`demo ${i}, level ${demo.level}: ${res.ok ? `matched, ${res.frames} frames` : res.text}`);
  if (!res.ok) failures.push(res.text);
}
function randomRun(name: string, start: number, original?: Uint8Array): void {
  const game = randomGame(start, original);
  const res = compare(name, game.raw, maxFrames, () => game.nextKey(), game.seed);
  total += res.frames;
  if (!res.ok) failures.push(res.text);
}
for (let v = 0; v < variants; v++) for (let n = 0; n < 111; n++) randomRun(`level ${n + 1}`, v * 1000 + n + 1, original(n));
for (let i = 0; i < randomLevels; i++) randomRun(`random level ${i}`, randomLevelStart(i));
console.log(`Frames compared: ${total}, mismatches: ${failures.length}`);
console.log('Events covered: ' + [...seen].sort().map(([k, n]) => `${k}=${n}`).join(', '));
failures.slice(0, 15).forEach(f => console.log('  ' + f));
process.exitCode = failures.length ? 1 : 0;
