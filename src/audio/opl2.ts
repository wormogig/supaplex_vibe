// Model of the Yamaha YM3812 (OPL2) chip of the AdLib card. No rhythm mode: the game's driver never enables it.
// The arithmetic follows the hardware: log-sine and exponent tables, 9-bit envelope, 10-bit phase.

/** 3.579545 MHz / 72. */
export const OPL_RATE = 49716;
/** The largest value of one voice. */
export const OPL_VOICE_PEAK = 4084;

const LOG_SIN = Uint16Array.from({ length: 256 }, (_, i) => Math.round(-Math.log2(Math.sin(((i + 0.5) * Math.PI) / 512)) * 256));
const EXP = Uint16Array.from({ length: 256 }, (_, i) => Math.round((2 ** ((255 - i) / 256) - 1) * 1024) | 1024);
const SILENT = 0x1000;
const EG_MAX = 0x1ff;

const MULTIPLIERS = [1, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 20, 24, 24, 30, 30];
const KSL = [0, 32, 40, 45, 48, 51, 53, 55, 56, 58, 59, 60, 61, 62, 63, 64];
/** Attenuation by pitch: none, 3, 1.5, 6 dB per octave. */
const KSL_SHIFT = [31, 1, 2, 0];
const EG_STEPS = [[0, 0, 0, 0], [1, 0, 0, 0], [1, 0, 1, 0], [1, 1, 1, 0]] as const;

type Stage = 'attack' | 'decay' | 'sustain' | 'release';

class Operator {
  tremolo = false;
  vibrato = false;
  sustained = false;
  keyScaleRate = false;
  multiplier = 1;
  level = 0;
  kslShift = 31;
  attack = 0;
  decay = 0;
  sustain = 0;
  release = 0;
  wave = 0;

  stage: Stage = 'release';
  envelope = EG_MAX;
  phase = 0;
  output = 0;
  previous = 0;
}

class Channel {
  readonly modulator = new Operator();
  readonly carrier = new Operator();
  fnum = 0;
  block = 0;
  keyOn = false;
  feedback = 0;
  additive = false;
}

/** Channel number and operator role for a register offset. */
function locate(offset: number): [channel: number, carrier: boolean] | undefined {
  const group = offset >> 3, inGroup = offset & 7;
  if (group > 2 || inGroup > 5) return undefined;
  return [group * 3 + (inGroup % 3), inGroup >= 3];
}

export class Opl2 {
  private readonly channels = Array.from({ length: 9 }, () => new Channel());
  private waveSelect = false;
  private deepTremolo = false;
  private deepVibrato = false;
  private clock = 0;
  private egTimer = 0;
  private egHalf = 0;
  private egAdd = 0;

  write(register: number, value: number): void {
    if (register === 0x01) this.waveSelect = (value & 0x20) !== 0;
    else if (register === 0xbd) {
      this.deepTremolo = (value & 0x80) !== 0;
      this.deepVibrato = (value & 0x40) !== 0;
    } else if (register >= 0xa0 && register <= 0xc8) this.writeChannel(register & 0xf0, register & 0x0f, value);
    else this.writeOperator(register & 0xe0, register & 0x1f, value);
  }

  private writeChannel(kind: number, index: number, value: number): void {
    const c = this.channels[index];
    if (!c) return;
    if (kind === 0xa0) {
      c.fnum = (c.fnum & 0x300) | value;
    } else if (kind === 0xb0) {
      c.fnum = (c.fnum & 0xff) | ((value & 3) << 8);
      c.block = (value >> 2) & 7;
      const on = (value & 0x20) !== 0;
      if (on !== c.keyOn) for (const op of [c.modulator, c.carrier]) this.key(op, c, on);
      c.keyOn = on;
    } else {
      c.feedback = (value >> 1) & 7;
      c.additive = (value & 1) !== 0;
    }
  }

  private writeOperator(kind: number, offset: number, value: number): void {
    const place = locate(offset);
    if (!place) return;
    const channel = this.channels[place[0]]!;
    const op = place[1] ? channel.carrier : channel.modulator;
    switch (kind) {
      case 0x20:
        op.tremolo = (value & 0x80) !== 0;
        op.vibrato = (value & 0x40) !== 0;
        op.sustained = (value & 0x20) !== 0;
        op.keyScaleRate = (value & 0x10) !== 0;
        op.multiplier = MULTIPLIERS[value & 15]!;
        break;
      case 0x40:
        op.kslShift = KSL_SHIFT[value >> 6]!;
        op.level = (value & 0x3f) << 2;
        break;
      case 0x60:
        op.attack = value >> 4;
        op.decay = value & 15;
        break;
      case 0x80:
        op.sustain = (value >> 4) === 15 ? 31 : value >> 4;
        op.release = value & 15;
        break;
      case 0xe0:
        op.wave = value & 3;
        break;
    }
  }

