// Drawings of the modern view. Each draws one cell around the origin; a cell is 100 by 100.
import { T } from '../engine/tiles.ts';

export type Ctx = CanvasRenderingContext2D;
export type Paint = (c: Ctx) => void;
const TAU = Math.PI * 2;

export const FLOOR = '#080b11';

function box(c: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient): void {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fillStyle = fill;
  c.fill();
}
function disc(c: Ctx, x: number, y: number, r: number, fill: string | CanvasGradient): void {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fillStyle = fill;
  c.fill();
}
function line(c: Ctx, color: string, width: number, ...points: [number, number][]): void {
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineCap = c.lineJoin = 'round';
  c.stroke();
}
function vertical(c: Ctx, top: string, bottom: string): CanvasGradient {
  const g = c.createLinearGradient(0, -50, 0, 50);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  return g;
}
function radial(c: Ctx, x: number, y: number, r: number, ...stops: [number, string][]): CanvasGradient {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  stops.forEach(([at, color]) => g.addColorStop(at, color));
  return g;
}
function glow(c: Ctx, color: string, blur: number, paint: () => void): void {
  c.save();
  c.shadowColor = color;
  // Shadow blur does not scale with the drawing.
  c.shadowBlur = blur * c.getTransform().a;
  paint();
  c.restore();
}

// ------------------------------------------------------------------- field

const TRACES: [number, number][][][] = [
  [[[-50, -22], [-18, -22], [6, 2], [50, 2]], [[-24, 50], [-24, 26], [-4, 14]], [[24, -50], [24, -26]]],
  [[[-50, 20], [-22, 20], [-6, 4], [-6, -50]], [[50, -18], [24, -18], [16, -26]], [[20, 50], [20, 24], [34, 12]]],
  [[[-50, -8], [-30, -8], [-10, 12], [-10, 50]], [[50, 24], [22, 24], [8, 10], [8, -14]], [[-26, -50], [-26, -32]]],
  [[[-50, 30], [10, 30], [28, 12], [50, 12]], [[-14, -50], [-14, -20], [6, -4]], [[50, -30], [30, -30]]],
];
export const BASE_VARIANTS = TRACES.length;

export const base = (variant: number): Paint => c => {
  c.fillStyle = '#0d5238';
  c.fillRect(-50, -50, 100, 100);
  for (const trace of TRACES[variant]!) {
    line(c, '#083a28', 9, ...trace.map(([x, y]): [number, number] => [x, y + 2]));
    line(c, '#1c8a5c', 5, ...trace);
    const [x, y] = trace.at(-1)!;
    if (Math.abs(x) < 50 && Math.abs(y) < 50) {
      disc(c, x, y, 7, '#59c795');
      disc(c, x, y, 3, '#08301f');
    }
  }
};

const wall: Paint = c => {
  c.fillStyle = '#1b2129';
  c.fillRect(-50, -50, 100, 100);
  box(c, -48, -48, 96, 96, 9, vertical(c, '#8390a0', '#39424e'));
  box(c, -40, -40, 80, 80, 6, vertical(c, '#4a5563', '#5d6979'));
  line(c, '#ffffff30', 3, [-38, 36], [-38, -38], [36, -38]);
};

const panel: Paint = c => {
  c.fillStyle = '#1b2129';
  c.fillRect(-50, -50, 100, 100);
  box(c, -48, -48, 96, 96, 9, vertical(c, '#3c4653', '#272e38'));
  for (const [x, y] of [[-38, -38], [38, -38], [-38, 38], [38, 38]] as const) disc(c, x, y, 3.5, '#6d7a8a');
};

const lamp = (color: string, bright: string): Paint => c => {
  panel(c);
  disc(c, 0, 0, 27, '#12161c');
  glow(c, color, 22, () => disc(c, 0, 0, 20, radial(c, -6, -7, 26, [0, bright], [0.6, color], [1, '#00000090'])));
};

