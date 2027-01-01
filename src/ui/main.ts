import { is3dAvailable } from '../3d/view-3d.ts';
import type { Level } from '../formats/level.ts';
import { type Language, language, LANGUAGES, msg, onLanguage, setLanguage } from '../i18n/index.ts';
import { BrowserLevelStorage, BrowserProgressStorage } from '../storage/browser-storage.ts';
import type { LevelStorage } from '../storage/level-storage.ts';
import { LevelStore } from '../storage/level-store.ts';
import { Progress } from '../storage/progress.ts';
import type { ProgressStorage } from '../storage/progress-storage.ts';
import { EditorScreen } from './editor-screen.ts';
import { Game, type Outcome, type Style } from './game.ts';
import { Menu } from './menu.ts';
import { MusicPlayer } from './music.ts';
import { OwnLevels } from './own-levels.ts';
import { demos, graphics, levels, musicDriver, palette, panel, samples } from './resources.ts';

/** To keep saves elsewhere, implement either interface and create the class here. */
const progressStorage: ProgressStorage = new BrowserProgressStorage();
const levelStorage: LevelStorage = new BrowserLevelStorage();
const [progress, store] = await Promise.all([Progress.load(progressStorage), LevelStore.load(levelStorage)]);
const music = new MusicPlayer(musicDriver);
const game = new Game(document.getElementById('game')!, { graphics, panel, palette, samples }, music);
const menu = new Menu(document.getElementById('menu')!, levels, demos, progress, { onLevel: playLevel, onDemo: playDemo });
const editor = new EditorScreen(document.getElementById('editor')!, graphics.fixed, palette);
const own = new OwnLevels(document.getElementById('own')!, levels, store, { onPlay: playOwn, onEdit: editOwn });

function openMenu(selected: number): void {
  own.refresh();
  menu.open(selected);
}

function playOwn(id: string): void {
  menu.close();
  playCustom(store.get(id)!, store.numberOf(id), outcome => { if (outcome === 'lost') playOwn(id); else openMenu(0); });
}

function playCustom(level: Level, levelNumber: number, onEnd: (outcome: Outcome) => void): void {
  game.start({ level, levelNumber, onEnd });
}

function editOwn(id: string): void {
  menu.close();
  editor.open(store.get(id)!, {
    onSave: level => store.update(id, level),
    onPlay: level => {
      editor.hide();
      playCustom(level, store.numberOf(id), () => editor.show());
    },
    onClose: () => openMenu(0),
  });
}

function playLevel(index: number): void {
  menu.close();
  game.start({
    level: levels[index]!,
    levelNumber: index + 1,
    onEnd: outcome => {
      if (outcome === 'left') return openMenu(index);
      if (outcome === 'lost') return playLevel(index);
      progress.add(index);
      if (index + 1 < levels.length) playLevel(index + 1);
      else openMenu(index);
    },
  });
}

function playDemo(index: number): void {
  const demo = demos[index]!;
  menu.close();
  game.start({ level: levels[demo.level - 1]!, levelNumber: demo.level, demo, onEnd: () => openMenu(demo.level - 1) });
}

/** Graphics and sound effects are switched together. */
const STYLE_KEY = 'supaplex.graphics';
let style: Style = 'classic';
/** In the order of switching. */
const STYLES: Style[] = is3dAvailable() ? ['classic', 'modern', '3d'] : ['classic', 'modern'];
try { style = STYLES.find(s => s === localStorage.getItem(STYLE_KEY)) ?? style; } catch { /* storage unavailable */ }

function toggleStyle(): void {
  style = STYLES[(STYLES.indexOf(style) + 1) % STYLES.length]!;
  try { localStorage.setItem(STYLE_KEY, style); } catch { /* not saved */ }
  showStyle();
}

function showStyle(): void {
  game.setStyle(style);
  document.querySelector('#graphics')!.textContent = msg.style[style];
}

function toggleMusic(): void {
  music.toggle();
  showMusic();
}

function showMusic(): void {
  document.querySelectorAll('.music').forEach(e => { e.textContent = msg.music[music.enabled ? 'on' : 'off']; });
}

addEventListener('pointerdown', () => music.unlock());
addEventListener('keydown', e => {
  music.unlock();
  if (e.target instanceof HTMLInputElement && e.target.type !== 'checkbox') return;
  if (e.target instanceof HTMLSelectElement) return;
  if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
  if (e.code === 'KeyN') toggleMusic();
  if (e.code === 'KeyG') toggleStyle();
});
const settings: [string, () => void][] = [['button.music', toggleMusic], ['#graphics', toggleStyle]];
for (const [selector, toggle] of settings) {
  const button = document.querySelector<HTMLElement>(selector)!;
  button.onclick = toggle;
  // Focus stays on the level list, so the arrow keys keep working.
  button.onmousedown = e => e.preventDefault();
}

const languages = document.querySelector<HTMLSelectElement>('#language')!;
languages.append(...Object.entries(LANGUAGES).map(([id, { name }]) => new Option(name, id)));
languages.value = language;
languages.onchange = () => setLanguage(languages.value as Language);

/** Labels from index.html: data-text and data-title name a string in Messages. */
function showStaticText(): void {
  document.documentElement.lang = language;
  const text = (key: string | undefined) => msg[key as keyof typeof msg] as string;
  document.querySelectorAll<HTMLElement>('[data-text]').forEach(e => { e.textContent = text(e.dataset.text); });
  document.querySelectorAll<HTMLElement>('[data-title]').forEach(e => { e.title = text(e.dataset.title); });
}
onLanguage(() => { showStaticText(); showStyle(); showMusic(); });

/** The address #level=12 or #demo=3 opens that level or demo at once. */
function openInitial(): void {
  const [, kind, digits] = location.hash.match(/^#(level|demo)=(\d+)$/) ?? [];
  const n = Number(digits);
  if (kind === 'level' && levels[n - 1]) playLevel(n - 1);
  else if (kind === 'demo' && demos[n]) playDemo(n);
  else openMenu(Math.max(0, levels.findIndex((_, i) => !progress.has(i))));
}
openInitial();
