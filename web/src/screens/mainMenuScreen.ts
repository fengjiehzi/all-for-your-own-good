import { openModal } from '../ui/modal';
import { NodeId, Role } from '../core/contracts';
import { hasAutosave, loadAutosave, unlockedEndingCount } from '../app/saveStorage';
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
  column.append(el('p', 'menu-tagline', '同一段高中三年，三个人的心事。'));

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
            deps.toast('进度无法恢复，原存档已保留。可在设置中导出。');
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
  } else if (hasAutosave()) {
    actions.append(el('p', 'save-meta', '进度无法读取。可以先在设置里导出备份。'));
  }

  actions.append(
    menuButton(
      '单人剧情 · 开始新的三年',
      portraitPath(Role.Child, NodeId.R1),
      'menu-entry is-primary',
      () => {
        const options = el('div', 'choose-life');
        const dialog = openModal({
          title: '这三年，你想站在谁的位置？', body: options, actions: [{ label: '返回' }],
        });
        for (const [role, name, voice, goal] of [
          [Role.Child, '孩子', '他们都说是为我好。可我到底想过什么样的生活？', '学业、心理防线与自己的方向'],
          [Role.Parent, '家长', '我吃过没得选的苦。我想让他以后多条路。', '家里的开销、升学和亲子关系'],
          [Role.Teacher, '班主任', '五十个孩子，只有一个晚自习。我先找谁谈？', '升学指标、精力与教育初心'],
        ] as const) {
          const entry = menuButton(name, portraitPath(role, NodeId.R1), 'life-card', () => {
            const begin = () => {
              dialog.close();
              deps.setController(LocalMatchController.createStory(role));
              deps.router.navigate('story');
            };
            if (!hasAutosave()) begin();
            else openModal({ title: '重新开始这三年？', body: '将覆盖上次自动存档。已收集的结局会保留。',
              actions: [{ label: '取消' }, { label: '开始', kind: 'primary', onClick: begin }] });
          });
          entry.append(el('span','life-voice',voice),el('small','',goal));
          options.append(entry);
        }
        options.append(el('p','life-note','这一局只看到自己的经历。放榜后，才能翻开另外两个人的记录。'));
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
      '其他模式 · 卡牌与同屏热座',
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
      '游戏进度自动保存在本机。可以随时停下来，明天再继续。',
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
