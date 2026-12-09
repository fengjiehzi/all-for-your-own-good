import { GameConfig } from '../core/config/gameConfig';
import { Role } from '../core/contracts';
import { LocalMatchController } from '../app/localMatchController';
import type { PlayMode } from '../app/saveStorage';
import { renderArt, uiImagePath } from '../art/artCatalog';
import { button, el } from './dom';
import type { ScreenDeps, ScreenRender } from './types';

const SOLO_ROLE_OPTIONS: readonly { value: string; label: string; role: Role }[] = [
  { value: 'parent', label: '家长', role: Role.Parent },
  { value: 'child', label: '孩子', role: Role.Child },
  { value: 'teacher', label: '班主任', role: Role.Teacher },
];

const HOTSEAT_OPTIONS: readonly { value: string; label: string; roles: Role[] }[] = [
  { value: 'pct', label: '三方全真人', roles: [Role.Parent, Role.Child, Role.Teacher] },
  { value: 'pc', label: '家长 + 孩子真人（班主任由 AI 托管）', roles: [Role.Parent, Role.Child] },
  { value: 'pt', label: '家长 + 班主任真人（孩子由 AI 托管）', roles: [Role.Parent, Role.Teacher] },
  { value: 'ct', label: '孩子 + 班主任真人（家长由 AI 托管）', roles: [Role.Child, Role.Teacher] },
];

/** 3. 建卡大厅（R0）。 */
export const renderLobbyScreen: ScreenRender = (deps: ScreenDeps) => {
  const config = GameConfig.loadDefault();
  const settings = deps.getSettings();
  const screen = el('div', 'screen lobby-screen');
  const bg = el('div', 'screen-background');
  renderArt(bg, uiImagePath('ui_multi_lobby_background'), '', '', { fit: 'cover' });
  screen.append(bg);

  const panel = el('div', 'lobby-panel paper');
  panel.append(el('h1', 'screen-title', '建卡大厅 · R0'));
  panel.append(el('p', 'screen-subtitle', '选择游玩模式与三方原型。所有席位都会带着原生烙印进入高一。'));

  const form = el('div', 'lobby-form');

  // 模式
  const modeGroup = el('div', 'field-group');
  modeGroup.append(el('span', 'field-label', '游玩模式'));
  const modeRow = el('div', 'radio-row');
  const modeName = 'lobby-mode';
  const soloRadio = radio(modeName, 'solo', '单人 + AI 补位', true);
  const hotseatRadio = radio(modeName, 'hotseat', '同屏热座', false);
  modeRow.append(wrapRadio(soloRadio, '单人 + AI 补位'), wrapRadio(hotseatRadio, '同屏热座'));
  modeGroup.append(modeRow);
  form.append(modeGroup);

  // 单人席位
  const soloGroup = el('div', 'field-group');
  soloGroup.append(el('span', 'field-label', '你扮演'));
  const soloSelect = select(
    SOLO_ROLE_OPTIONS.map((option) => ({ value: option.value, label: option.label })),
    'child',
  );
  soloGroup.append(soloSelect);
  form.append(soloGroup);

  // 热座席位
  const hotseatGroup = el('div', 'field-group hidden');
  hotseatGroup.append(el('span', 'field-label', '真人席位'));
  const hotseatSelect = select(HOTSEAT_OPTIONS.map((option) => ({ value: option.value, label: option.label })), 'pct');
  hotseatGroup.append(hotseatSelect);
  form.append(hotseatGroup);

  soloRadio.addEventListener('change', () => {
    if (soloRadio.checked) {
      soloGroup.classList.remove('hidden');
      hotseatGroup.classList.add('hidden');
    }
  });
  hotseatRadio.addEventListener('change', () => {
    if (hotseatRadio.checked) {
      soloGroup.classList.add('hidden');
      hotseatGroup.classList.remove('hidden');
    }
  });

  // 计时模式
  const timerGroup = el('div', 'field-group');
  timerGroup.append(el('span', 'field-label', '计时模式'));
  const timerRow = el('div', 'radio-row');
  const timerRelaxed = radio('lobby-timer', 'relaxed', '阅读 / 无压力（推荐）', settings.timerMode === 'relaxed');
  const timerStandard = radio('lobby-timer', 'standard', '标准紧张（按契约倒计时）', settings.timerMode === 'standard');
  timerRow.append(wrapRadio(timerRelaxed, '阅读 / 无压力（推荐）'), wrapRadio(timerStandard, '标准紧张（按契约倒计时）'));
  timerGroup.append(timerRow);
  form.append(timerGroup);

  // 随机种子
  const seedGroup = el('div', 'field-group');
  seedGroup.append(el('span', 'field-label', '随机种子'));
  const seedRow = el('div', 'inline-row');
  const seedInput = document.createElement('input');
  seedInput.type = 'number';
  seedInput.className = 'text-input';
  seedInput.value = String(Math.floor(Math.random() * 1_000_000));
  seedRow.append(seedInput);
  seedRow.append(
    button('随机', 'btn btn-ghost btn-small', () => {
      seedInput.value = String(Math.floor(Math.random() * 1_000_000));
    }),
  );
  seedGroup.append(seedRow);
  seedGroup.append(el('p', 'field-hint', '相同种子 + 相同操作可完整复现同一局。'));
  form.append(seedGroup);

  // 原型选择
  const archetypeGroup = el('div', 'field-group');
  archetypeGroup.append(el('span', 'field-label', '三方原型'));
  const archetypeRow = el('div', 'archetype-grid');

  const parentSelect = archetypeSelect(config, Role.Parent);
  const childSelect = archetypeSelect(config, Role.Child);
  const teacherSelect = archetypeSelect(config, Role.Teacher);
  archetypeRow.append(archetypeCard('家长', parentSelect), archetypeCard('孩子', childSelect), archetypeCard('班主任', teacherSelect));
  archetypeGroup.append(archetypeRow);
  form.append(archetypeGroup);

  const actions = el('div', 'lobby-actions');
  actions.append(
    button('返回主菜单', 'btn btn-ghost', () => {
      deps.router.navigate('menu');
    }),
  );
  actions.append(
    button('入学报到', 'btn btn-primary btn-large', () => {
      const playMode: PlayMode = hotseatRadio.checked ? 'hotseat' : 'solo_ai';
      const humanRoles = playMode === 'solo_ai'
        ? [soloRoleOf(soloSelect.value)]
        : rolesOfHotseat(hotseatSelect.value);
      const seed = Number.parseInt(seedInput.value, 10);
      if (!Number.isFinite(seed)) {
        deps.toast('种子必须是整数。');
        return;
      }
      const timerMode = timerStandard.checked ? 'standard' : 'relaxed';
      deps.patchSettings({ timerMode });
      try {
        const controller = LocalMatchController.create({
          playMode,
          humanRoles,
          seed,
          parentArchetype: parentSelect.value,
          childArchetype: childSelect.value,
          teacherArchetype: teacherSelect.value,
          timerMode,
        });
        deps.setController(controller);
        controller.beginMatch();
        deps.router.navigate('game');
      } catch (error) {
        deps.toast(error instanceof Error ? error.message : String(error));
      }
    }),
  );
  form.append(actions);

  panel.append(form);
  screen.append(panel);
  deps.root.replaceChildren(screen);
};

