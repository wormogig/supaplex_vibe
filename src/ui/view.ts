import type { Engine } from '../engine/engine.ts';
import type { Level } from '../formats/level.ts';
import type { PanelInfo } from '../render/screen.ts';

/** A way to show the game. Every view receives every frame, so views can be switched in the middle of a level. */
export interface View {
  /** Shown and hidden when the view is switched. */
  readonly element: HTMLElement;
  /** Whether to redraw between game frames. */
  readonly smooth: boolean;
  start(engine: Engine, level: Level): void;
  /** Called after every Engine.step. */
  step(engine: Engine): void;
  draw(info: PanelInfo, alpha: number): void;
  fit(): void;
  /** The middle of Murphy in the last picture, in page pixels from the corner of the element. */
  readonly murphyAt: { x: number; y: number };
  /** Only for a view with depth: 0 is flat, 1 is the usual look. */
  setDepth?(depth: number): void;
}
