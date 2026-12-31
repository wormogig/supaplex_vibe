// The game screen: plays any level and reports how it ended.
import { Engine } from '../engine/engine.ts';
import { DemoPlayer, type Demo } from '../formats/demo.ts';
import type { Sample } from '../formats/assets.ts';
import type { Level } from '../formats/level.ts';
import type { Sound } from '../engine/events.ts';
import { msg } from '../i18n/index.ts';
import { View3d } from '../3d/view-3d.ts';
import { ModernView } from '../modern/modern-view.ts';
import { FRAMES_PER_SECOND } from '../render/screen.ts';
import { AudioPlayer } from './audio.ts';
import { type ClassicResources, ClassicView } from './classic-view.ts';
import { Input } from './input.ts';
import type { MusicPlayer } from './music.ts';
import { Transition } from './transition.ts';
import type { View } from './view.ts';

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
/** After the tab has been idle, the missed time is not caught up. */
const MAX_DEBT_MS = 200;

export type Style = 'classic' | 'modern' | '3d';
export type Outcome = 'won' | 'lost' | 'left' | 'demoEnded';

export interface Play {
  level: Level;
  levelNumber: number;
  demo?: Demo;
  onEnd(outcome: Outcome): void;
}

export interface GameResources extends ClassicResources { samples: Map<Sound, Sample> }

interface Session {
  play: Play;
  engine: Engine;
  demo: DemoPlayer | undefined;
  /** What the player asked for; done when the explosion is over. */
  request?: Request;
}
type Request = 'leave' | 'restart';

export class Game {
  private readonly root: HTMLElement;
  private readonly views: Record<Style, View>;
  private view: View;
  private transition: Transition | undefined;
  private readonly ring: HTMLElement;
  private readonly statusLine: HTMLElement;
  private readonly audio: AudioPlayer;
  private readonly music: MusicPlayer;
  private readonly input = new Input();
  private session: Session | undefined;
  private paused = false;
  private speed = SPEEDS.indexOf(1);
  private last = 0;
  private debt = 0;

  constructor(root: HTMLElement, resources: GameResources, music: MusicPlayer) {
    this.root = root;
    this.music = music;
    this.views = {
      classic: new ClassicView(root.querySelector('#screen')!, resources),
      modern: new ModernView(root.querySelector('#modern')!),
      '3d': new View3d(root.querySelector('#view3d')!),
    };
    this.view = this.views.classic;
    this.ring = root.querySelector('#ring')!;
    this.statusLine = root.querySelector('#state')!;
    this.audio = new AudioPlayer(resources.samples);

    addEventListener('resize', () => this.fit());
    addEventListener('blur', () => this.input.clear());
    addEventListener('pointerdown', () => this.audio.unlock());
    addEventListener('keyup', e => this.input.up(e.code));
    addEventListener('keydown', e => this.onKey(e));
    this.fit();
    requestAnimationFrame(t => { this.last = t; this.loop(t); });
  }

  /** Can be called in the middle of a level. */
  setStyle(style: Style): void {
    const from = this.view, to = this.views[style];
    this.audio.setStyle(style === 'classic' ? 'classic' : 'modern');
    if (from === to) return;
    this.endTransition();
    this.view = to;
    if (this.session && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.transition = new Transition(from, to, this.ring);
    } else {
      from.element.hidden = true;
      to.element.hidden = false;
    }
    this.fit();
    this.transition?.show();
  }

  private endTransition(): void {
    this.transition?.finish();
    this.transition = undefined;
  }

  start(play: Play): void {
    const engine = new Engine(play.level, Date.now());
    this.session = { play, engine, demo: play.demo && new DemoPlayer(play.demo) };
    for (const v of Object.values(this.views)) v.start(engine, play.level);
    this.paused = false;
    this.audio.reset();
    this.music.release();
    this.input.clear();
    this.root.hidden = false;
    this.draw();
    this.showStatus();
  }

