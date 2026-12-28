// Interface language. To add one: a file with Messages and a line in LANGUAGES.
import { el } from './el.ts';
import { en } from './en.ts';
import type { Messages } from './messages.ts';
import { ru } from './ru.ts';

export const LANGUAGES = {
  en: { name: 'English', messages: en },
  ru: { name: 'Русский', messages: ru },
  el: { name: 'Ελληνικά', messages: el },
} satisfies Record<string, { name: string; messages: Messages }>;
export type Language = keyof typeof LANGUAGES;

const STORAGE_KEY = 'supaplex.language';
const listeners: (() => void)[] = [];

export let language: Language = 'en';
try {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved && Object.hasOwn(LANGUAGES, saved)) language = saved as Language;
} catch { /* storage unavailable */ }

/** Text in the chosen language. Read it each time it is shown, do not keep a copy. */
export let msg: Messages = LANGUAGES[language].messages;

export function setLanguage(next: Language): void {
  language = next;
  msg = LANGUAGES[next].messages;
  try { localStorage.setItem(STORAGE_KEY, next); } catch { /* not saved */ }
  listeners.forEach(show => show());
}

/** Shows the text now and after every language change. */
export function onLanguage(show: () => void): void {
  listeners.push(show);
  show();
}
