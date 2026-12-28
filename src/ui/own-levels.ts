import { createLevel } from '../formats/level-check.ts';
import type { Level } from '../formats/level.ts';
import { msg, onLanguage } from '../i18n/index.ts';
import type { LevelStore } from '../storage/level-store.ts';
import { readLevelFile, shortTitle } from './level-files.ts';

export interface OwnLevelsActions { onPlay(id: string): void; onEdit(id: string): void }

export class OwnLevels {
  private readonly list: HTMLElement;
  private readonly message: HTMLElement;
  private readonly store: LevelStore;
  private readonly actions: OwnLevelsActions;

  constructor(root: HTMLElement, originals: readonly Level[], store: LevelStore, actions: OwnLevelsActions) {
    this.list = root.querySelector('#own-list')!;
    this.message = root.querySelector('#own-message')!;
    this.store = store;
    this.actions = actions;
    const source = root.querySelector<HTMLSelectElement>('#own-source')!;
    source.append(new Option('', ''), ...originals.map((_, i) => new Option('', String(i))));
    onLanguage(() => {
      [...source.options].forEach((o, i) => {
        o.text = i === 0 ? msg.emptyLevel : msg.copyOf(`${String(i).padStart(3, '0')} ${shortTitle(originals[i - 1]!)}`);
      });
      this.refresh();
    });
    root.querySelector<HTMLElement>('#own-create')!.onclick = () => {
      const level = source.value === '' ? createLevel() : originals[Number(source.value)]!;
      actions.onEdit(store.add(level));
    };
    const file = root.querySelector<HTMLInputElement>('#own-file')!;
    root.querySelector<HTMLElement>('#own-open')!.onclick = () => file.click();
    file.onchange = () => void this.openFiles(file);
  }

  refresh(message = ''): void {
    this.message.textContent = message;
    this.list.replaceChildren(...this.store.all.map(({ id, level }) => {
      const row = document.createElement('div');
      const button = (text: string, action: () => void) => {
        const b = document.createElement('button');
        b.textContent = text;
        b.onclick = action;
        return b;
      };
      const remove = button(msg.remove, () => {
        if (!confirm(msg.confirmRemove(shortTitle(level)))) return;
        void this.store.remove(id);
        this.refresh();
      });
      row.append(button(shortTitle(level), () => this.actions.onPlay(id)), button(msg.edit, () => this.actions.onEdit(id)), remove);
      return row;
    }));
  }

  private async openFiles(input: HTMLInputElement): Promise<void> {
    const results: string[] = [];
    for (const f of [...(input.files ?? [])]) {
      try {
        const found = readLevelFile(new Uint8Array(await f.arrayBuffer()));
        found.forEach(l => this.store.add(l));
        results.push(`${f.name}: ${msg.levelsAdded(found.length)}`);
      } catch (e) {
        results.push(`${f.name}: ${(e as Error).message}`);
      }
    }
    input.value = '';
    this.refresh(results.join('; '));
  }
}