  private end(outcome: Outcome): void {
    const session = this.session;
    if (!session) return;
    this.session = undefined;
    this.endTransition();
    this.audio.reset();
    this.music.release();
    this.root.hidden = true;
    session.play.onEnd(outcome);
  }

  /** As in the original, Murphy blows up first. If the level is already ending, there is no wait. */
  private request(request: Request): void {
    const session = this.session!;
    if (session.engine.isEnding) return this.fulfil(session, request);
    session.request = request;
    session.engine.giveUp();
    this.paused = false;
  }

  private fulfil(session: Session, request: Request): void {
    if (request === 'restart') this.start(session.play);
    else this.end('left');
  }

  private tick(session: Session): void {
    const { engine, demo, request } = session;
    engine.step(demo ? demo.next() : this.input.read());
    for (const v of Object.values(this.views)) v.step(engine);
    engine.sounds.forEach(s => this.audio.play(s));
    if (engine.sounds.includes('exit')) this.music.hold();
    if (request && engine.finished && !engine.won) {
      this.fulfil(session, request);
    } else if (demo) {
      if (demo.finished || engine.finished) this.end('demoEnded');
    } else if (engine.finished) {
      this.end(engine.won ? 'won' : 'lost');
    }
  }

  private loop(now: number): void {
    const passed = now - this.last;
    this.debt = Math.min(this.debt + passed * SPEEDS[this.speed]!, MAX_DEBT_MS);
    this.last = now;
    const step = 1000 / FRAMES_PER_SECOND;
    let changed = false;
    while (this.debt >= step) {
      this.debt -= step;
      if (this.session && !this.paused) { this.tick(this.session); changed = true; }
    }
    if (this.transition) {
      this.transition.advance(passed);
      this.draw(this.paused ? 1 : this.debt / step);
      this.transition.show();
      if (this.transition.isOver) this.endTransition();
    } else if (this.view.smooth && !this.paused) {
      this.draw(this.debt / step);
    } else if (changed) {
      // While paused, the picture stays on the last frame.
      this.draw();
    }
    requestAnimationFrame(t => this.loop(t));
  }

  /** alpha is the part of the time to the next game frame that has already passed. */
  private draw(alpha = 1): void {
    if (!this.session) return;
    const { play, engine, demo } = this.session;
    const info = {
      player: demo ? 'DEMO' : '', levelNumber: play.levelNumber, title: play.level.title,
      frame: engine.frame, infotronsLeft: engine.infotronsLeft, redDisks: engine.redDisks,
    };
    this.shown.forEach(v => v.draw(info, alpha));
  }

  private onKey(e: KeyboardEvent): void {
    this.audio.unlock();
    if (!this.session || e.ctrlKey || e.altKey || e.metaKey) return;
    if (this.input.down(e.code)) {
      e.preventDefault();
      return;
    }
    if (e.repeat) return;
    switch (e.code) {
      // Marks the key as used: otherwise the same press would also close the editor that opens.
      case 'Escape': e.preventDefault(); this.request('leave'); break;
      case 'KeyR': if (!this.session.demo) this.request('restart'); break;
      case 'KeyK': this.session.engine.giveUp(); return;
      case 'KeyP': this.paused = !this.paused; break;
      case 'KeyM': this.audio.toggleMute(); break;
      case 'Minus': case 'NumpadSubtract': this.speed = Math.max(0, this.speed - 1); break;
      case 'Equal': case 'NumpadAdd': this.speed = Math.min(SPEEDS.length - 1, this.speed + 1); break;
      default: return;
    }
    this.showStatus();
  }

  private showStatus(): void {
    this.statusLine.textContent = [
      this.paused && msg.paused, msg.speed(SPEEDS[this.speed]!), this.audio.muted && msg.effectsOff,
    ].filter(Boolean).join(' · ');
  }

  /** During a transition both views are on the screen. */
  private get shown(): View[] { return this.transition ? [this.transition.from, this.view] : [this.view]; }

  private fit(): void {
    this.shown.forEach(v => v.fit());
    this.draw();
  }
}