function archetypeSelect(config: GameConfig, role: Role): HTMLSelectElement {
  const archetypes = config.archetypesFor(role);
  const element = select(
    archetypes.map((archetype) => ({ value: archetype.id, label: `${archetype.id} ${archetype.name}` })),
    archetypes[0]?.id ?? '',
  );
  return element;
}

function archetypeCard(roleLabelText: string, element: HTMLSelectElement): HTMLElement {
  const card = el('div', 'archetype-card');
  card.append(el('span', 'archetype-role', roleLabelText));
  card.append(element);
  return card;
}

function select(options: readonly { value: string; label: string }[], defaultValue: string): HTMLSelectElement {
  const element = document.createElement('select');
  element.className = 'select-input';
  for (const option of options) {
    const item = document.createElement('option');
    item.value = option.value;
    item.textContent = option.label;
    if (option.value === defaultValue) {
      item.selected = true;
    }
    element.append(item);
  }
  return element;
}

function radio(name: string, value: string, text: string, checked: boolean): HTMLInputElement {
  const input = document.createElement('input');
  input.type = 'radio';
  input.name = name;
  input.value = value;
  input.checked = checked;
  input.title = text;
  return input;
}

function wrapRadio(input: HTMLInputElement, labelText: string): HTMLElement {
  const label = el('label', 'radio-label');
  label.append(input, el('span', '', labelText));
  return label;
}

function soloRoleOf(value: string): Role {
  return SOLO_ROLE_OPTIONS.find((option) => option.value === value)?.role ?? Role.Child;
}

function rolesOfHotseat(value: string): Role[] {
  return HOTSEAT_OPTIONS.find((option) => option.value === value)?.roles ?? [Role.Parent, Role.Child, Role.Teacher];
}
