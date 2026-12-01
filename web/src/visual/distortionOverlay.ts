import {
  distortionCssVariables,
  effectiveJitterPixels,
  interpolateDistortion,
  type DistortionParams,
} from './distortionLevels';

/**
 * 视觉异化叠加层控制器（对齐 client/scripts/visual/DistortionOverlay.cs）。
 * 只接收本端 ProjectedView.selfState 的 visualStage / distortionWeight，
 * 通过 CSS 变量驱动暗角、去饱和、噪点、文字抖动与荧光频闪；低刺激开关即时归零。
 */

export interface DistortionOverlayOptions {
  stage: number;
  weight: number;
  lowStimulation: boolean;
}

export interface DistortionOverlayHandle {
  element: HTMLElement;
  update(stage: number, weight: number, lowStimulation: boolean): void;
  current(): DistortionParams;
  destroy(): void;
}

export function mountDistortionOverlay(
  screen: HTMLElement,
  options: DistortionOverlayOptions,
): DistortionOverlayHandle {
  const overlay = document.createElement('div');
  overlay.className = 'distortion-overlay';
  overlay.setAttribute('aria-hidden', 'true');

  const vignette = document.createElement('div');
  vignette.className = 'distortion-vignette';
  const noise = document.createElement('div');
  noise.className = 'distortion-noise';
  const flicker = document.createElement('div');
  flicker.className = 'distortion-flicker';
  overlay.append(vignette, noise, flicker);
  screen.append(overlay);

  let params = interpolateDistortion(options.stage, options.weight);

  const apply = (stage: number, weight: number, lowStimulation: boolean): void => {
    const clampedStage = Math.min(3, Math.max(0, Math.round(stage)));
    params = interpolateDistortion(clampedStage, weight);
    const variables = distortionCssVariables(params, lowStimulation);
    for (const [key, value] of Object.entries(variables)) {
      screen.style.setProperty(key, value);
    }
    screen.dataset.distortion = `lv${clampedStage}`;
    screen.classList.toggle('distortion-jitter-active', effectiveJitterPixels(params, lowStimulation) > 0.05);
    overlay.dataset.lowStim = lowStimulation ? 'true' : 'false';
    overlay.dataset.stage = String(clampedStage);
  };

  apply(options.stage, options.weight, options.lowStimulation);

  return {
    element: overlay,
    update(stage, weight, lowStimulation) {
      apply(stage, weight, lowStimulation);
    },
    current() {
      return params;
    },
    destroy() {
      overlay.remove();
      screen.classList.remove('distortion-jitter-active');
    },
  };
}
