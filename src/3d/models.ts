// Models of the 3D view. A cell is a cube with side 1 around the origin; z points at the viewer.
import {
  AdditiveBlending, BoxGeometry, type BufferGeometry, CanvasTexture, CylinderGeometry, ExtrudeGeometry, IcosahedronGeometry, LatheGeometry,
  type Material, Matrix4, MeshBasicMaterial, MeshStandardMaterial, OctahedronGeometry, PlaneGeometry, Shape, SphereGeometry,
  SRGBColorSpace, TorusGeometry, Vector2,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { T } from '../engine/tiles.ts';
import * as art from '../modern/art.ts';
import type { Model, Part } from './stage.ts';

const TEXTURE_SIZE = 192;
const QUARTER = Math.PI / 2;

const moved = (x: number, y: number, z: number): Matrix4 => new Matrix4().makeTranslation(x, y, z);

/** span is the width of the drawing in cells. */
function texture(paint: art.Paint, span = 1): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = TEXTURE_SIZE;
  const c = canvas.getContext('2d')!;
  c.translate(TEXTURE_SIZE / 2, TEXTURE_SIZE / 2);
  c.scale(TEXTURE_SIZE / 100 / span, TEXTURE_SIZE / 100 / span);
  paint(c);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const metal = (color: string, roughness = 0.35): Material => new MeshStandardMaterial({ color, metalness: 0.85, roughness });
const plastic = (color: string, roughness = 0.45): Material => new MeshStandardMaterial({ color, roughness });
const light = (color: string, strength = 1.5): Material => new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: strength, roughness: 0.4 });
/** The picture also shines a little, so lamps and screens stay bright in the shade. */
const picture = (paint: art.Paint, shine: number, span = 1): Material => {
  const map = texture(paint, span);
  return new MeshStandardMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: shine, roughness: 0.85 });
};
/** A box has six materials in this order: right, left, top, bottom, front, back. */
const withFront = (side: Material, front: Material): Material[] => [side, side, side, side, front, side];

const steel = metal('#c3ccd6', 0.28);

// ------------------------------------------------------------------- field

const BASE_DEPTH = 0.84;
const baseSide = plastic('#0b4a33', 0.7);
export const base = (variant: number): Model => [
  { geometry: new BoxGeometry(1, 1, BASE_DEPTH), material: withFront(baseSide, picture(art.base(variant), 0.12)), at: moved(0, 0, BASE_DEPTH / 2 - 0.5) },
];

const wall: Model = [
  { geometry: new RoundedBoxGeometry(0.98, 0.98, 1, 2, 0.09), material: metal('#7d8997', 0.5) },
  { geometry: new RoundedBoxGeometry(0.66, 0.66, 0.12, 2, 0.05), material: metal('#a3afbd', 0.35), at: moved(0, 0, 0.5) },
];

/** A block with a drawing on the front. */
const block = (paint: art.Paint, shine: number): Model => [
  { geometry: new BoxGeometry(1, 1, 0.96), material: withFront(plastic('#2a313b'), picture(paint, shine)), at: moved(0, 0, -0.02) },
];

/** joined is the side on which the chip continues into the next cell: a step in x or y. */
const chip = (dx = 0, dy = 0): Model => {
  const isUpright = dy !== 0;
  const length = dx || dy ? 0.95 : 0.88;
  const [shiftX, shiftY] = [dx * 0.03, dy * 0.03];
  const pins = Array.from({ length: 5 }, (_, i) => (i - 2) * 0.18).flatMap(at => [-1, 1].map(side => {
    const g = isUpright ? new BoxGeometry(0.16, 0.07, 0.3) : new BoxGeometry(0.07, 0.16, 0.3);
    return isUpright ? g.translate(side * 0.42, at, -0.25) : g.translate(at, side * 0.42, -0.25);
  }));
  const parts: Part[] = [
    { geometry: new RoundedBoxGeometry(isUpright ? 0.72 : length, isUpright ? length : 0.72, 0.62, 2, 0.05), material: plastic('#1d232b', 0.55), at: moved(shiftX, shiftY, -0.05) },
    { geometry: mergeGeometries(pins), material: steel },
  ];
  if (dx >= 0 && dy <= 0) {
    parts.push({ geometry: new CylinderGeometry(0.06, 0.06, 0.02, 20).rotateX(QUARTER), material: plastic('#0a0d11'), at: moved(isUpright ? 0 : -0.3, isUpright ? 0.3 : 0, 0.26) });
  }
  return parts;
};

// ------------------------------------------------------------------- ports

