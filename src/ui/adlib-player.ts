// The original melody: notes from ADLIB.SND played by the OPL2 model.
import { AdlibSong, TICKS_PER_SECOND } from '../audio/adlib-song.ts';
import { Opl2, OPL_RATE, OPL_VOICE_PEAK } from '../audio/opl2.ts';

const MAIN_SONG = 0;
const VOICES = 5;
const VOLUME = 0.5;
/** Small chunks, so that computing sound does not delay drawing. */
const CHUNK_SECONDS = 0.1;
/** Sound prepared in advance in case the page stalls. */
const AHEAD_SECONDS = 1;
const REFILL_MS = 100;

export class AdlibPlayer {
  private readonly chip = new Opl2();
  private readonly song: AdlibSong;
  private ctx: AudioContext | undefined;
  private output: GainNode | undefined;
  private queuedUntil = 0;
  private samplesToTick = 0;
  private playing = false;

  constructor(driver: Uint8Array) {
    this.song = new AdlibSong(driver, MAIN_SONG, (register, value) => this.chip.write(register, value));
    setInterval(() => this.refill(), REFILL_MS);
  }

  /** Continues from the place where stop() paused the melody. */
  start(): void {
    if (!this.ctx) {
      // The chip's own rate: otherwise the browser would resample each chunk separately and the joints would click.
      this.ctx = new AudioContext({ sampleRate: OPL_RATE });
      this.output = new GainNode(this.ctx, { gain: VOLUME });
      this.output.connect(this.ctx.destination);
    }
    this.playing = true;
    this.refill();
    void this.ctx.resume();
  }

  stop(): void {
    this.playing = false;
    void this.ctx?.suspend();
  }

  private refill(): void {
    const { ctx, output } = this;
    if (!ctx || !output || !this.playing) return;
    this.queuedUntil = Math.max(this.queuedUntil, ctx.currentTime);
    while (this.queuedUntil < ctx.currentTime + AHEAD_SECONDS) {
      const buffer = ctx.createBuffer(1, Math.round(CHUNK_SECONDS * OPL_RATE), OPL_RATE);
      this.render(buffer.getChannelData(0));
      const source = new AudioBufferSourceNode(ctx, { buffer });
      source.connect(output);
      source.start(this.queuedUntil);
      this.queuedUntil += buffer.duration;
    }
  }

  private render(samples: Float32Array): void {
    for (let i = 0; i < samples.length; i++) {
      if (this.samplesToTick <= 0) {
        this.song.tick();
        this.samplesToTick += OPL_RATE / TICKS_PER_SECOND;
      }
      this.samplesToTick--;
      samples[i] = this.chip.sample() / (VOICES * OPL_VOICE_PEAK);
    }
  }
}
