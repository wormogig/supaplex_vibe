import { Key } from '../engine/keys.ts';

const DIRECTIONS: Record<string, number> = {
  ArrowUp: Key.Up, ArrowLeft: Key.Left, ArrowDown: Key.Down, ArrowRight: Key.Right,
  KeyW: Key.Up, KeyA: Key.Left, KeyS: Key.Down, KeyD: Key.Right,
};

/** The last pressed direction wins; a short press is not lost between frames. */
export class Input {
  private held: string[] = [];
  private tapped: string | undefined;
  private space = false;
  private spaceTapped = false;

  down(code: string): boolean {
    if (code === 'Space') { this.space = this.spaceTapped = true; return true; }
    if (!(code in DIRECTIONS)) return false;
    if (!this.held.includes(code)) { this.held.push(code); this.tapped = code; }
    return true;
  }

  up(code: string): void {
    if (code === 'Space') this.space = false;
    this.held = this.held.filter(c => c !== code);
  }

  clear(): void { this.held = []; this.tapped = undefined; this.space = this.spaceTapped = false; }

  read(): number {
    const code = this.held.at(-1) ?? this.tapped;
    const space = this.space || this.spaceTapped;
    this.tapped = undefined;
    this.spaceTapped = false;
    if (!code) return space ? Key.Space : Key.None;
    return DIRECTIONS[code]! + (space ? 4 : 0);
  }
}