const hoseRed = plastic('#e02a1a', 0.3);
const hoseDark = plastic('#4a0b06', 0.8);

/** Lies along x. */
function hose(from: number, to: number, radius: number): { ribs: BufferGeometry; core: BufferGeometry } {
  const count = Math.round((to - from) / 0.1), step = (to - from) / count;
  const ribs = Array.from({ length: count }, (_, i) =>
    new TorusGeometry(radius - step / 2, step * 0.52, 8, 28).rotateY(QUARTER).translate(from + step * (i + 0.5), 0, 0));
  return { ribs: mergeGeometries(ribs), core: new CylinderGeometry(radius - 0.05, radius - 0.05, to - from, 24).rotateZ(QUARTER).translate((from + to) / 2, 0, 0) };
}

/** A steel ring that opens towards the edge of the cell at x = -0.5. */
function flange(length: number, neck: number, mouth: number): BufferGeometry {
  const lip = Math.min(0.06, length * 0.4);
  const profile = [new Vector2(neck * 0.7, 0), new Vector2(mouth, 0), new Vector2(mouth, lip)];
  for (let i = 1; i <= 8; i++) {
    const t = i / 8, s = t * t * (3 - 2 * t);
    profile.push(new Vector2(mouth + (neck - mouth) * s, lip + (length - lip) * t));
  }
  profile.push(new Vector2(neck * 0.7, length));
  // The profile turns around y; after the turn y goes along x.
  return new LatheGeometry(profile, 32).rotateZ(-QUARTER).translate(-0.5, 0, 0);
}
const mirrored = (g: BufferGeometry): BufferGeometry => g.rotateZ(Math.PI);

/** A long funnel is the entrance, a thin ring the exit. turns are quarter turns counterclockwise from "to the right". */
const port = (turns: number, isTwoWay: boolean): Model => {
  const { ribs, core } = hose(isTwoWay ? -0.38 : -0.14, 0.38, 0.38);
  const rings = mergeGeometries([flange(isTwoWay ? 0.13 : 0.37, 0.39, 0.49), mirrored(flange(0.13, 0.39, 0.49))]);
  const at = new Matrix4().makeRotationZ(turns * QUARTER);
  return [{ geometry: ribs, material: hoseRed, at }, { geometry: core, material: hoseDark, at }, { geometry: rings, material: steel, at }];
};
const crossPort = (): Model => {
  const parts = [0, 1].flatMap((turns): Part[] => {
    const { ribs, core } = hose(-0.38, 0.38, 0.3);
    const rings = mergeGeometries([flange(0.13, 0.31, 0.4), mirrored(flange(0.13, 0.31, 0.4))]);
    const at = new Matrix4().makeRotationZ(turns * QUARTER);
    return [{ geometry: ribs, material: hoseRed, at }, { geometry: core, material: hoseDark, at }, { geometry: rings, material: steel, at }];
  });
  return [...parts, { geometry: new SphereGeometry(0.34, 24, 16), material: hoseRed }];
};

// ----------------------------------------------------------------- objects

const stone: art.Paint = c => {
  c.fillStyle = '#8b939d';
  c.fillRect(-50, -50, 100, 100);
  let seed = 5;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 70; i++) {
    const [x, y, r] = [random() * 100 - 50, random() * 80 - 40, 1 + random() * 4];
    c.fillStyle = random() < 0.6 ? '#6c747f' : '#a4acb6';
    c.beginPath();
    c.ellipse(x, y, r * 0.7, r, 0, 0, Math.PI * 2);
    c.fill();
  }
};
export const ZONK_RADIUS = 0.48;
export const zonk = (): Model => [
  { geometry: new SphereGeometry(ZONK_RADIUS, 32, 20), material: new MeshStandardMaterial({ map: texture(stone), roughness: 0.55, metalness: 0.25 }) },
  // The band runs around the stone and shows how it rolls.
  { geometry: new TorusGeometry(ZONK_RADIUS - 0.012, 0.035, 8, 48).rotateX(QUARTER), material: plastic('#ff8a1f', 0.35) },
];

export const ORBIT = 0.4;
const ORBIT_COLORS = ['#3fc4ff', '#ff4f9c', '#5dff7a'];
export const infotron = (): Model => [
  ...ORBIT_COLORS.map((color, i): Part => ({
    geometry: new TorusGeometry(ORBIT, 0.018, 6, 40), material: light(color, 0.9), at: orbit(i), noShadow: true,
  })),
  { geometry: new SphereGeometry(0.15, 20, 14), material: light('#4d9dff', 0.8) },
];
/** The plane of one of the three orbits. */
export const orbit = (i: number): Matrix4 => new Matrix4().makeRotationZ((i * Math.PI) / 3).multiply(new Matrix4().makeRotationX(1.2));
export const dot = (): Model => [{ geometry: new SphereGeometry(0.05, 10, 8), material: light('#ffffff', 1.2), noShadow: true }];

