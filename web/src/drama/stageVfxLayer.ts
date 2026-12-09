import { applyArt, artUrl, vfxPath } from '../art/artCatalog';

/**
 * 舞台纸面质感层（1:1 迁移 StageVfxLayer.cs）：
 * 颗粒、纸张污渍常驻；视觉异化 Lv.2 叠加红笔、Lv.3 再叠加涂改液。
 * 只做纸面演出，不承载任何数值语义。
 */
export interface StageVfxHandle {
  element: HTMLElement;
  setStage(stage: number): void;
  destroy(): void;
}

export function createStageVfxLayer(): StageVfxHandle {
  const element = document.createElement('div');
  element.className = 'stage-vfx';

  const grain = document.createElement('div');
  grain.className = 'vfx-grain';
  const grainUrl = artUrl(vfxPath('grain_tile'));
  if (grainUrl !== null) {
    grain.style.backgroundImage = `url("${grainUrl}")`;
  }
  element.append(grain);

  const marks: HTMLDivElement[] = [];
  for (let index = 0; index < 4; index += 1) {
    const mark = document.createElement('div');
    mark.className = `vfx-mark vfx-mark-${index + 1}`;
    element.append(mark);
    marks.push(mark);
  }

  const pens: HTMLDivElement[] = [];
  for (let index = 0; index < 3; index += 1) {
    const pen = document.createElement('div');
    pen.className = `vfx-redpen vfx-redpen-${index + 1}`;
    element.append(pen);
    pens.push(pen);
  }

  const corrections: HTMLDivElement[] = [];
  for (let index = 0; index < 2; index += 1) {
    const correction = document.createElement('div');
    correction.className = `vfx-correction vfx-correction-${index + 1}`;
    element.append(correction);
    corrections.push(correction);
  }

  const paint = (node: HTMLDivElement, relativePath: string): boolean => {
    const available = artUrl(relativePath) !== null;
    node.classList.toggle('is-missing', !available);
    if (available) {
      applyArt(node, relativePath, { fit: 'contain' });
    } else {
      node.replaceChildren();
    }
    return available;
  };

  const started = performance.now();
  let lastMark = -1;
  let lastPen = -1;
  let lastCorrection = -1;

  const refresh = (): void => {
    const elapsed = (performance.now() - started) / 1000;

    const markIndex = Math.floor(elapsed / 7) % 8;
    if (markIndex !== lastMark) {
      lastMark = markIndex;
      marks.forEach((node, slot) => {
        paint(node, vfxPath(`paper_mark_${String(((markIndex + slot) % 8) + 1).padStart(2, '0')}`));
      });
    }

    const penIndex = Math.floor(elapsed / 2.4) % 6;
    if (penIndex !== lastPen) {
      lastPen = penIndex;
      pens.forEach((node, slot) => {
        paint(node, vfxPath(`redpen_${String(((penIndex + slot) % 6) + 1).padStart(2, '0')}`));
      });
    }

    const correctionIndex = Math.floor(elapsed / 3.1) % 3;
    if (correctionIndex !== lastCorrection) {
      lastCorrection = correctionIndex;
      corrections.forEach((node, slot) => {
        paint(node, vfxPath(`correction_${String(((correctionIndex + slot) % 3) + 1).padStart(2, '0')}`));
      });
    }
  };

  refresh();
  const timer = window.setInterval(refresh, 900);

  const setStage = (stage: number): void => {
    const clamped = Math.max(0, Math.min(3, Math.round(stage)));
    element.classList.toggle('is-lv2', clamped >= 2);
    element.classList.toggle('is-lv3', clamped >= 3);
  };

  setStage(0);

  return {
    element,
    setStage,
    destroy() {
      window.clearInterval(timer);
    },
  };
}
