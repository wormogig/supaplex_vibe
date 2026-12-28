import { AdlibPlayer } from './adlib-player.ts';

const STORAGE_KEY = 'supaplex.music';

export class MusicPlayer {
  private readonly player: AdlibPlayer;
  private on = true;
  private unlocked = false;
  private held = false;

  constructor(driver: Uint8Array) {
    this.player = new AdlibPlayer(driver);
    try { this.on = localStorage.getItem(STORAGE_KEY) !== 'off'; } catch { /* storage unavailable */ }
    document.addEventListener('visibilitychange', () => this.update());
  }

  get enabled(): boolean { return this.on; }

  /** Browsers allow sound only after a user action. */
  unlock(): void {
    if (this.unlocked) return;
    this.unlocked = true;
    this.update();
  }

  toggle(): void {
    this.on = !this.on;
    try { localStorage.setItem(STORAGE_KEY, this.on ? 'on' : 'off'); } catch { /* not saved */ }
    this.update();
  }

  /** Silent until release(): the original also makes room for the exit sound. */
  hold(): void { this.held = true; this.update(); }
  release(): void { this.held = false; this.update(); }

  private update(): void {
    if (this.unlocked && this.on && !this.held && !document.hidden) this.player.start();
    else this.player.stop();
  }
}
