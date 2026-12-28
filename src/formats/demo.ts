/** DEMOn.BIN: the level number, then bytes "repeats-1 | key"; 0xff ends the list. */
export interface Demo { level: number; data: Uint8Array }

export const parseDemo = (b: Uint8Array): Demo => ({ level: b[0]!, data: b.slice(1) });

export class DemoPlayer {
  private pos = 0;
  private left = 1;
  private key = 0;
  finished = false;
  private readonly demo: Demo;
  constructor(demo: Demo) { this.demo = demo; }

  /** The key for the next frame. */
  next(): number {
    if (--this.left > 0) return this.key;
    const b = this.demo.data[this.pos] ?? 0xff;
    if (b === 0xff) this.finished = true;
    else this.pos++;
    this.key = b & 15;
    this.left = (b >> 4) + 1;
    return this.key;
  }
}
