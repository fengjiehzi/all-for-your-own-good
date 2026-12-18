import { renderArt, propPath } from '../../art/artCatalog';
import { el } from '../dom';

/**
 * 三方拟物工作台的通用骨架：按权重切分 2–3 块面板，
 * 面板里只允许填 ProjectedView 已有的字段，缺失时用中性提示。
 */

export interface BenchSpec<K extends string> {
  key: K;
  title: string;
  /** props 素材名（不含 props/prop_ 与 .png）。 */
  art: string;
  /** 宽度权重（如家长 30 / 40 / 30）。 */
  ratio: number;
}

export interface BenchPanelHandle {
  panel: HTMLElement;
  body: HTMLElement;
}

export interface BenchShell<K extends string> {
  root: HTMLElement;
  panels: Record<K, BenchPanelHandle>;
}

export function benchShell<K extends string>(
  roleClass: string,
  specs: readonly BenchSpec<K>[],
): BenchShell<K> {
  const root = el('aside', `workbench ${roleClass}`);
  const row = el('div', 'workbench-row');
  row.style.setProperty('--bench-cols', specs.map((spec) => `${spec.ratio}fr`).join(' '));
  root.append(row);

  const panels = {} as Record<K, BenchPanelHandle>;
  for (const spec of specs) {
    const panel = el('section', `bench-panel bench-panel-${spec.key}`);
    const head = el('header', 'bench-head');
    head.append(el('h3', 'bench-title', spec.title));
    head.append(el('span', 'bench-tag', `${spec.ratio}%`));
    panel.append(head);

    const art = el('div', 'bench-art');
    renderArt(art, propPath(spec.art), spec.title, '', { fit: 'contain' });
    panel.append(art);

    const body = el('div', 'bench-body');
    panel.append(body);

    row.append(panel);
    panels[spec.key] = { panel, body };
  }
  return { root, panels };
}

export interface BenchStatOptions {
  code?: string;
  /** 数值条百分比（0–100）。 */
  meter?: number;
  tone?: 'danger' | 'calm' | '';
}

export function benchStat(label: string, value: string, options: BenchStatOptions = {}): HTMLElement {
  const toneClass = options.tone === undefined || options.tone === '' ? '' : ` ${options.tone}`;
  const row = el('div', `bench-stat${toneClass}`);
  const top = el('div', 'bench-stat-top');
  top.append(el('span', 'bench-stat-label', label));
  top.append(el('span', 'bench-stat-value', value));
  row.append(top);
  if (options.meter !== undefined) {
    row.append(benchMeter(options.meter));
  }
  return row;
}

export function benchMeter(percent: number): HTMLElement {
  const track = el('span', 'bench-meter');
  const fill = el('span', 'bench-meter-fill');
  fill.style.width = `${Math.min(100, Math.max(0, percent))}%`;
  track.append(fill);
  return track;
}

export function benchNote(text: string): HTMLElement {
  return el('p', 'bench-note', text);
}

export function benchChip(text: string, tone: 'calm' | 'warn' | '' = ''): HTMLElement {
  return el('span', `bench-chip${tone.length > 0 ? ` ${tone}` : ''}`, text);
}

export function benchChatHeader(title: string, unread: number): HTMLElement {
  const header = el('div', 'bench-chat-head');
  header.append(el('span', 'bench-chat-title', title));
  header.append(el('span', 'bench-chat-unread', unread > 0 ? `${unread} 条未读` : '暂无未读'));
  return header;
}

export function benchChatBubble(side: 'self' | 'other', text: string): HTMLElement {
  return el('p', `bench-chat-bubble ${side}`, text);
}

export function benchRosterRow(name: string, aca: number, rank: number): HTMLElement {
  const row = el('div', 'bench-roster-row');
  row.append(el('span', 'bench-roster-name', name));
  row.append(el('span', 'bench-roster-aca', `ACA ${aca}`));
  row.append(el('span', 'bench-roster-rank', `RANK ${rank}`));
  return row;
}