function resistor(c: Ctx, y: number, bands: string[]): void {
  line(c, '#9aa7b6', 4, [-48, y], [48, y]);
  box(c, -27, y - 9, 54, 18, 8, '#d3b98a');
  bands.forEach((color, i) => { c.fillStyle = color; c.fillRect(-19 + i * 12, y - 9, 6, 18); });
}
const resistors: Paint = c => {
  panel(c);
  resistor(c, -26, ['#d23b2f', '#e8c93a', '#2f62d2', '#8a5a2a']);
  resistor(c, 0, ['#2f9e55', '#d23b2f', '#e8c93a', '#8a5a2a']);
  resistor(c, 26, ['#2f62d2', '#e07b28', '#d23b2f', '#8a5a2a']);
};
const turned = (paint: Paint): Paint => c => { c.save(); c.rotate(Math.PI / 2); paint(c); c.restore(); };

const HARDWARE: Paint[] = [
  c => {
    panel(c);
    disc(c, -15, -14, 17, radial(c, -20, -20, 24, [0, '#b8c6d6'], [1, '#4e5b6b']));
    line(c, '#2a323c', 4, [-25, -14], [-5, -14]);
    box(c, 12, -32, 18, 44, 4, '#3565b0');
    box(c, -30, 16, 60, 14, 5, '#c98a2e');
  },
  lamp('#25c46a', '#c8ffdf'), lamp('#3a82ff', '#d3e4ff'), lamp('#ff4636', '#ffd6cf'),
  c => {
    panel(c);
    c.save();
    c.beginPath();
    c.roundRect(-36, -36, 72, 72, 5);
    c.clip();
    c.fillStyle = '#e9b41c';
    c.fillRect(-50, -50, 100, 100);
    for (let i = -100; i < 100; i += 34) line(c, '#15181c', 15, [i, 60], [i + 110, -50]);
    c.restore();
  },
  c => {
    panel(c);
    resistor(c, -22, ['#d23b2f', '#e8c93a', '#2f62d2', '#8a5a2a']);
    box(c, -26, 4, 24, 30, 5, vertical(c, '#4c8be0', '#234a86'));
    box(c, 6, 4, 24, 30, 5, vertical(c, '#e0a24c', '#8a5a1c'));
  },
  c => {
    panel(c);
    box(c, -36, -18, 72, 40, 12, vertical(c, '#e0523f', '#7c2015'));
    c.fillStyle = '#ffffff50';
    c.fillRect(-28, -12, 56, 6);
    line(c, '#9aa7b6', 5, [-48, 2], [-36, 2]);
    line(c, '#9aa7b6', 5, [36, 2], [48, 2]);
  },
  resistors, turned(resistors), resistors,
];

/** joined is the side on which the chip continues into the next cell. */
const chip = (joined?: 'left' | 'right' | 'top' | 'bottom'): Paint => c => {
  c.fillStyle = FLOOR;
  c.fillRect(-50, -50, 100, 100);
  const across = joined === 'top' || joined === 'bottom';
  for (let i = -36; i <= 36; i += 18) {
    c.fillStyle = '#b9c4d0';
    if (across) { c.fillRect(-49, i - 4, 98, 8); } else { c.fillRect(i - 4, -49, 8, 98); }
  }
  const [l, r, t, b] = [joined === 'left' ? -50 : -44, joined === 'right' ? 50 : 44, joined === 'top' ? -50 : -44, joined === 'bottom' ? 50 : 44];
  const inner = across ? { x: -38, y: t, w: 76, h: b - t } : { x: l, y: -38, w: r - l, h: 76 };
  const round = 7;
  c.beginPath();
  c.roundRect(inner.x, inner.y, inner.w, inner.h, [
    joined === 'left' || joined === 'top' ? 0 : round, joined === 'right' || joined === 'top' ? 0 : round,
    joined === 'right' || joined === 'bottom' ? 0 : round, joined === 'left' || joined === 'bottom' ? 0 : round]);
  c.fillStyle = '#20262f';
  c.fill();
  if (across) { c.fillStyle = '#ffffff18'; c.fillRect(-38, t + 4, 5, b - t - 8); } else { c.fillStyle = '#ffffff18'; c.fillRect(l + 4, -38, r - l - 8, 5); }
  if (joined !== 'left' && joined !== 'top') disc(c, across ? 0 : -28, across ? -28 : 0, 6, '#0d1116');
  if (!joined) { c.fillStyle = '#7d8a99'; c.font = 'bold 20px monospace'; c.textAlign = 'center'; c.fillText('SPX', 8, 8); }
};

