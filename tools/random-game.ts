// Random levels and key presses, used by the comparison with the EXE and by the checkpoints for docs/.
type Random = (k: number) => number;

export interface RandomGame { raw: Uint8Array; seed: number; nextKey(): number }

/** Directions are held for several frames, sometimes with Space. Without raw, the level is random too. */
export function randomGame(start: number, raw?: Uint8Array): RandomGame {
  let s = start >>> 0, key = 0, hold = 0;
  const rnd: Random = k => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return (s >>> 16) % k; };
  return {
    raw: raw ?? randomLevel(rnd),
    seed: rnd(65536),
    nextKey() {
      if (--hold < 0) {
        key = rnd(10) < 7 ? 1 + rnd(4) : rnd(10);
        hold = key === 9 ? 80 : 4 + rnd(40);
      }
      return key;
    },
  };
}

/** Seed of random level i: the same in the comparison and in the checkpoints. */
export const randomLevelStart = (i: number): number => 7919 * (i + 1);

/** A level of random tiles: reaches combinations that never occur in normal play. */
function randomLevel(rnd: Random): Uint8Array {
  const raw = new Uint8Array(1536);
  const common = [0, 0, 0, 1, 1, 2, 2, 2, 4, 5];
  const rarity = 2 + rnd(6);
  for (let i = 0; i < 1440; i++) {
    const x = i % 60, y = Math.floor(i / 60);
    raw[i] = x === 0 || y === 0 || x === 59 || y === 23 ? 6 : rnd(rarity) ? common[rnd(common.length)]! : rnd(40);
    if (raw[i] === 3) raw[i] = 0;
  }
  raw[(1 + rnd(22)) * 60 + 1 + rnd(58)] = 3;
  raw[1440 + 4] = rnd(2);
  raw[1440 + 29] = rnd(4) ? 0 : 2;
  raw[1440 + 30] = rnd(3);
  const ports = [...raw.subarray(0, 1440).keys()].filter(i => raw[i]! >= 13 && raw[i]! <= 16).slice(0, 10);
  raw[1440 + 31] = ports.length;
  ports.forEach((p, i) => raw.set([(p * 2) >> 8, (p * 2) & 255, rnd(2), rnd(3), rnd(2), 0], 1440 + 32 + i * 6));
  return raw;
}
