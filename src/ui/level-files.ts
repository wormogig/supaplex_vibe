import { LEVEL_BYTES, type Level, parseLevel, serializeLevel } from '../formats/level.ts';
import { msg } from '../i18n/index.ts';

/** An .SP file holds one level, LEVELS.DAT holds several in a row. */
export function readLevelFile(bytes: Uint8Array): Level[] {
  if (bytes.length === 0 || bytes.length % LEVEL_BYTES !== 0) throw new Error(msg.notLevelFile);
  return Array.from({ length: bytes.length / LEVEL_BYTES }, (_, i) => parseLevel(bytes.slice(i * LEVEL_BYTES, (i + 1) * LEVEL_BYTES)));
}

export function downloadLevel(level: Level): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([serializeLevel(level) as BlobPart]));
  link.download = `${shortTitle(level).replace(/[^A-Z0-9]+/gi, '_').replace(/^_|_$/g, '') || 'LEVEL'}.SP`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/** Strips the decorative dashes. */
export const shortTitle = (level: Level): string => level.title.replace(/^[-\s]+|[-\s]+$/g, '') || level.title.trim() || msg.untitled;
