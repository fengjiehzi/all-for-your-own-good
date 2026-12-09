import { renderArt, uiImagePath } from '../art/artCatalog';
import { button, el } from './dom';
import type { ScreenDeps, ScreenRender } from './types';

/** 1. 启动与温柔内容提示。 */
export const renderBootScreen: ScreenRender = (deps: ScreenDeps) => {
  const screen = el('div', 'screen boot-screen');
  const bg = el('div', 'screen-background');
  renderArt(bg, uiImagePath('ui_main_menu_background'), '', '', { fit: 'cover' });
  screen.append(bg);

  const card = el('div', 'boot-card paper');
  const titleWrap = el('div', 'boot-title-art');
  renderArt(titleWrap, uiImagePath('ui_title_bilingual'), '都是为了你好');
  card.append(titleWrap);

  card.append(
    el(
      'p',
      'gentle-notice',
      '这是一部关于家庭、学校与成长压力的互动叙事作品。它不评判任何一方，也不提供标准答案；如果你在游玩中感到不适，请随时暂停、休息，或与信任的人聊聊。',
    ),
  );

  const settings = deps.getSettings();
  const toggleRow = el('label', 'toggle-row');
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.checked = settings.lowStimulation;
  checkbox.addEventListener('change', () => {
    deps.patchSettings({ lowStimulation: checkbox.checked });
  });
  toggleRow.append(checkbox, el('span', '', '开启低刺激模式（关闭抖动、频闪与耳鸣）'));
  card.append(toggleRow);

  const enter = button('进入主菜单', 'btn btn-primary btn-large', () => {
    deps.router.navigate('menu');
  });
  card.append(enter);

  card.append(el('p', 'boot-footnote', '纯静态网页版 · 无需后端 · 存档仅保存在本机浏览器'));
  screen.append(card);
  deps.root.replaceChildren(screen);
};
