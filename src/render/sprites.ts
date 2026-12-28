// Where the EXE tables keep sprite addresses. The values are passed to rom().
import type { Direction } from '../engine/cells.ts';
import type { MurphyAction } from '../engine/events.ts';
import { T } from '../engine/tiles.ts';

export const BORDER = {
  topLeft: 0x153a, topRight: 0x153c, bottomLeft: 0x153e, bottomRight: 0x1540,
  left: 0x1542, right: 0x1544, top: 0x1546, bottom: 0x1548,
} as const;

export const SPRITE = {
  blank: 0x1270,
  bug: 0x1272,
  explosion: 0x12d6,
  explosionToInfotron: 0x12e6,
  redDisk: 0x146e,
  terminalUsed: 0x1538,
  murphyLook: 0x1530,
  murphyYawn: 0x14f4,
  murphySleepLeft: 0x150e,
  murphySleepRight: 0x1516,
} as const;

export const POSE = { stand: 0x126e, pushLeft: 0x126a, pushRight: 0x126c, plantRedDisk: 0x1480 } as const;

export const FALL: Record<number, number> = { [T.Zonk]: 0x1292, [T.Infotron]: 0x12b4, [T.OrangeDisk]: 0x12f6 };
export const ROLL_LEFT: Record<number, number> = { [T.Zonk]: 0x1294, [T.Infotron]: 0x12b6 };
export const ROLL_RIGHT: Record<number, number> = { [T.Zonk]: 0x12a4, [T.Infotron]: 0x12c6 };
/** 8 phases of turning counterclockwise, 8 clockwise, then 8 motion phases per direction. */
export const ENEMY: Record<number, number> = { [T.SnikSnak]: 0x1388, [T.Electron]: 0x13e8 };

/** Murphy's animation descriptions: up, left, down, right. 0 means there is no such action. */
const MURPHY: Record<MurphyAction, readonly [number, number, number, number]> = {
  walk: [0x0dfe, 0x0e1e, 0x0e2e, 0x0e4e],
  dig: [0x0e6e, 0x0e8e, 0x0e9e, 0x0ebe],
  collect: [0x0f0e, 0x0f2e, 0x0f3e, 0x0f5e],
  takeRedDisk: [0x100e, 0x102e, 0x103e, 0x105e],
  snapBase: [0x0ece, 0x0ede, 0x0eee, 0x0efe],
  snapInfotron: [0x0f6e, 0x0f7e, 0x0f8e, 0x0f9e],
  snapRedDisk: [0x106e, 0x107e, 0x108e, 0x109e],
  port: [0x0fce, 0x0fde, 0x0fee, 0x0ffe],
  pushZonk: [0, 0x0fae, 0, 0x0fbe],
  pushYellowDisk: [0x10ae, 0x10be, 0x10ce, 0x10de],
  pushOrangeDisk: [0, 0x10ee, 0, 0x10fe],
  plantRedDisk: [0x110e, 0x110e, 0x110e, 0x110e],
  exit: [0x0e5e, 0x0e5e, 0x0e5e, 0x0e5e],
};
const DESCRIPTOR_SIZE = 0x10;
/** Up and down, these actions are drawn differently depending on which way Murphy faces. */
const HAS_MIRRORED_VERTICAL = new Set<MurphyAction>(['walk', 'dig', 'collect', 'takeRedDisk']);

export function murphyAnimation(action: MurphyAction, dir: Direction, facingLeft: boolean): number {
  const vertical = (dir & 1) === 0;
  return MURPHY[action][dir] + (vertical && !facingLeft && HAS_MIRRORED_VERTICAL.has(action) ? DESCRIPTOR_SIZE : 0);
}