// Ports look like in the original: a red corrugated hose between steel flanges. A one-way port has a long funnel
// at the entrance and a thin flange at the exit. Everything is drawn lying along x with the light from above.

/** Shading of a cylinder of the given radius. */
function cylinder(c: Ctx, radius: number, ...stops: [number, string][]): CanvasGradient {
  const g = c.createLinearGradient(0, -radius, 0, radius);
  stops.forEach(([at, color]) => g.addColorStop(at, color));
  return g;
}

function hose(c: Ctx, from: number, to: number, radius: number): void {
  const count = Math.max(1, Math.round((to - from) / 10)), step = (to - from) / count;
  c.fillStyle = cylinder(c, radius, [0, '#2c0503'], [0.3, '#8c1a10'], [0.6, '#4d0b06'], [1, '#170201']);
  c.fillRect(from, -radius + 4, to - from, radius * 2 - 8);
  const rib = cylinder(c, radius, [0, '#7c150d'], [0.14, '#e0301f'], [0.27, '#ffb27a'], [0.38, '#ee3a26'], [0.62, '#b81d12'], [0.85, '#6e1a0c'], [1, '#3a0c05']);
  for (let i = 0; i < count; i++) box(c, from + step * i + 1.2, -radius, step - 2.4, radius * 2, 3.5, rib);
}

/** Steel flange that opens towards the edge of the cell at x = -50. */
function flange(c: Ctx, length: number, neck: number, mouth: number): void {
  const end = -50 + length, lip = Math.min(6, length * 0.4);
  c.beginPath();
  c.moveTo(-50, -mouth);
  c.lineTo(-50 + lip, -mouth);
  c.bezierCurveTo(-50 + length * 0.55, -mouth, -50 + length * 0.5, -neck, end, -neck);
  c.lineTo(end, neck);
  c.bezierCurveTo(-50 + length * 0.5, neck, -50 + length * 0.55, mouth, -50 + lip, mouth);
  c.lineTo(-50, mouth);
  c.closePath();
  c.fillStyle = cylinder(c, mouth, [0, '#59636f'], [0.16, '#a9b5c2'], [0.3, '#f2f6fa'], [0.42, '#aab5c1'], [0.68, '#69747f'], [0.9, '#3a424c'], [1, '#262c34']);
  c.fill();
  // The rim and the clamp that holds the hose.
  c.fillStyle = '#ffffff40';
  c.fillRect(-50 + lip - 1.5, -mouth, 1.5, mouth * 2);
  c.fillStyle = '#00000050';
  c.fillRect(-50 + lip, -mouth + 1, 1.5, mouth * 2 - 2);
  if (length > 20) {
    box(c, end - 8, -neck - 2.5, 8, neck * 2 + 5, 2.5, cylinder(c, neck + 2, [0, '#6c7682'], [0.27, '#ffffff'], [0.45, '#9ba7b4'], [1, '#2b323b']));
    c.fillStyle = '#00000060';
    c.fillRect(end - 9.5, -neck, 1.5, neck * 2);
  }
}

const mirrored = (c: Ctx, paint: () => void): void => { c.save(); c.scale(-1, 1); paint(); c.restore(); };
/** Swaps x and y, so that the light of an upright pipe falls from the left. */
const upright = (c: Ctx, paint: () => void): void => { c.save(); c.transform(0, 1, 1, 0, 0, 0); paint(); c.restore(); };

/** entrance: the side with the funnel, -1 at the smaller coordinate, 1 at the larger one, 0 for a two-way port. */
const port = (isUpright: boolean, entrance: -1 | 0 | 1): Paint => c => {
  c.fillStyle = FLOOR;
  c.fillRect(-50, -50, 100, 100);
  const pipe = () => {
    hose(c, entrance === 0 ? -39 : -15, 39, 37);
    flange(c, entrance === 0 ? 13 : 37, 38, 49);
    mirrored(c, () => flange(c, 13, 38, 49));
  };
  const turned = () => (entrance === 1 ? mirrored(c, pipe) : pipe());
  if (isUpright) upright(c, turned);
  else turned();
};

