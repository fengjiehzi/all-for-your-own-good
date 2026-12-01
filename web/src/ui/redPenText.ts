/** 红笔覆写与脱敏预警展示组件。 */

export const RED_PEN_WARNING = '受当前紧张氛围影响，原意可能被过度解读。';

/** 发话端红笔预警：只用脱敏文案，不暴露对方的真实数值。 */
export function redPenWarning(text = RED_PEN_WARNING): HTMLElement {
  const element = document.createElement('p');
  element.className = 'red-pen-warning';
  element.textContent = text;
  return element;
}

/** 红笔覆写文本：高异化等级下仍保持醒目（配合 .preserve-chroma）。 */
export function redPenText(text: string): HTMLElement {
  const element = document.createElement('span');
  element.className = 'red-pen-text preserve-chroma';
  element.textContent = text;
  return element;
}

/** 红笔批注印章：带一次性划纸覆写动效；低刺激模式下动画立即归零。 */
export function redPenStamp(text: string): HTMLElement {
  const element = document.createElement('span');
  element.className = 'red-pen-stamp preserve-chroma';
  element.textContent = text;
  return element;
}
