/** 轻量 DOM 构造助手。 */

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className !== undefined && className.length > 0) {
    element.className = className;
  }
  if (text !== undefined) {
    element.textContent = text;
  }
  return element;
}

export function button(label: string, className: string, onClick: () => void): HTMLButtonElement {
  const element = el('button', className, label);
  element.type = 'button';
  element.addEventListener('click', onClick);
  return element;
}

export function section(title: string, className = ''): HTMLElement {
  const wrapper = el('section', `panel paper ${className}`.trim());
  wrapper.append(el('h3', 'panel-title', title));
  return wrapper;
}

export function statChip(label: string, value: string, tone = ''): HTMLElement {
  const chip = el('div', `stat-chip ${tone}`.trim());
  chip.append(el('span', 'stat-label', label), el('span', 'stat-value', value));
  return chip;
}