const crossPort: Paint = c => {
  c.fillStyle = FLOOR;
  c.fillRect(-50, -50, 100, 100);
  // Two hoses meet along the diagonals.
  const arms = () => {
    c.save();
    c.beginPath();
    for (const side of [-1, 1]) {
      c.moveTo(0, 0);
      c.lineTo(50 * side, -50);
      c.lineTo(50 * side, 50);
      c.closePath();
    }
    c.clip();
    hose(c, -39, 39, 30);
    c.restore();
    flange(c, 13, 31, 40);
    mirrored(c, () => flange(c, 13, 31, 40));
  };
  upright(c, arms);
  arms();
};

const exit = (isOpen: boolean): Paint => c => {
  panel(c);
  const color = isOpen ? '#3dff9a' : '#ff9d2e';
  box(c, -34, -36, 68, 72, 8, '#0a0d13');
  glow(c, color, isOpen ? 20 : 8, () => {
    c.strokeStyle = color;
    c.lineWidth = 5;
    c.beginPath();
    c.roundRect(-32, -34, 64, 68, 8);
    c.stroke();
    line(c, color, 9, [14, -18], [-12, -18], [-12, 18], [14, 18]);
    line(c, color, 9, [-12, 0], [8, 0]);
  });
};

// --------------------------------------------------------------- objects

function shadow(c: Ctx): void {
  c.save();
  c.translate(0, 41);
  c.scale(1, 0.24);
  disc(c, 0, 0, 40, radial(c, 0, 0, 40, [0, '#000000b0'], [1, '#00000000']));
  c.restore();
}

export const zonkBody: Paint = c => {
  shadow(c);
  disc(c, 0, 0, 47, radial(c, -16, -18, 74, [0, '#dfe5ec'], [0.35, '#97a2af'], [0.8, '#4b5560'], [1, '#2a3038']));
};
/** Rotates with the stone, so it is separate from the lighting. */
export const zonkMarks: Paint = c => {
  c.save();
  c.beginPath();
  c.arc(0, 0, 46, 0, TAU);
  c.clip();
  c.fillStyle = '#2b323a';
  c.fillRect(-50, -9, 100, 18);
  c.fillStyle = '#e8842a';
  c.fillRect(-50, -4, 100, 8);
  for (const [x, y, r] of [[-20, -27, 5], [13, -29, 3.5], [24, 23, 5], [-12, 27, 4], [-30, 20, 2.5]] as const) disc(c, x, y, r, '#00000038');
  c.restore();
};
export const zonkLight: Paint = c => {
  disc(c, 0, 0, 47, radial(c, 14, 20, 66, [0, '#00000060'], [0.5, '#00000028'], [1, '#00000000']));
  c.save();
  c.translate(-17, -21);
  c.rotate(-0.7);
  c.scale(1, 0.55);
  disc(c, 0, 0, 16, radial(c, 0, 0, 16, [0, '#ffffffc0'], [1, '#ffffff00']));
  c.restore();
};

export const INFOTRON_FRAMES = 30;
export const infotron = (frame: number): Paint => c => {
  shadow(c);
  const t = frame / INFOTRON_FRAMES;
  disc(c, 0, 0, 50, radial(c, 0, 0, 50, [0, '#4fb0ff70'], [1, '#4fb0ff00']));
  ['#5fd0ff', '#ff6fae', '#8dff9e'].forEach((color, i) => {
    c.save();
    c.rotate((i * Math.PI) / 3);
    c.beginPath();
    c.ellipse(0, 0, 42, 15, 0, 0, TAU);
    c.strokeStyle = color + 'c0';
    c.lineWidth = 4;
    c.stroke();
    const a = (t + i / 3) * TAU;
    glow(c, color, 10, () => disc(c, Math.cos(a) * 42, Math.sin(a) * 15, 6, '#ffffff'));
    c.restore();
  });
  disc(c, 0, 0, 14, radial(c, -4, -5, 18, [0, '#ffffff'], [0.4, '#a8dcff'], [1, '#2867d8']));
};

