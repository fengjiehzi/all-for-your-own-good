/** 同屏热座防窥交接幕布。 */

import { roleLabel } from './labels';

export interface PassCurtainOptions {
  /** 点击确认后的回调；幕布会在回调前自行移除。 */
  onConfirm: () => void;
  /** 备注：例如“阶段 2 结束后请把屏幕交给下一位”。 */
  hint?: string;
}

/** 打开全屏牛皮纸遮罩，确认身份后才允许渲染下一位玩家的桌面。 */
export function showPassCurtain(role: Parameters<typeof roleLabel>[0], playerId: number, options: PassCurtainOptions): void {
  const label = roleLabel(role);
  const overlay = document.createElement('div');
  overlay.className = 'pass-curtain';

  const sheet = document.createElement('div');
  sheet.className = 'pass-curtain-sheet';

  const title = document.createElement('h2');
  title.className = 'pass-curtain-title';
  title.textContent = '请交接屏幕';
  sheet.append(title);

  const body = document.createElement('p');
  body.className = 'pass-curtain-text';
  body.textContent = `请将设备交给【${label}】（P${playerId}），并请其他玩家移开视线。`;
  sheet.append(body);

  if (options.hint !== undefined) {
    const hint = document.createElement('p');
    hint.className = 'pass-curtain-hint';
    hint.textContent = options.hint;
    sheet.append(hint);
  }

  const button = document.createElement('button');
  button.className = 'btn btn-primary btn-large';
  button.textContent = `我是${label}，查看我的桌面`;
  button.addEventListener('click', () => {
    overlay.remove();
    options.onConfirm();
  });
  sheet.append(button);

  overlay.append(sheet);
  document.body.append(overlay);
  button.focus();
}
