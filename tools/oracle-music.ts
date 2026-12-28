// Music check: runs the ADLIB.SND driver in an emulator and compares its OPL2 writes with our player.
// Usage: npm run oracle:music
import { readFileSync } from 'node:fs';
import { AdlibSong } from '../src/audio/adlib-song.ts';
import { Cpu } from './cpu8086.ts';

const driver = new Uint8Array(readFileSync(new URL('../../supaplex/ADLIB.SND', import.meta.url)));
const TICKS = 50 * 60 * 20;
/** The driver gives voices 7 and 8 to sound effects; here BLASTER.SND plays those. */
const isEffect = (register: number) => register >= 0xb0 && (register & 15) >= 7 && register < 0xbd;

for (let song = 0; song < 2; song++) {
  const expected: string[] = [], actual: string[] = [];
  const memory = new Uint8Array(0x20000);
  memory.set(driver, 0x1000);
  let register = 0;
  const cpu = new Cpu({
    memory, cs: 0x1000, ds: 0x1000, es: 0x1000, codeSize: driver.length,
    onOut(port, value) {
      if (port === 0x388) register = value;
      else if (!isEffect(register)) expected.push(`${register.toString(16)}=${value.toString(16)}`);
    },
  });
  const interrupt = (ax: number) => { cpu.r.ax = ax; cpu.r.dx = 0x388; cpu.call(0); };
  interrupt(song);
  const player = new AdlibSong(driver, song, (r, v) => actual.push(`${r.toString(16)}=${v.toString(16)}`));
  let tick = 0, compared = 0;
  for (; tick < TICKS; tick++) {
    interrupt(0x100);
    player.tick();
    const a = expected.join(' '), b = actual.join(' ');
    if (a !== b) {
      console.log(`song ${song}, tick ${tick}\n  driver: ${a}\n  player: ${b}`);
      process.exitCode = 1;
      break;
    }
    compared += expected.length;
    expected.length = actual.length = 0;
  }
  console.log(`song ${song}: ${tick} of ${TICKS} ticks matched, register writes: ${compared}`);
}