  private key(op: Operator, c: Channel, on: boolean): void {
    if (!on) {
      op.stage = 'release';
      return;
    }
    op.stage = 'attack';
    op.phase = 0;
    if (this.rate(op, c, op.attack) >= 60) op.envelope = 0;
  }

  /** Envelope rate corrected for the pitch of the note: 0-63. */
  private rate(op: Operator, c: Channel, value: number): number {
    if (value === 0) return 0;
    const scale = (c.block << 1) | (c.fnum >> 9);
    return Math.min(63, value * 4 + (op.keyScaleRate ? scale : scale >> 2));
  }

  /** One sample, the sum of all voices. */
  sample(): number {
    this.advanceClocks();
    let sum = 0;
    for (const c of this.channels) {
      if (!c.keyOn && c.modulator.envelope === EG_MAX && c.carrier.envelope === EG_MAX) continue;
      const { modulator: m, carrier } = c;
      const feedback = c.feedback ? (m.previous + m.output) >> (9 - c.feedback) : 0;
      m.previous = m.output;
      m.output = this.operate(m, c, feedback);
      carrier.output = this.operate(carrier, c, c.additive ? 0 : m.output);
      sum += c.additive ? m.output + carrier.output : carrier.output;
    }
    return sum;
  }

  private advanceClocks(): void {
    this.clock++;
    this.egHalf ^= 1;
    if (!this.egHalf) return;
    this.egTimer = (this.egTimer + 1) >>> 0;
    const lowest = this.egTimer & -this.egTimer;
    const shift = 31 - Math.clz32(lowest);
    this.egAdd = shift > 12 ? 0 : shift + 1;
  }

  private operate(op: Operator, c: Channel, modulation: number): number {
    const attenuation = Math.min(EG_MAX, op.envelope + op.level + this.keyScale(op, c) + (op.tremolo ? this.tremolo() : 0));
    const phase = ((op.phase >>> 9) + modulation) & 0x3ff;
    this.advancePhase(op, c);
    this.advanceEnvelope(op, c);
    return this.waveform(this.waveSelect ? op.wave : 0, phase, attenuation);
  }

  private keyScale(op: Operator, c: Channel): number {
    return Math.max(0, (KSL[c.fnum >> 6]! << 2) - ((8 - c.block) << 5)) >> op.kslShift;
  }

  private tremolo(): number {
    const position = (this.clock >> 6) % 210;
    return (position < 105 ? position : 210 - position) >> (this.deepTremolo ? 2 : 4);
  }

  private advancePhase(op: Operator, c: Channel): void {
    let fnum = c.fnum;
    if (op.vibrato) {
      const position = (this.clock >> 10) & 7;
      let range = (fnum >> 7) & 7;
      if ((position & 3) === 0) range = 0;
      else if (position & 1) range >>= 1;
      if (!this.deepVibrato) range >>= 1;
      fnum += position & 4 ? -range : range;
    }
    const base = (fnum << c.block) >> 1;
    op.phase = (op.phase + ((base * op.multiplier) >> 1)) & 0x7ffff;
  }

  private advanceEnvelope(op: Operator, c: Channel): void {
    const value = op.stage === 'attack' ? op.attack : op.stage === 'decay' ? op.decay
      : op.stage === 'sustain' && op.sustained ? 0 : op.release;
    const rate = this.rate(op, c, value);
    const step = rate ? this.envelopeStep(rate) : 0;
    if (op.stage === 'attack') {
      if (op.envelope === 0) op.stage = 'decay';
      else if (step > 0 && rate < 60) op.envelope += ~op.envelope >> (4 - step);
      return;
    }
    if (op.stage === 'decay' && op.envelope >> 4 >= op.sustain) {
      op.stage = 'sustain';
      return;
    }
    if (step > 0) op.envelope = op.envelope >= 0x1f8 ? EG_MAX : Math.min(EG_MAX, op.envelope + (1 << (step - 1)));
  }

  /** 0: the envelope does not move in this sample; otherwise the step, 1-3. */
  private envelopeStep(rate: number): number {
    const high = rate >> 2, low = rate & 3;
    if (high >= 12) return Math.min(3, (high & 3) + EG_STEPS[low]![this.egTimer & 3]!) || this.egHalf;
    if (!this.egHalf || this.egAdd === 0) return 0;
    switch (high + this.egAdd) {
      case 12: return 1;
      case 13: return low >> 1;
      case 14: return low & 1;
      default: return 0;
    }
  }

  private waveform(wave: number, phase: number, attenuation: number): number {
    const second = (phase & 0x200) !== 0;
    const mirrored = (phase & 0x100) !== 0;
    let level = LOG_SIN[mirrored ? ~phase & 0xff : phase & 0xff]!;
    if ((wave === 1 && second) || (wave === 3 && mirrored)) level = SILENT;
    level += attenuation << 3;
    const amplitude = level >= SILENT + 0xfff ? 0 : (EXP[level & 0xff]! << 1) >> (level >> 8);
    return second && wave === 0 ? -amplitude : amplitude;
  }
}
