import type { Demo } from '../formats/demo.ts';
import type { Level } from '../formats/level.ts';
import { msg, onLanguage } from '../i18n/index.ts';
import type { Progress } from '../storage/progress.ts';
import { shortTitle } from './level-files.ts';

export interface MenuActions { onLevel(index: number): void; onDemo(index: number): void }

export class Menu {
  private readonly root: HTMLElement;
  private readonly list: HTMLElement;
  private readonly levels: readonly Level[];
  private readonly progress: Progress;
  private readonly actions: MenuActions;

  constructor(root: HTMLElement, levels: readonly Level[], demos: readonly Demo[], progress: Progress, actions: MenuActions) {
    this.root = root;
    this.list = root.querySelector('#levels')!;
    this.levels = levels;
    this.progress = progress;
    this.actions = actions;
    const demoButtons = demos.map((_, i) => {
      const b = document.createElement('button');
      b.textContent = String(i);
      b.onclick = () => actions.onDemo(i);
      return b;
    });
    root.querySelector('#demos')!.append(...demoButtons);
    onLanguage(() => {
      demoButtons.forEach((b, i) => { b.title = msg.level(demos[i]!.level); });
      this.showProgress();
    });
    addEventListener('keydown', e => { if (!root.hidden) this.onKey(e); });
  }

  open(selected: number): void {
    this.root.hidden = false;
    this.showProgress();
    this.list.replaceChildren(...this.levels.map((l, i) => this.levelButton(l, i)));
    (this.list.children[selected] as HTMLElement | undefined)?.focus();
  }

  close(): void { this.root.hidden = true; }

  private showProgress(): void {
    this.root.querySelector('#progress')!.textContent = msg.completed(this.progress.count, this.levels.length);
  }

  private levelButton(level: Level, index: number): HTMLElement {
    const button = document.createElement('button');
    const number = document.createElement('i');
    const title = document.createElement('span');
    number.textContent = String(index + 1).padStart(3, '0');
    title.textContent = shortTitle(level);
    button.className = this.progress.has(index) ? 'done' : '';
    button.append(number, title);
    button.onclick = () => this.actions.onLevel(index);
    return button;
  }

  private onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const buttons = [...this.list.children] as HTMLElement[];
    const i = buttons.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      e.preventDefault();
      buttons[i]!.click();
      return;
    }
    const columns = buttons.filter(b => b.offsetTop === buttons[0]!.offsetTop).length;
    const move = new Map([['ArrowLeft', -1], ['ArrowRight', 1], ['ArrowUp', -columns], ['ArrowDown', columns]]).get(e.code);
    if (move === undefined) return;
    e.preventDefault();
    buttons[i + move]?.focus();
  }
}
