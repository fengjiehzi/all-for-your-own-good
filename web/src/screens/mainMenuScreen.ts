import { NodeId } from '../core/contracts';
import { loadAutosave, unlockedEndingCount } from '../app/saveStorage';
import { LocalMatchController } from '../app/localMatchController';
import { renderArt, uiImagePath } from '../art/artCatalog';
import { button, el } from './dom';
import type { ScreenDeps, ScreenRender } from './types';

/** 2. 主菜单。 */
export const renderMainMenuScreen: ScreenRender = (deps: ScreenDeps) => {
  const screen = el('div', 'screen menu-screen');
  const bg = el('div', 'screen-background');
  renderArt(bg, uiImagePath('ui_main_menu_background'), '');
  screen.append(bg);

  const panel = el('div', 'menu-panel paper');
  const titleWrap = el('div', 'menu-title-art');
  renderArt(titleWrap, uiImagePath('ui_title_bilingual'), '都是为了你好');
  panel.append(titleWrap);
  panel.append(el('p', 'menu-tagline', '一部关于高三、家庭与选择的三方博弈叙事'));

  const actions = el('div', 'menu-actions');

  const save = loadAutosave();
  if (save !== null) {
    const continueButton = button('继续上次对局', 'btn btn-primary', () => {
      const controller = LocalMatchController.tryResumeFromStorage(deps.getSettings().timerMode);
      if (controller === null) {
        deps.toast('存档无法恢复，请开始新对局。');
        return;
      }
      deps.setController(controller);
      deps.router.navigate(controller.getSnapshot().view.round === NodeId.R13 ? 'review' : 'game');
    });
    actions.append(continueButton);
    const meta = el('p', 'save-meta', `存档：${save.savedAt.replace('T', ' ').slice(0, 19)} · ${save.playMode === 'solo_ai' ? '单人 + AI' : '同屏热座'}`);
    actions.append(meta);
  }

  actions.append(
    button('开始新对局', save === null ? 'btn btn-primary' : 'btn btn-secondary', () => {
      deps.router.navigate('lobby');
    }),
    button(`结局图鉴（已收集 ${unlockedEndingCount()}/12）`, 'btn btn-secondary', () => {
      deps.router.navigate('endings');
    }),
    button('设置', 'btn btn-secondary', () => {
      deps.router.navigate('settings');
    }),
  );

  panel.append(actions);
  screen.append(panel);
  deps.root.replaceChildren(screen);
};
