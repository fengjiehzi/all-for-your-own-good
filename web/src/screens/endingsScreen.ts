import { ENDING_CATALOG, EndingId, EndingSpectrum } from '../core/contracts';
import { loadEndings } from '../app/saveStorage';
import { artImage, endingPath } from '../art/artCatalog';
import { button, el } from './dom';
import type { ScreenDeps, ScreenRender } from './types';

/** 6. 结局收集图鉴。 */
export const renderEndingsScreen: ScreenRender = (deps: ScreenDeps) => {
  const book = loadEndings();
  const screen = el('div', 'screen endings-screen paper');
  const header = el('header', 'endings-header');
  header.append(el('h1', 'screen-title', '结局图鉴'));
  header.append(el('p', 'screen-subtitle', `已收集 ${Object.keys(book).length} / 12`));
  header.append(button('返回主菜单', 'btn btn-ghost', () => deps.router.navigate('menu')));
  screen.append(header);

  const grid = el('div', 'endings-grid');
  for (const ending of ENDING_CATALOG.all) {
    const key = EndingId[ending.id];
    const record = book[key];
    const card = el('article', `ending-card${record === undefined ? ' locked' : ''}`);
    if (!record) {
      card.append(el('h3', 'ending-card-title', '未拆的信 · ' + ending.id),
        el('p', 'ending-card-meta', ending.id % 2 ? '换一个位置，听听那句没说完的话。' : '试试在关键时刻，作出不同的选择。'));
      grid.append(card);
      continue;
    }
    const art = el('div', 'ending-art');
    const image = artImage(endingPath(ending.id), ending.title, 'ending-img', { fit: 'cover' });
    if (image !== null) {
      art.append(image);
    } else {
      art.append(el('div', 'art-fallback', ending.title));
    }
    card.append(art);
    card.append(el('h3', 'ending-card-title', ending.title));
    card.append(el('p', 'ending-card-meta', spectrumName(ending.spectrum)));
    card.append(
      el(
        'p',
        'ending-card-status',
        record === undefined ? '尚未解锁' : `达成 ${record.count} 次 · 最高 ${record.bestScore} 分 · 首次 ${record.firstUnlockedAt.slice(0, 10)}`,
      ),
    );
    grid.append(card);
  }
  screen.append(grid);
  deps.root.replaceChildren(screen);
};

function spectrumName(spectrum: EndingSpectrum): string {
  switch (spectrum) {
    case EndingSpectrum.S:
      return 'S · 破窗和解';
    case EndingSpectrum.A:
      return 'A · 体面成功';
    case EndingSpectrum.B:
      return 'B · 迟来清醒';
    default:
      return 'C · 失语代价';
  }
}