export const electronCore = (): Model => [
  { geometry: new IcosahedronGeometry(0.17, 0), material: light('#ffe48a', 1.6), noShadow: true },
  { geometry: new OctahedronGeometry(0.3).scale(1, 0.22, 0.22), material: light('#ffd45a', 1.4), noShadow: true },
  { geometry: new OctahedronGeometry(0.3).scale(0.22, 1, 0.22), material: light('#ffd45a', 1.4), noShadow: true },
  { geometry: new OctahedronGeometry(0.3).scale(0.22, 0.22, 1), material: light('#ffd45a', 1.4), noShadow: true },
];
export const electronSpark = (): Model => [{ geometry: new OctahedronGeometry(0.085), material: light('#8fb8ff', 1.8), noShadow: true }];

/** One half of the scissors; at rest it points up. side is -1 or 1. */
export const blade = (side: number): Model => {
  const shape = new Shape();
  shape.moveTo(-0.055, -0.1);
  shape.lineTo(-0.055, 0.34);
  shape.quadraticCurveTo(-0.01 * side, 0.52, 0.055, 0.34);
  shape.lineTo(0.055, -0.1);
  const steelBlade = new ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 });
  return [
    { geometry: steelBlade, material: steel, at: moved(0, 0, side * 0.045 - 0.025) },
    { geometry: new TorusGeometry(0.12, 0.045, 8, 24).scale(0.85, 1.2, 1), material: plastic('#ff3a28', 0.3), at: moved(-side * 0.03, -0.24, side * 0.045) },
    { geometry: new CylinderGeometry(0.05, 0.05, 0.2, 14).rotateX(QUARTER), material: metal('#ffcf50', 0.25) },
  ];
};

const DISK_SPAN = 0.8;
const disk = (tile: number, side: string): Model => [{
  geometry: new BoxGeometry(0.86, 0.86, 0.2), material: withFront(plastic(side), picture(art.still(tile)!, 0.15, DISK_SPAN)),
}];

export const terminal = (frame: number, used: boolean): Model => block(art.terminal(frame, used), 0.55);
export const openExit = (): Model => block(art.openExit, 0.9);

// ----------------------------------------------------------------- effects

/** A flat glowing drawing that brightens what is behind it. */
const glowing = (paint: art.Paint, span: number): Model => [{
  geometry: new PlaneGeometry(span, span),
  material: new MeshBasicMaterial({ map: texture(paint, span), transparent: true, blending: AdditiveBlending, depthWrite: false }),
  noShadow: true,
}];
export const sparks = (phase: number): Model => glowing(art.sparks(phase), 1.3);
export const blast = (frame: number, isBlue: boolean): Model => glowing(art.blast(frame, isBlue), 2.4);
export const debris = (isBlue: boolean): Model => [{ geometry: new IcosahedronGeometry(0.07, 0), material: light(isBlue ? '#6fb4ff' : '#ff8a2a', 1.6), noShadow: true }];

// ------------------------------------------------------------ static tiles

const STILL = new Map<number, () => Model>([
  [T.Wall, () => wall], [T.Exit, () => block(art.still(T.Exit)!, 0.35)],
  [T.Chip, () => chip()], [T.ChipLeft, () => chip(1)], [T.ChipRight, () => chip(-1)], [T.ChipTop, () => chip(0, -1)], [T.ChipBottom, () => chip(0, 1)],
  [T.PortRight, () => port(0, false)], [T.PortUp, () => port(1, false)], [T.PortLeft, () => port(2, false)], [T.PortDown, () => port(3, false)],
  [T.PortHorizontal, () => port(0, true)], [T.PortVertical, () => port(1, true)], [T.PortCross, crossPort],
  [T.OrangeDisk, () => disk(T.OrangeDisk, '#c86a12')], [T.YellowDisk, () => disk(T.YellowDisk, '#c4a012')], [T.RedDisk, () => disk(T.RedDisk, '#b52418')],
]);
export const still = (tile: number): (() => Model) | undefined => {
  if (tile >= T.Hardware1 && tile <= T.Hardware10) return () => block(art.still(tile)!, 0.3);
  return STILL.get(tile);
};

