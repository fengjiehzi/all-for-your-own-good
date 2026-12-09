import { NodeId, Role } from '../core/contracts';
import { loadAutosave, unlockedEndingCount } from '../app/saveStorage';
import { LocalMatchController } from '../app/localMatchController';
import type { ScreenName } from '../app/router';
import { artUrl, createArtNode, iconPath, portraitPath, uiImagePath } from '../art/artCatalog';
import { el } from './dom';
import type { ScreenDeps, ScreenRender } from './types';

/** 2. 主菜单：通透主视觉，主推单人剧情模式，原工作台折进次级入口。 */
export const renderMainMenuScreen: ScreenRender = (deps: ScreenDeps) => {
  const screen = el('div', 'screen menu-screen');

  const background = el('div', 'menu-background');
  const backgroundUrl = artUrl(uiImagePath('ui_main_menu_background'));
  if (backgroundUrl !== null) {
    background.style.backgroundImage = `url("${backgroundUrl}")`;
  }
  screen.append(background);
  screen.append(el('div', 'menu-veil'));

  const column = el('div', 'menu-column');
  const titleArt = el('div', 'menu-title-art');
  const titleUrl = artUrl(uiImagePath('ui_title_bilingual'));
  if (titleUrl !== null) {
    const img = document.createElement('img');
    img.src = titleUrl;
    img.alt = '都是为了你好';
    titleArt.append(img);
  } else {
    titleArt.append(el('h1', 'menu-title-text', '都是为了你好'));
  }
  column.append(titleArt);
  column.append(el('p', 'menu-tagline', '回合制非对称互动情景剧 · 家长 / 孩子 / 班主任'));

  const actions = el('div', 'menu-actions');

  const save = loadAutosave();
  if (save !== null) {
    actions.append(
      menuButton(
        '继续上次剧情',
        iconPath('status_ready'),
        'menu-entry',
        () => {
          const restored = LocalMatchController.tryResumeFromStorage(deps.getSettings().timerMode);
          if (restored === null) {
            deps.toast('存档无法恢复，请开始新的剧情。');
            return;
          }
          deps.setController(restored);
          deps.router.navigate(continueTarget(save.experienceMode, restored.getSnapshot().view.round));
        },
      ),
    );
    actions.append(
      el(
        'p',
        'save-meta',
        `存档：${save.savedAt.replace('T', ' ').slice(0, 19)} · ${save.experienceMode === 'story' ? '单人剧情' : save.playMode === 'solo_ai' ? '原工作台 · 单人' : '同屏热座'}`,
      ),
    );
  }

  actions.append(
    menuButton(
      '单人剧情模式（R1–R13 · 另外两席剧情托管）',
      portraitPath(Role.Child, NodeId.R1),
      'menu-entry is-primary',
      () => {
        const controller = LocalMatchController.createStory(Role.Child);
        deps.setController(controller);
        deps.router.navigate('story');
      },
    ),
  );

  actions.append(
    menuButton(
      `结局图鉴（已收集 ${unlockedEndingCount()}/12）`,
      iconPath('multi_spectate'),
      'menu-entry',
      () => deps.router.navigate('endings'),
    ),
    menuButton(
      '设置与无障碍',
      uiImagePath('ui_accessibility_toggle_on'),
      'menu-entry',
      () => deps.router.navigate('settings'),
    ),
    menuButton(
      '查看系统骨架（原工作台 / 热座）',
      iconPath('track_a'),
      'menu-entry is-secondary',
      () => deps.router.navigate('lobby'),
    ),
  );

  column.append(actions);
  column.append(
    el(
      'p',
      'menu-footnote',
      '单人剧情体验 R1–R13 完整三方故事；如需测试完整卡牌工作台或同屏热座，可进入“查看系统骨架”。',
    ),
  );

  screen.append(column);
  deps.root.replaceChildren(screen);
};

function continueTarget(experienceMode: 'story' | 'workbench' | undefined, round: NodeId): ScreenName {
  if (experienceMode === 'story') {
    return 'story';
  }
  return round === NodeId.R13 ? 'review' : 'game';
}

function menuButton(
  label: string,
  iconPathValue: string | null,
  className: string,
  onClick: () => void,
): HTMLButtonElement {
  const element = el('button', className);
  element.type = 'button';
  const icon = iconPathValue === null
    ? null
    : createArtNode(iconPathValue, { className: 'menu-entry-icon', alt: '', fit: 'contain' });
  if (icon !== null) {
    element.append(icon);
  } else {
    element.append(el('span', 'menu-entry-icon-placeholder'));
  }
  element.append(el('span', 'menu-entry-label', label));
  element.addEventListener('click', onClick);
  return element;
}
