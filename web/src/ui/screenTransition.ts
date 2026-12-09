import { applyArt, artUrl, preloadArt, transitionPath } from '../art/artCatalog';

/**
 * 全局页面转场（1:1 迁移 ScreenTransition.cs）：
 * 用 page_turn 12 帧素材做「合页 → 换场 → 翻回」，覆盖层挂在 body 上，
 * 因此换屏时不会随旧 DOM 一起被替换。低刺激模式退化为宣纸色淡入淡出。
 */

const KIND = 'page_turn';
const FRAME_COUNT = 12;
const COVER_MS = 260;
const REVEAL_MS = 280;
const LOW_STIM_MS = 180;

let overlay: HTMLDivElement | null = null;
let frameImage: HTMLElement | null = null;
let fallback: HTMLDivElement | null = null;
let playing = false;
let warmed = false;

interface TransitionDom {
  overlay: HTMLDivElement;
  image: HTMLElement;
  fallback: HTMLDivElement;
}

function ensureDom(): TransitionDom {
  if (overlay !== null && frameImage !== null && fallback !== null) {
    return { overlay, image: frameImage, fallback };
  }

  const root = document.createElement('div');
  root.className = 'screen-transition';
  root.setAttribute('aria-hidden', 'true');

  const sheet = document.createElement('div');
  sheet.className = 'screen-transition-fallback';
  const image = document.createElement('div');
  image.className = 'screen-transition-frame';
  // 首帧素材缺失时保持透明，由 fallback 兜底。

  root.append(sheet, image);
  document.body.append(root);

  overlay = root;
  frameImage = image;
  fallback = sheet;

  if (!warmed) {
    warmed = true;
    const frames: string[] = [];
    for (let index = 0; index < FRAME_COUNT; index += 1) {
      frames.push(transitionPath(KIND, index));
    }
    preloadArt(frames);
  }

  return { overlay: root, image, fallback: sheet };
}

function setFrame(dom: TransitionDom, frame: number): void {
  const clamped = Math.max(0, Math.min(FRAME_COUNT - 1, Math.round(frame)));
  const path = transitionPath(KIND, clamped);
  if (artUrl(path) === null) {
    dom.image.style.opacity = '0';
    dom.fallback.style.opacity = String(clamped / (FRAME_COUNT - 1));
    return;
  }
  applyArt(dom.image, path, { fit: 'fill' });
  dom.image.style.opacity = '1';
  dom.fallback.style.opacity = '0';
}

function easeSineInOut(value: number): number {
  return 0.5 - Math.cos(Math.PI * value) / 2;
}

/** 播放一次全局转场；已有转场在播时返回 false，调用方应直接渲染。 */
export function playScreenTransition(swap: () => void, options: { lowStimulation: boolean }): boolean {
  if (playing) {
    return false;
  }
  const dom = ensureDom();
  playing = true;
  dom.overlay.classList.add('is-playing');

  if (options.lowStimulation) {
    runFade(dom, swap);
    return true;
  }

  runFrameSequence(dom, swap);
  return true;
}

function finish(dom: TransitionDom): void {
  dom.overlay.classList.remove('is-playing');
  dom.image.style.opacity = '0';
  dom.fallback.style.opacity = '0';
  playing = false;
}

function runFade(dom: TransitionDom, swap: () => void): void {
  dom.image.style.opacity = '0';
  dom.fallback.style.opacity = '1';
  window.setTimeout(() => {
    swap();
    dom.fallback.style.opacity = '0';
    window.setTimeout(() => finish(dom), LOW_STIM_MS);
  }, LOW_STIM_MS);
}

function runFrameSequence(dom: TransitionDom, swap: () => void): void {
  setFrame(dom, 0);
  const coverStart = performance.now();

  const coverStep = (now: number): void => {
    const progress = Math.min(1, (now - coverStart) / COVER_MS);
    setFrame(dom, easeSineInOut(progress) * (FRAME_COUNT - 1));
    if (progress < 1) {
      requestAnimationFrame(coverStep);
      return;
    }

    swap();
    const revealStart = performance.now();
    const revealStep = (time: number): void => {
      const reveal = Math.min(1, (time - revealStart) / REVEAL_MS);
      setFrame(dom, (1 - easeSineInOut(reveal)) * (FRAME_COUNT - 1));
      if (reveal < 1) {
        requestAnimationFrame(revealStep);
        return;
      }
      finish(dom);
    };
    requestAnimationFrame(revealStep);
  };

  requestAnimationFrame(coverStep);
}

/** 测试 / 调试用：当前是否正在播放转场。 */
export function isScreenTransitionPlaying(): boolean {
  return playing;
}
