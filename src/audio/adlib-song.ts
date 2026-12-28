// Songs from ADLIB.SND: repeats the music part of the driver and produces OPL2 register writes.

/** The original's timer calls the driver at 1193182 / 23864 Hz. */
export const TICKS_PER_SECOND = 1193182 / 23864;

export type WriteRegister = (register: number, value: number) => void;

// Table addresses inside the driver.
const INSTRUMENTS = 0x128;
const PITCH_LOW = 0x68;
const PITCH_HIGH = 0xc8;
const SONGS = 0xf93;
const SONG_SIZE = 11;

const LENGTH_CODES = 0xe0;
const COMMANDS = 0x80;
const Command = {
  NoteOff: 0x80, Rest: 0x81, EndPattern: 0x82, StopSong: 0x83, Transpose: 0x84, GlobalTranspose: 0x85,
  Instrument: 0x86, Volume: 0x87, Jump: 0x88, Tempo: 0x89, Detune: 0x8a,
} as const;

const KEY_ON = 0x20;
/** Modulator and carrier register offsets for voices 0-4. */
const MODULATOR = [0x00, 0x01, 0x02, 0x08, 0x09];
const CARRIER = [0x03, 0x04, 0x05, 0x0b, 0x0c];
/** The order in which the driver writes the operator parameters of an instrument. */
const OPERATOR_REGISTERS = [0x60, 0x80, 0x20, 0x40, 0xe0];
const CARRIER_LEVEL = 3;

interface Voice {
  /** The start of the pattern list and the current place in it. */
  loop: number;
  order: number;
  position: number;
  wait: number;
  length: number;
  instrument: number;
  pitchHigh: number;
  detune: number;
  transpose: number;
}

export class AdlibSong {
  private readonly data: Uint8Array;
  private readonly write: WriteRegister;
  private readonly voices: Voice[];
  private tempo: number;
  private accumulator = 0xff;
  private transpose = 0;
  private playing = true;

  constructor(data: Uint8Array, song: number, write: WriteRegister) {
    this.data = data;
    this.write = write;
    const header = SONGS + song * SONG_SIZE;
    this.tempo = data[header]!;
    this.voices = MODULATOR.map((_, i) => {
      const loop = this.word(header + 1 + i * 2);
      return {
        loop, order: loop, position: this.word(loop), wait: 1,
        length: 0, instrument: 0, pitchHigh: 0, detune: 0, transpose: 0,
      };
    });
    // Register values at driver start: waveform select off, deep vibrato.
    write(0x01, 0x00);
    write(0x04, 0x00);
    write(0x08, 0x00);
    write(0xbd, 0x40);
    this.voices.forEach((_, i) => write(0xb0 + i, 0));
  }

  /** One timer call. */
  tick(): void {
    if (!this.playing) return;
    this.accumulator += this.tempo;
    if (this.accumulator <= 0xff) return;
    this.accumulator &= 0xff;
    for (let i = 0; i < this.voices.length && this.playing; i++) this.advance(this.voices[i]!, i);
  }

  private word(a: number): number { return this.data[a]! | (this.data[a + 1]! << 8); }

  /** Reads commands up to the next note or rest. */
  private advance(v: Voice, index: number): void {
    v.wait = (v.wait - 1) & 0xff;
    if (v.wait !== 0) return;
    for (;;) {
      const code = this.data[v.position++]!;
      if (code >= LENGTH_CODES) {
        v.length = code - LENGTH_CODES + 1;
        continue;
      }
      if (code < COMMANDS) {
        this.playNote(v, index, code);
        break;
      }
      if (code === Command.NoteOff) {
        this.write(0xb0 + index, v.pitchHigh);
        break;
      }
      if (code === Command.Rest) break;
      if (code === Command.StopSong) {
        this.stop();
        return;
      }
      this.execute(v, index, code);
    }
    v.wait = v.length;
  }

  private execute(v: Voice, index: number, code: number): void {
    switch (code) {
      case Command.EndPattern:
        v.order += 2;
        if (this.word(v.order) === 0) v.order = v.loop;
        v.position = this.word(v.order);
        break;
      case Command.Jump:
        v.loop = v.order = this.word(v.position);
        v.position = this.word(v.order);
        break;
      case Command.Transpose: v.transpose = this.data[v.position++]!; break;
      case Command.GlobalTranspose: this.transpose = this.data[v.position++]!; break;
      case Command.Tempo: this.tempo = this.data[v.position++]!; break;
      case Command.Detune: v.detune = this.data[v.position++]!; break;
      case Command.Instrument: this.setInstrument(v, index, this.data[v.position++]!); break;
      case Command.Volume: this.setVolume(v, index, this.data[v.position++]! & 0x3f); break;
      default: throw new Error(`Unknown song command ${code.toString(16)}`);
    }
  }

  private playNote(v: Voice, index: number, note: number): void {
    const n = (note + this.transpose + v.transpose) & 0xff;
    this.write(0xb0 + index, v.pitchHigh);
    this.write(0xa0 + index, (this.data[PITCH_LOW + n]! + v.detune) & 0xff);
    v.pitchHigh = this.data[PITCH_HIGH + n]!;
    this.write(0xb0 + index, v.pitchHigh | KEY_ON);
  }

  private instrumentAt(v: Voice): number { return this.word(INSTRUMENTS + v.instrument * 2); }

  private setInstrument(v: Voice, index: number, instrument: number): void {
    v.instrument = instrument;
    let at = this.instrumentAt(v);
    // The carrier first, then the modulator.
    for (const operator of [CARRIER[index]!, MODULATOR[index]!]) {
      for (const register of OPERATOR_REGISTERS) this.write(register + operator, this.data[at++]!);
    }
    this.write(0xc0 + index, this.data[at]!);
  }

  private setVolume(v: Voice, index: number, volume: number): void {
    const scaling = this.data[this.instrumentAt(v) + CARRIER_LEVEL]! & 0xc0;
    this.write(0x40 + CARRIER[index]!, scaling | (0x3f - volume));
  }

  private stop(): void {
    this.playing = false;
    this.voices.forEach((v, i) => this.write(0xb0 + i, v.pitchHigh));
  }
}
