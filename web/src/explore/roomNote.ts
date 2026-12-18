import { applyArt, propPath } from '../art/artCatalog';
import { button, el } from '../screens/dom';
import type { SceneHotspot } from './sceneHotspots';
import '../styles/roomNote.css';

export interface RoomNote {
  host: HTMLElement;
  dismiss(): void;
  leave(): void;
  showAll(sheet: HTMLElement): void;
  update(remaining: number | null, drawing: boolean, message?: string): void;
}
export type InspectObject = (spot: SceneHotspot, note: RoomNote) => void;

// 保留房间里的角色和镜头。桌面只展示在该房间中已经可以查看的物件。
export function openRoomNote(root: HTMLElement, origin: SceneHotspot,
  objects: Map<SceneHotspot, HTMLButtonElement>, deskArt: string, inspect: InspectObject,
  leave: () => void, resume: () => void) {
  const layer = el('div', 'fd-detail');
  const host = el('div', 'fd-note');
  const desk = el('div', 'fd-desk');
  const tools = el('div', 'fd-hud fd-desk-tools');
  const balance = el('span', 'fd-balance');
  const feedback = el('span', 'fd-feedback');
  feedback.setAttribute('role', 'status');
  const books = new Map<SceneHotspot, HTMLButtonElement>();
  let current = origin;
  let full = false;

  function stand() {
    layer.remove();
    resume();
  }

  function back() {
    if (full) {
      show(current);
      host.querySelector<HTMLButtonElement>('.fd-see-all')?.focus();
    } else if (deskArt && !host.hidden) {
      host.hidden = true;
      books.get(current)!.classList.remove('is-open');
      books.get(current)!.focus();
    } else stand();
  }

  function show(spot: SceneHotspot) {
    current = spot;
    full = false;
    feedback.replaceChildren();
    desk.inert = tools.inert = false;
    host.hidden = false;
    host.replaceChildren();
    host.classList.remove('fd-full');
    host.classList.toggle('fd-left', !deskArt && parseFloat(objects.get(spot)!.style.left) > 50);
    for (const [item, node] of books) node.classList.toggle('is-open', item === spot);
    inspect(spot, { host, dismiss: back, leave, showAll, update });
    const card = host.querySelector<HTMLElement>('.inspect-paper-card')!;
    card.tabIndex = -1;
    card.focus({ preventScroll: true });
  }

  function showAll(sheet: HTMLElement) {
    full = true;
    desk.inert = tools.inert = true;
    host.classList.add('fd-full');
    const card = el('section', 'inspect-paper-card');
    const footer = el('div', 'inspect-footer');
    const close = button('返回物件', 'inspect-close-btn', back);
    footer.append(close);
    card.append(el('h3', 'inspect-title', '今晚的安排'), sheet, footer);
    host.replaceChildren(card);
    close.focus({ preventScroll: true });
  }

  function update(remaining: number | null, drawing: boolean, message?: string) {
    root.classList.toggle('fd-drawing', drawing);
    if (!deskArt) return;
    balance.hidden = remaining === null;
    balance.textContent = '今晚还剩 ' + remaining + ' 格';
    if (message && !full) {
      back();
      feedback.replaceChildren(el('span', '', message));
    }
  }

  if (deskArt) {
    desk.style.backgroundImage = 'url("' + deskArt + '")';
    for (const spot of objects.keys()) {
      const item = button('', 'fd-desk-item', () => show(spot));
      item.dataset.item = spot.id;
      item.setAttribute('aria-label', spot.label);
      if (spot.objectArtId === 'sketchbook') {
        const book = el('span', 'fd-sketch');
        applyArt(book, propPath(spot.objectArtId), { fit: 'contain' });
        item.append(book, el('span', 'fd-pencil'));
      }
      item.append(el('span', 'fd-pip'), el('span', 'fd-tag', spot.label));
      books.set(spot, item);
      desk.append(item);
    }
    tools.append(button('回到卧室', 'fd-place', stand), feedback, balance);
    layer.append(desk, tools);
  }
  layer.append(host);
  root.append(layer);
  layer.addEventListener('click', e => {
    if (e.target === layer || e.target === desk || e.target === host) back();
  });
  show(origin);
  return { back };
}
