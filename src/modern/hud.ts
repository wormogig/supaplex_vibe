// The bar below the field: level, time, red disks and infotrons left.
import { msg } from '../i18n/index.ts';
import { FRAMES_PER_SECOND, type PanelInfo } from '../render/screen.ts';
import * as art from './art.ts';

/** In page pixels. */
export const HUD_HEIGHT = 46;

/** width and top are in canvas pixels, ratio is their number in a page pixel. */
export function drawHud(ctx: CanvasRenderingContext2D, info: PanelInfo, canvasWidth: number, top: number, ratio: number): void {
  const width = canvasWidth / ratio, middle = HUD_HEIGHT / 2;
  ctx.save();
  ctx.translate(0, top);
  ctx.scale(ratio, ratio);
  ctx.fillStyle = '#11161e';
  ctx.fillRect(0, 0, width, HUD_HEIGHT);
  ctx.fillStyle = '#2b3644';
  ctx.fillRect(0, 0, width, 1);
  ctx.textBaseline = 'middle';
  const text = (s: string, x: number, color: string, align: CanvasTextAlign, font = '600 18px system-ui, sans-serif') => {
    ctx.font = font;
    ctx.textAlign = align;
    ctx.fillStyle = color;
    ctx.fillText(s, x, middle + 1);
    return ctx.measureText(s).width;
  };
  const number = text(String(info.levelNumber).padStart(3, '0'), 20, '#7f8fa3', 'left');
  text([info.title.replace(/^[-\s]+|[-\s]+$/g, ''), info.player && `(${info.player})`].filter(Boolean).join(' '), 32 + number, '#eef3f8', 'left');
  const seconds = Math.floor(info.frame / FRAMES_PER_SECOND);
  text(`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`, width / 2, '#eef3f8', 'center', '600 20px ui-monospace, monospace');
  const icon = (paint: art.Paint, x: number) => {
    ctx.save();
    ctx.translate(x, middle);
    ctx.scale(0.3, 0.3);
    paint(ctx);
    ctx.restore();
  };
  const left = info.infotronsLeft;
  const used = text(left ? String(left) : msg.exitOpen, width - 20, left ? '#8fd4ff' : '#3dff9a', 'right');
  icon(art.infotron(0), width - 42 - used);
  if (info.redDisks) {
    const x = width - 90 - used;
    icon(art.redDisk, x - 22 - text(String(info.redDisks), x, '#ff8a7a', 'right'));
  }
  ctx.restore();
}
