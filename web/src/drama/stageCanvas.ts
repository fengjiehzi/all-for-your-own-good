import { artUrl, scenePathForKey } from '../art/artCatalog';

/** 全屏手绘背景画布：双层交叉淡入，换场 320ms。 */
export interface StageCanvasHandle {
  element: HTMLElement;
  setScene(sceneKey: string | null, immediate: boolean): void;
  destroy(): void;
}

const CROSSFADE_MS = 320;

export function createStageCanvas(): StageCanvasHandle {
  const element = document.createElement('div');
  element.className = 'stage-canvas';

  const layers: HTMLDivElement[] = [];
  for (let index = 0; index < 2; index += 1) {
    const layer = document.createElement('div');
    layer.className = 'stage-canvas-layer';
    if (index === 0) {
      layer.classList.add('is-visible');
    }
    element.append(layer);
    layers.push(layer);
  }

  let active = 0;
  let currentUrl: string | null = null;
  let timer = 0;

  const setScene = (sceneKey: string | null, immediate: boolean): void => {
    const url = sceneKey === null ? null : artUrl(scenePathForKey(sceneKey));
    if (url === currentUrl) {
      return;
    }
    currentUrl = url;

    const nextIndex = 1 - active;
    const next = layers[nextIndex];
    const previous = layers[active];
    if (next === undefined || previous === undefined) {
      return;
    }

    next.style.backgroundImage = url === null ? 'none' : `url("${url}")`;
    next.classList.toggle('is-missing', url === null);

    window.clearTimeout(timer);
    if (immediate) {
      next.classList.add('is-visible');
      previous.classList.remove('is-visible');
      active = nextIndex;
      return;
    }

    next.classList.add('is-visible');
    timer = window.setTimeout(() => {
      previous.classList.remove('is-visible');
      active = nextIndex;
    }, CROSSFADE_MS);
  };

  return {
    element,
    setScene,
    destroy() {
      window.clearTimeout(timer);
    },
  };
}