export const ELECTRON_FRAMES = 16;
export const electron = (frame: number): Paint => c => {
  const t = (frame / ELECTRON_FRAMES) * TAU;
  disc(c, 0, 0, 54, radial(c, 0, 0, 54, [0, '#7fb2ff90'], [0.5, '#4460ff38'], [1, '#4460ff00']));
  for (let i = 0; i < 5; i++) {
    const a = t / 5 + (i * TAU) / 5, r = 27 + 7 * Math.sin(t + i * 2);
    glow(c, '#8fc0ff', 12, () => star(c, Math.cos(a) * r, Math.sin(a) * r, 11 + 4 * Math.sin(t * 2 + i), '#cfe4ff'));
  }
  glow(c, '#ffe07a', 20, () => star(c, 0, 0, 23 + 4 * Math.sin(t), '#fff6cf'));
};
function star(c: Ctx, x: number, y: number, r: number, color: string): void {
  c.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * TAU) / 8, k = i % 2 ? r * 0.28 : r;
    c.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k);
  }
  c.closePath();
  c.fillStyle = color;
  c.fill();
}

/** Snik snaks face up; open goes from 0 to 1. */
export const SNIK_FRAMES = 8;
export const snikSnak = (frame: number): Paint => c => {
  const angle = 0.1 + 0.42 * (frame / (SNIK_FRAMES - 1));
  for (const side of [-1, 1]) {
    c.save();
    c.translate(0, 8);
    c.rotate(side * angle);
    c.beginPath();
    c.moveTo(-6, 6);
    c.lineTo(-5, -38);
    c.quadraticCurveTo(0, -56, 5 * side, -40);
    c.lineTo(6, 6);
    c.closePath();
    const g = c.createLinearGradient(-6, 0, 6, 0);
    g.addColorStop(0, side < 0 ? '#f4f8fc' : '#8995a3');
    g.addColorStop(1, side < 0 ? '#8995a3' : '#f4f8fc');
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = '#ff4a38';
    c.lineWidth = 8;
    c.beginPath();
    c.ellipse(-side * 2, 23, 10, 14, 0, 0, TAU);
    c.stroke();
    c.restore();
  }
  disc(c, 0, 8, 6, '#ffd66a');
};

const floppy = (color: string, dark: string): Paint => c => {
  shadow(c);
  box(c, -40, -40, 80, 80, 8, vertical(c, color, dark));
  line(c, '#ffffff50', 3, [-36, 30], [-36, -36], [30, -36]);
  box(c, -24, -40, 48, 30, 3, '#cfd8e2');
  box(c, 4, -36, 12, 22, 2, dark);
  box(c, -29, 2, 58, 38, 4, '#f5f2e8');
  for (const y of [12, 21, 30]) line(c, '#9a968a', 3, [-20, y], [20, y]);
};
export const redDisk = floppy('#ff5a48', '#a51d12');

export const TERMINAL_FRAMES = 12;
export const terminal = (frame: number, used: boolean): Paint => c => {
  panel(c);
  box(c, -39, -37, 78, 58, 7, '#05080c');
  const color = used ? '#ff6a55' : '#4dffa0';
  c.save();
  c.beginPath();
  c.roundRect(-35, -33, 70, 50, 5);
  c.clip();
  c.fillStyle = used ? '#2a0b08' : '#06251a';
  c.fillRect(-40, -40, 80, 70);
  const lengths = [44, 26, 52, 18, 38, 30];
  glow(c, color, 6, () => {
    for (let i = 0; i < 8; i++) {
      const y = -36 + i * 9 - (frame / TERMINAL_FRAMES) * 54 % 54;
      for (const shift of [0, 54]) line(c, color, 3.5, [-29, y + shift], [-29 + lengths[i % 6]!, y + shift]);
    }
  });
  c.restore();
  for (let i = 0; i < 5; i++) box(c, -33 + i * 14, 28, 10, 8, 2, i === 4 ? color : '#8491a0');
};

export const BUG_FRAMES = 14;
/** Sparks over the base. */
export const sparks = (phase: number): Paint => c => {
  const rnd = random(phase * 97 + 5);
  const strength = Math.sin(((phase + 0.5) / BUG_FRAMES) * Math.PI);
  disc(c, 0, 0, 50, radial(c, 0, 0, 50, [0, `rgba(255,240,140,${0.55 * strength})`], [1, 'rgba(255,240,140,0)']));
  glow(c, '#ffe95c', 14, () => {
    for (let i = 0; i < 4; i++) {
      const a = rnd() * TAU;
      const points: [number, number][] = [[0, 0]];
      for (let k = 1; k <= 4; k++) points.push([Math.cos(a) * k * 11 * strength + (rnd() - 0.5) * 16, Math.sin(a) * k * 11 * strength + (rnd() - 0.5) * 16]);
      line(c, '#fffbd6', 3.5, ...points);
    }
  });
};

