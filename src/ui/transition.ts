// Changes one view for another: the new one opens in a growing circle around Murphy.
// A view with depth also rises from a flat picture, or flattens before it is covered.
import type { View } from './view.ts';

const FLAT_MS = 700;
const DEPTH_MS = 1300;
/** The part of the time the circle takes when a view has depth. */
const CIRCLE_SHARE = 0.6;
/** A slow frame, such as the first one in 3D, must not swallow the animation. */
const MAX_STEP_MS = 40;
/** Radius of the bright line in the picture of the ring, see #ring in index.html. */
const RING_RADIUS = 256 * 0.8;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ease = (t: number) => t * t * (3 - 2 * t);

export class Transition {
  readonly from: View;
  private readonly to: View;
  private readonly ring: HTMLElement;
  private readonly duration: number;
  private passed = 0;

  /** ring is an element over both views, it marks the edge of the circle. */
  constructor(from: View, to: View, ring: HTMLElement) {
    this.from = from;
    this.to = to;
    this.ring = ring;
    this.duration = from.setDepth || to.setDepth ? DEPTH_MS : FLAT_MS;
    from.element.style.zIndex = '0';
    to.element.style.zIndex = '1';
    to.element.hidden = ring.hidden = false;
    this.advance(0);
  }

  get isOver(): boolean { return this.passed >= this.duration; }

  /** Call before the views are drawn. */
  advance(ms: number): void {
    this.passed += Math.min(ms, MAX_STEP_MS);
    const t = clamp01(this.passed / this.duration);
    this.to.setDepth?.(ease(clamp01((t - 1 + CIRCLE_SHARE) / CIRCLE_SHARE)));
    this.from.setDepth?.(1 - ease(clamp01(t / CIRCLE_SHARE)));
  }

  /** Call after the views are drawn: only then they know where Murphy is. */
  show(): void {
    const t = this.passed / this.duration;
    let circle = t;
    if (this.to.setDepth) circle = t / CIRCLE_SHARE;
    else if (this.from.setDepth) circle = (t - 1 + CIRCLE_SHARE) / CIRCLE_SHARE;
    circle = ease(clamp01(circle));
    const a = this.from.murphyAt, b = this.to.murphyAt;
    const x = a.x + (b.x - a.x) * circle, y = a.y + (b.y - a.y) * circle;
    const { clientWidth: w, clientHeight: h } = this.to.element;
    const radius = circle * Math.hypot(Math.max(x, w - x), Math.max(y, h - y));
    this.to.element.style.clipPath = `circle(${radius}px at ${x}px ${y}px)`;
    const { style } = this.ring;
    // Only scaled: drawing a glow of the right size in every frame halves the frame rate.
    style.transform = `translate(${x}px, ${y}px) scale(${radius / RING_RADIUS})`;
    style.opacity = String(clamp01(circle * 12) * (1 - circle));
  }

  /** Also ends an unfinished transition at once. */
  finish(): void {
    for (const v of [this.from, this.to]) {
      v.setDepth?.(1);
      v.element.style.clipPath = v.element.style.zIndex = '';
    }
    this.from.element.hidden = this.ring.hidden = true;
  }
}
