// Modern effects: every sound is computed from formulas, without recordings. Does not depend on the browser.
import type { Sound } from '../engine/events.ts';

/** Peak level of each effect: frequent sounds are quieter than rare ones. */
export const PEAKS: Record<Sound, number> = {
  explosion: 0.95, infotron: 0.55, push: 0.65, fall: 0.85, bug: 0.5, base: 0.4, exit: 0.8,
};

/** Several variants of each sound, so that repeats differ. */
export function modernEffects(rate: number): Record<Sound, Float32Array[]> {
  const make = (sound: Sound, seconds: number, voices: ((noise: Noise) => Voice)[]) =>
    voices.map((voice, i) => render(rate, seconds, voice(noiseFrom(i + 1)), PEAKS[sound]));
  return {
    base: make('base', 0.09, [1, 1.12, 0.9, 1.05].map(k => n => crunch(rate, n, k))),
    infotron: make('infotron', 0.6, [0, 2, 4, 7].map(k => () => chime(987.8 * 2 ** (k / 12)))),
    push: make('push', 0.24, [1, 0.92, 1.08].map(k => n => scrape(rate, n, k))),
    fall: make('fall', 0.32, [1, 0.88, 1.1].map(k => n => thud(rate, n, k))),
    bug: make('bug', 0.11, [1, 1.2, 0.85, 1.4].map(k => n => zap(rate, n, k))),
    explosion: make('explosion', 1.5, [1, 0.88, 1.1].map(k => n => blast(rate, n, k))),
    exit: make('exit', 2.2, [() => fanfare]),
  };
}

type Voice = (t: number) => number;

const TAU = 2 * Math.PI;

type Noise = () => number;

/** Noise from -1 to 1, the same on every run. */
function noiseFrom(seed: number): Noise {
  let s = (seed * 0x9e3779b9) >>> 0;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 0x80000000 - 1;
  };
}

/** Second-order filter with a moving frequency, recomputed every 16 samples: inaudible and much faster. */
function filter(rate: number, kind: 'low' | 'band', q = 0.7): (x: number, freq: number) => number {
  const k = 1 / q;
  let a = 0, b = 0, g = 0, n = 0;
  return (x, freq) => {
    if (n++ % 16 === 0) g = Math.tan((Math.PI * Math.min(freq, rate * 0.45)) / rate);
    const band = (a + g * (x - b)) / (1 + g * (g + k));
    const low = b + g * band;
    a = 2 * band - a;
    b = 2 * low - b;
    return kind === 'low' ? low : band * k;
  };
}

/** A sine whose pitch drops from one frequency to another with time constant tau. */
function drop(t: number, from: number, to: number, tau: number): number {
  return Math.sin(TAU * (to * t + (from - to) * tau * (1 - Math.exp(-t / tau))));
}

const decay = (t: number, tau: number) => (t < 0 ? 0 : Math.exp(-t / tau));
/** Computes the sound, smooths the edges to avoid clicks and scales it to the peak. */
function render(rate: number, seconds: number, voice: Voice, peak: number): Float32Array {
  const out = new Float32Array(Math.round(seconds * rate));
  const fadeIn = 0.001 * rate, fadeOut = 0.2 * out.length;
  let max = 0;
  for (let i = 0; i < out.length; i++) {
    const v = voice(i / rate) * Math.min(1, i / fadeIn, (out.length - 1 - i) / fadeOut);
    out[i] = v;
    max = Math.max(max, Math.abs(v));
  }
  return out.map(v => (v * peak) / max);
}

/** Base: a short soft crunch. */
function crunch(rate: number, noise: Noise, k: number): Voice {
  const f = filter(rate, 'band', 1.2);
  return t => {
    const grains = decay(t, 0.012) + 0.6 * decay(t - 0.028 * k, 0.012);
    return f(noise(), 1700 * k) * grains + 0.5 * drop(t, 260 * k, 120, 0.02) * decay(t, 0.02);
  };
}

/** Infotron: two bell notes, the second a fourth higher. */
function chime(freq: number): Voice {
  return t => bell(t, freq, 0.09) + 0.9 * bell(t - 0.07, (freq * 4) / 3, 0.16);
}

function bell(t: number, freq: number, tau: number): number {
  if (t < 0) return 0;
  const attack = Math.min(1, t / 0.002);
  return attack * decay(t, tau) * Math.sin(TAU * freq * t + 1.4 * decay(t, tau / 3) * Math.sin(TAU * freq * 2 * t));
}

/** Push: scraping along the floor, with a thump at the start. */
function scrape(rate: number, noise: Noise, k: number): Voice {
  const f = filter(rate, 'band', 1.5);
  return t => {
    const rough = 0.6 + 0.4 * Math.sin(TAU * 38 * k * t);
    return 2 * f(noise(), (900 + 1500 * t) * k) * rough * Math.min(1, t / 0.02) * decay(t, 0.09)
      + 0.4 * drop(t, 260 * k, 110, 0.03) * decay(t, 0.04);
  };
}

/** Fall: a heavy stone. Distortion adds overtones; without them small speakers do not reproduce the thud. */
function thud(rate: number, noise: Noise, k: number): Voice {
  const f = filter(rate, 'low');
  return t => Math.tanh(2.5 * drop(t, 380 * k, 95 * k, 0.03) * decay(t, 0.06)) + 2.2 * f(noise(), 500 + 2500 * decay(t, 0.02)) * decay(t, 0.04);
}

/** Bug: an electric discharge. */
function zap(rate: number, noise: Noise, k: number): Voice {
  const f = filter(rate, 'band', 2);
  let spark = 0;
  return t => {
    if (noise() > 0.985) spark = 1;
    spark *= 1 - 260 / rate;
    const buzz = Math.sign(Math.sin(TAU * 110 * k * t));
    return f(noise() * spark + 0.25 * buzz, 2600 * k + 1200 * Math.sin(TAU * 31 * t)) * decay(t, 0.05);
  };
}

/** Explosion: a blow, a low rumble and settling noise. */
function blast(rate: number, noise: Noise, k: number): Voice {
  const body = filter(rate, 'low', 0.9), rumble = filter(rate, 'low');
  return t => {
    const n = noise();
    const crack = 1.8 * body(n, 350 + 6500 * k * decay(t, 0.12)) * decay(t, 0.25);
    const tail = rumble(n, 170 * k) * decay(t, 0.42) * 2.2;
    return Math.tanh(1.6 * (crack + tail + 1.1 * drop(t, 130 * k, 36, 0.09) * decay(t, 0.3)));
  };
}

/** Exit: a rising major arpeggio and a chord. The level ends in about a second; the chord is already sounding by then. */
function fanfare(t: number): number {
  const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
  let v = 0;
  notes.forEach((f, i) => { v += bell(t - i * 0.1, f, 0.22) + 0.55 * bell(t - 0.55, f, 0.5); });
  return v + 0.5 * bell(t - 0.55, 261.63, 0.6);
}
