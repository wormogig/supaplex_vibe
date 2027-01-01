// The original look: a 320x200 picture made of the original sprites.
import type { Engine } from '../engine/engine.ts';
import type { Level } from '../formats/level.ts';
import { FieldRenderer } from '../render/field-renderer.ts';
import { cameraOf, type PanelGraphics, type PanelInfo, renderScreen, SCREEN_HEIGHT, SCREEN_WIDTH } from '../render/screen.ts';
import type { GameGraphics } from '../render/video.ts';
import type { View } from './view.ts';

export interface ClassicResources { graphics: GameGraphics; panel: PanelGraphics; palette: Uint32Array }

export class ClassicView implements View {
  readonly canvas: HTMLCanvasElement;
  get element(): HTMLElement { return this.canvas.parentElement!; }
  readonly smooth = false;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly image: ImageData;
  private readonly pixels: Uint32Array;
  private readonly indexed = new Uint8Array(SCREEN_WIDTH * SCREEN_HEIGHT);
  private readonly resources: ClassicResources;
  private field!: FieldRenderer;

  constructor(canvas: HTMLCanvasElement, resources: ClassicResources) {
    this.canvas = canvas;
    this.resources = resources;
    this.ctx = canvas.getContext('2d')!;
    this.image = this.ctx.createImageData(SCREEN_WIDTH, SCREEN_HEIGHT);
    this.pixels = new Uint32Array(this.image.data.buffer);
  }

  start(_engine: Engine, level: Level): void { this.field = new FieldRenderer(this.resources.graphics, level); }
  step(engine: Engine): void { this.field.apply(engine.visuals); }

  draw(info: PanelInfo): void {
    renderScreen(this.indexed, this.field, this.resources.panel, info);
    this.indexed.forEach((c, i) => { this.pixels[i] = this.resources.palette[c]!; });
    this.ctx.putImageData(this.image, 0, 0);
  }

  get murphyAt(): { x: number; y: number } {
    const { canvas, field } = this, corner = cameraOf(field), scale = canvas.clientWidth / SCREEN_WIDTH;
    return { x: canvas.offsetLeft + (field.murphyX + 8 - corner.x) * scale, y: canvas.offsetTop + (field.murphyY + 8 - corner.y) * scale };
  }

  fit(): void {
    const k = Math.min(innerWidth / SCREEN_WIDTH, (innerHeight - 40) / SCREEN_HEIGHT);
    const scale = k >= 1 ? Math.floor(k) : k;
    this.canvas.style.width = `${SCREEN_WIDTH * scale}px`;
    this.canvas.style.height = `${SCREEN_HEIGHT * scale}px`;
  }
}
