/** Tile codes in the low byte (the same as in LEVELS.DAT). */
export const T = {
  Space: 0x00, Zonk: 0x01, Base: 0x02, Murphy: 0x03, Infotron: 0x04, Chip: 0x05, Wall: 0x06, Exit: 0x07,
  OrangeDisk: 0x08, PortRight: 0x09, PortDown: 0x0a, PortLeft: 0x0b, PortUp: 0x0c,
  SpecialPortRight: 0x0d, SpecialPortDown: 0x0e, SpecialPortLeft: 0x0f, SpecialPortUp: 0x10,
  SnikSnak: 0x11, YellowDisk: 0x12, Terminal: 0x13, RedDisk: 0x14,
  PortVertical: 0x15, PortHorizontal: 0x16, PortCross: 0x17,
  Electron: 0x18, Bug: 0x19, ChipLeft: 0x1a, ChipRight: 0x1b,
  Hardware1: 0x1c, Hardware10: 0x25, ChipTop: 0x26, ChipBottom: 0x27,
  /** Only during play, never in a level file. */
  Explosion: 0x1f,
} as const;

/** Number of different tiles allowed in a level file (0..39). */
export const TILE_COUNT = 40;