export const BLAST_FRAMES = 32;
/** The explosion is larger than a cell; neighbouring ones merge into one cloud. */
export const blast = (frame: number, blue: boolean): Paint => c => {
  const t = (frame + 0.5) / BLAST_FRAMES, fade = 1 - t;
  const [core, mid, edge] = blue ? ['225,250,255', '90,170,255', '80,60,220'] : ['255,250,215', '255,165,45', '215,45,15'];
  const r = 62 + 50 * Math.sqrt(t);
  disc(c, 0, 0, r, radial(c, 0, 0, r, [0, `rgba(${core},${fade})`], [0.35, `rgba(${mid},${0.85 * fade})`], [0.75, `rgba(${edge},${0.4 * fade})`], [1, `rgba(${edge},0)`]));
  const rnd = random(blue ? 11 : 7);
  for (let i = 0; i < 14; i++) {
    const a = rnd() * TAU, d = (14 + rnd() * 64) * Math.sqrt(t), size = (3 + rnd() * 6) * fade;
    disc(c, Math.cos(a) * d, Math.sin(a) * d, size, `rgba(${core},${fade})`);
  }
};

function random(seed: number): () => number {
  let s = seed;
  return () => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return (s >>> 16) / 65536; };
}

// ------------------------------------------------------------------- Murphy

export interface Face {
  /** Where he looks, from -1 to 1. */
  lookX: number;
  lookY: number;
  /** How open the mouth is, from 0 to 1. */
  mouth: number;
  /** How open the eyes are, from 0 to 1. */
  eyes: number;
}

export const murphy = ({ lookX, lookY, mouth, eyes }: Face): Paint => c => {
  shadow(c);
  disc(c, 0, 0, 46, radial(c, -14, -18, 72, [0, '#ff9a84'], [0.3, '#f5402d'], [0.8, '#b3150c'], [1, '#6d0a06']));
  const x = lookX * 14, y = lookY * 12;
  for (const side of [-1, 1]) {
    const ex = x + side * 15, ey = y - 13;
    c.save();
    c.beginPath();
    c.ellipse(ex, ey, 11, Math.max(1.6, 14 * eyes), 0, 0, TAU);
    c.fillStyle = eyes > 0.12 ? '#ffffff' : '#5a0a05';
    c.fill();
    c.clip();
    if (eyes > 0.12) {
      disc(c, ex + lookX * 5, ey + lookY * 6, 6, '#180503');
      disc(c, ex + lookX * 5 - 2, ey + lookY * 6 - 3, 2, '#ffffff');
    }
    c.restore();
  }
  c.beginPath();
  if (mouth > 0.08) {
    c.ellipse(x, y + 17, 15, 3 + 13 * mouth, 0, 0, TAU);
    c.fillStyle = '#4a0703';
    c.fill();
    c.clip();
    disc(c, x, y + 23 + 12 * mouth, 10, '#ff8a7a');
  } else {
    c.arc(x, y + 7, 19, 0.35, Math.PI - 0.35);
    c.strokeStyle = '#4a0703';
    c.lineWidth = 5;
    c.lineCap = 'round';
    c.stroke();
  }
};

// ---------------------------------------------------------- static tiles

const STILL = new Map<number, Paint>([
  [T.Wall, wall], [T.Exit, exit(false)], [T.Chip, chip()],
  // The left half continues to the right, and so on.
  [T.ChipLeft, chip('right')], [T.ChipRight, chip('left')], [T.ChipTop, chip('bottom')], [T.ChipBottom, chip('top')],
  [T.PortRight, port(false, -1)], [T.PortLeft, port(false, 1)], [T.PortHorizontal, port(false, 0)],
  [T.PortDown, port(true, -1)], [T.PortUp, port(true, 1)], [T.PortVertical, port(true, 0)], [T.PortCross, crossPort],
  [T.OrangeDisk, floppy('#ffa03a', '#b45a08')], [T.YellowDisk, floppy('#ffe04a', '#b08a08')], [T.RedDisk, redDisk],
  ...HARDWARE.map((paint, i): [number, Paint] => [T.Hardware1 + i, paint]),
]);
export const still = (tile: number): Paint | undefined => STILL.get(tile);
export const openExit = exit(true);
