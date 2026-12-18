import { LocalMatchController } from '../app/localMatchController';
import { clearAutosave, hasAutosave, exportSaveText, importSaveText, loadAutosave } from '../app/saveStorage';
import { button, el } from './dom';
import type { ScreenDeps, ScreenRender } from './types';

/** 6. 设置。 */
export const renderSettingsScreen: ScreenRender = (deps: ScreenDeps) => {
  const settings = deps.getSettings();
  const screen = el('div', 'screen settings-screen paper');
  screen.append(el('h1', 'screen-title', '设置'));
  screen.append(el('p', 'screen-subtitle', '所有偏好只保存在本机浏览器。'));

  const body = el('div', 'settings-list');

  body.append(
    toggleRow('低刺激模式（关闭抖动、频闪与耳鸣）', settings.lowStimulation, (checked) => {
      deps.patchSettings({ lowStimulation: checked });
    }),
    toggleRow('低焦虑色彩缓和', settings.lowAnxietyColor, (checked) => {
      deps.patchSettings({ lowAnxietyColor: checked });
    }),
    toggleRow('演示 / 调试直切（跳过热座交接遮罩）', settings.hotseatSkipCurtain, (checked) => {
      deps.patchSettings({ hotseatSkipCurtain: checked });
    }),
  );

  body.append(
    choiceRow('默认计时模式', [
      { value: 'relaxed', label: '阅读 / 无压力' },
      { value: 'standard', label: '标准紧张' },
    ], settings.timerMode, (value) => {
      deps.patchSettings({ timerMode: value === 'standard' ? 'standard' : 'relaxed' });
    }),
  );

  body.append(
    sliderRow('主音量', settings.masterVolume, (value) => deps.patchSettings({ masterVolume: value })),
    sliderRow('环境音', settings.ambienceVolume, (value) => deps.patchSettings({ ambienceVolume: value })),
    sliderRow('音效', settings.sfxVolume, (value) => deps.patchSettings({ sfxVolume: value })),
  );

  body.append(buildSaveSection(deps));

  screen.append(body);
  screen.append(button('返回主菜单', 'btn btn-primary', () => deps.router.navigate('menu')));
  deps.root.replaceChildren(screen);
};

function buildSaveSection(deps: ScreenDeps): HTMLElement {
  const section = el('section', 'settings-save');
  section.append(el('h2', 'settings-section-title', '存档'));
  const save = loadAutosave();
  if (save === null) {
    section.append(el('p', 'field-hint', hasAutosave() ? '进度无法读取，可以先导出原文件备份。' : '当前没有自动存档。'));
  } else {
    section.append(
      el(
        'p',
        'save-meta',
        `最近存档：${save.savedAt.slice(0, 19).replace('T', ' ')} · ${save.playMode === 'hotseat' ? '同屏热座' : '单人 + AI'}`,
      ),
    );
  }

  const actions = el('div', 'save-actions');
  actions.append(
    button('导出存档', 'btn btn-secondary', () => {
      const text = exportSaveText();
      if (text === null) {
        deps.toast('当前没有可导出的存档。');
        return;
      }
      const blob = new Blob([text], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `afyg-save-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
      deps.toast('存档已导出。');
    }),
  );

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'application/json,.json';
  fileInput.hidden = true;
  fileInput.addEventListener('change', () => {
    void importFile(fileInput);
  });
  actions.append(
    fileInput,
    button('导入存档', 'btn btn-secondary', () => {
      fileInput.click();
    }),
    button('清空存档', 'btn btn-danger', () => {
      if (!window.confirm('确认清空本机自动存档？此操作不可撤销。')) {
        return;
      }
      clearAutosave();
      deps.setController(null);
      deps.toast('存档已清空。');
      renderSettingsScreen(deps);
    }),
  );
  section.append(actions);

  async function importFile(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    if (file === undefined) {
      return;
    }
    const imported = importSaveText(await file.text(), save => {
      try {
        LocalMatchController.resume(save, 'relaxed').dispose();
        return true;
      } catch {
        return false;
      }
    });
    input.value = '';
    if (imported === null) {
      deps.toast('导入失败：文件不是有效的存档。');
      return;
    }
    deps.setController(null);
    deps.toast('存档已导入，可在主菜单选择「继续上次剧情」。');
    deps.router.navigate('menu');
  }

  return section;
}

function toggleRow(label: string, checked: boolean, onChange: (checked: boolean) => void): HTMLElement {
  const row = el('label', 'toggle-row');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = checked;
  input.addEventListener('change', () => onChange(input.checked));
  row.append(input, el('span', '', label));
  return row;
}

function choiceRow(
  label: string,
  options: readonly { value: string; label: string }[],
  current: string,
  onChange: (value: string) => void,
): HTMLElement {
  const row = el('div', 'field-group');
  row.append(el('span', 'field-label', label));
  const group = el('div', 'radio-row');
  for (const option of options) {
    const wrapper = el('label', 'radio-label');
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = `settings-${label}`;
    input.value = option.value;
    input.checked = option.value === current;
    input.addEventListener('change', () => {
      if (input.checked) {
        onChange(option.value);
      }
    });
    wrapper.append(input, el('span', '', option.label));
    group.append(wrapper);
  }
  row.append(group);
  return row;
}

function sliderRow(label: string, value: number, onChange: (value: number) => void): HTMLElement {
  const row = el('label', 'slider-row');
  row.append(el('span', 'field-label', label));
  const input = document.createElement('input');
  input.type = 'range';
  input.min = '0';
  input.max = '1';
  input.step = '0.05';
  input.value = String(value);
  input.addEventListener('input', () => onChange(Number.parseFloat(input.value)));
  row.append(input);
  return row;
}
