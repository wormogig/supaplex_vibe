import { modernEffects } from '../audio/modern-effects.ts';
import type { Sound } from '../engine/events.ts';
import type { Sample } from '../formats/assets.ts';

export type EffectsStyle = 'classic' | 'modern';

interface Effects {
  play(name: Sound, muted: boolean): void;
  stop(): void;
  /** A level has started or ended. */
  reset(): void;
}

export class AudioPlayer {
  muted = false;
  private ctx: AudioContext | undefined;
  private sets: Record<EffectsStyle, Effects> | undefined;
  private style: EffectsStyle = 'classic';
  private readonly samples: Map<Sound, Sample>;

  constructor(samples: Map<Sound, Sample>) { this.samples = samples; }

  /** Browsers allow sound only after a user action. */
  unlock(): void {
    if (this.ctx) return void this.ctx.resume();
    this.ctx = new AudioContext();
    this.sets = { classic: new ClassicEffects(this.ctx, this.samples), modern: new ModernEffects(this.ctx) };
  }

  setStyle(style: EffectsStyle): void {
    if (style === this.style) return;
    this.current?.stop();
    this.style = style;
    this.current?.reset();
  }

  play(name: Sound): void { this.current?.play(name, this.muted); }
  reset(): void { this.current?.reset(); }

  toggleMute(): void {
    this.muted = !this.muted;
    if (this.muted) this.current?.stop();
  }

  private get current(): Effects | undefined { return this.sets?.[this.style]; }
}

/** One effect sounds at a time; a more important one interrupts a less important one (priorities and durations from the EXE). */
const RULES: Record<Sound, { below: number; priority: number; ticks: number }> = {
  explosion: { below: 5, priority: 5, ticks: 15 },
  infotron: { below: 5, priority: 4, ticks: 15 },
  push: { below: 2, priority: 2, ticks: 7 },
  fall: { below: 2, priority: 2, ticks: 7 },
  bug: { below: 3, priority: 3, ticks: 3 },
  base: { below: 1, priority: 1, ticks: 3 },
  exit: { below: 99, priority: 10, ticks: 250 },
};
const TICK_MS = 20;

class ClassicEffects implements Effects {
  private readonly ctx: AudioContext;
  private readonly buffers = new Map<Sound, AudioBuffer>();
  private readonly output: GainNode;
  private source: AudioBufferSourceNode | undefined;
  private priority = 0;
  private busyUntil = 0;

  constructor(ctx: AudioContext, samples: Map<Sound, Sample>) {
    this.ctx = ctx;
    this.output = new GainNode(ctx, { gain: 0.5 });
    this.output.connect(ctx.destination);
    for (const [name, s] of samples) this.buffers.set(name, toBuffer(ctx, s.rate, [s.data]));
  }

  play(name: Sound, muted: boolean): void {
    const now = performance.now();
    if (now >= this.busyUntil) this.priority = 0;
    const rule = RULES[name];
    if (this.priority >= rule.below) return;
    this.priority = rule.priority;
    this.busyUntil = now + rule.ticks * TICK_MS;
    if (muted) return;
    this.stop();
    this.source = new AudioBufferSourceNode(this.ctx, { buffer: this.buffers.get(name)! });
    this.source.connect(this.output);
    this.source.start();
  }

  stop(): void { this.source?.stop(); this.source = undefined; }
  reset(): void { this.stop(); this.priority = 0; this.busyUntil = 0; }
}

/** Identical sounds do not repeat faster than this: ten stones landing at once are heard as one. */
const MIN_GAP_MS = 50;
const ECHO_SECONDS = 0.9;
const ECHO_LEVEL = 0.16;

/** Sounds overlap; a shared limiter keeps them from clipping. */
class ModernEffects implements Effects {
  private readonly ctx: AudioContext;
  private readonly buffers: Record<Sound, AudioBuffer[]>;
  private readonly input: GainNode;
  private readonly playing = new Set<AudioBufferSourceNode>();
  private readonly lastPlayed = new Map<Sound, number>();
  private count = 0;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    const effects = modernEffects(ctx.sampleRate);
    this.buffers = Object.fromEntries(Object.entries(effects)
      .map(([name, variants]) => [name, variants.map(v => toBuffer(ctx, ctx.sampleRate, [v]))])) as Record<Sound, AudioBuffer[]>;
    this.input = new GainNode(ctx, { gain: 0.8 });
    const limiter = new DynamicsCompressorNode(ctx, { threshold: -10, knee: 6, ratio: 12, attack: 0.002, release: 0.15 });
    const echo = new ConvolverNode(ctx, { buffer: echoOf(ctx) });
    this.input.connect(limiter);
    this.input.connect(echo).connect(new GainNode(ctx, { gain: ECHO_LEVEL })).connect(limiter);
    limiter.connect(ctx.destination);
  }

  play(name: Sound, muted: boolean): void {
    const now = performance.now();
    if (muted || now - (this.lastPlayed.get(name) ?? -Infinity) < MIN_GAP_MS) return;
    this.lastPlayed.set(name, now);
    const variants = this.buffers[name];
    const source = new AudioBufferSourceNode(this.ctx, { buffer: variants[this.count++ % variants.length]! });
    this.playing.add(source);
    source.onended = () => { this.playing.delete(source); source.disconnect(); };
    source.connect(this.input);
    source.start();
  }

  stop(): void { for (const s of this.playing) s.stop(); }
  /** Sounds last a couple of seconds at most and fade by themselves: stopping them would cut the exit chord off with the level. */
  reset(): void { this.lastPlayed.clear(); }
}

function toBuffer(ctx: AudioContext, rate: number, channels: ArrayLike<number>[]): AudioBuffer {
  const buffer = ctx.createBuffer(channels.length, channels[0]!.length, rate);
  channels.forEach((c, i) => buffer.getChannelData(i).set(c));
  return buffer;
}

/** Impulse response of a small room: decaying noise, different on the left and right. */
function echoOf(ctx: AudioContext): AudioBuffer {
  const length = Math.round(ECHO_SECONDS * ctx.sampleRate);
  const channel = () => Float32Array.from({ length }, (_, i) => (Math.random() * 2 - 1) * (1 - i / length) ** 4);
  return toBuffer(ctx, ctx.sampleRate, [channel(), channel()]);
}
