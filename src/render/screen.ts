// Composes the 320x200 frame: a window of the field and the panel below.
import { drawText } from '../formats/assets.ts';
import { HEIGHT, WIDTH } from '../formats/level.ts';
import type { FieldRenderer } from './field-renderer.ts';

export const SCREEN_WIDTH = 320;
export const SCREEN_HEIGHT = 200;
const FIELD_WIDTH = WIDTH * 16;
const FIELD_HEIGHT = HEIGHT * 16;
const PANEL_HEIGHT = 24;
const VIEW_HEIGHT = SCREEN_HEIGHT - PANEL_HEIGHT;
export const FRAMES_PER_SECOND = 35;

const RED = 6;
const GREEN = 8;

export interface PanelGraphics { background: Uint8Array; font: Uint8Array }
export interface PanelInfo {
  player: string;
  levelNumber: number;
  title: string;
  frame: number;
  infotronsLeft: number;
  redDisks: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const pad = (n: number, width: number) => String(n).padStart(width, '0');

/** The corner of the visible window. The outermost walls are half visible, as in the original. */
export const cameraOf = (field: FieldRenderer): { x: number; y: number } => ({
  x: clamp(field.murphyX - 152, 8, FIELD_WIDTH - 8 - SCREEN_WIDTH),
  y: clamp(field.murphyY - 88, 0, FIELD_HEIGHT - 16 - VIEW_HEIGHT),
});

export function renderScreen(out: Uint8Array, field: FieldRenderer, panel: PanelGraphics, info: PanelInfo): void {
  const { x, y } = cameraOf(field);
  field.video.readWindow(out, SCREEN_WIDTH, x, y, SCREEN_WIDTH, VIEW_HEIGHT);

  const p = out.subarray(VIEW_HEIGHT * SCREEN_WIDTH);
  p.set(panel.background);
  const text = (s: string, tx: number, ty: number, color: number) => drawText(p, SCREEN_WIDTH, panel.font, s, tx, ty, color);
  const seconds = Math.floor(info.frame / FRAMES_PER_SECOND);
  text(info.player.padEnd(8).slice(0, 8), 72, 3, RED);
  text(pad(Math.floor(seconds / 3600), 2), 160, 3, RED);
  text(pad(Math.floor(seconds / 60) % 60, 2), 184, 3, RED);
  text(pad(seconds % 60, 2), 208, 3, RED);
  text(pad(info.levelNumber, 3), 16, 14, GREEN);
  text(info.title, 48, 14, GREEN);
  text(pad(info.infotronsLeft, 3), 272, 14, info.infotronsLeft ? GREEN : RED);
  if (info.redDisks) text(String(info.redDisks % 10), 304, 14, RED);
}
