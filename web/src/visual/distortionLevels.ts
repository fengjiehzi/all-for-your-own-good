/**
 * 四级视觉异化参数表（对齐 client/scripts/visual/DistortionLevels.cs 与 docs/engineering/03 §7.3）。
 * 等级与微调权重只能来自当前视角的 ProjectedView.selfState，绝不读取他方数值。
 */

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export interface DistortionParams {
  /** 暗角开始收缩处的半径（0–1，越大越靠边缘）。 */
  vignetteRadius: number;
  /** 暗角强度（0–1）。 */
  vignetteStrength: number;
  vignetteColor: Rgb;
  /** 画面饱和度（1 为原色）。 */
  saturation: number;
  /** 噪点透明度（0–1）。 */
  noiseAlpha: number;
  /** 文字抖动/错位幅度（px）。 */
  textJitterPixels: number;
  /** 文字抖动频率（Hz）；0 表示静态错位。 */
  jitterHz: number;
}

/** 四级参数（色值取文档 §7.3 表格）。 */
export const DISTORTION_LEVELS: readonly [DistortionParams, DistortionParams, DistortionParams, DistortionParams] = [
  {
    vignetteRadius: 0.85,
    vignetteStrength: 0.12,
    vignetteColor: { r: 92, g: 69, b: 48 },
    saturation: 1,
    noiseAlpha: 0.03,
    textJitterPixels: 0,
    jitterHz: 0,
  },
  {
    vignetteRadius: 0.72,
    vignetteStrength: 0.26,
    vignetteColor: { r: 78, g: 66, b: 56 },
    saturation: 0.86,
    noiseAlpha: 0.08,
    textJitterPixels: 0.5,
    jitterHz: 2,
  },
  {
    vignetteRadius: 0.58,
    vignetteStrength: 0.45,
    vignetteColor: { r: 54, g: 62, b: 72 },
    saturation: 0.62,
    noiseAlpha: 0.18,
    textJitterPixels: 1.5,
    jitterHz: 0,
  },
  {
    vignetteRadius: 0.42,
    vignetteStrength: 0.68,
    vignetteColor: { r: 30, g: 41, b: 59 },
    saturation: 0.28,
    noiseAlpha: 0.35,
    textJitterPixels: 2.5,
    jitterHz: 0,
  },
];

/** 某一等级的参数；越界钳位到 0–3。 */
export function distortionFor(stage: number): DistortionParams {
  const index = Math.min(3, Math.max(0, Math.round(stage))) as 0 | 1 | 2 | 3;
  return DISTORTION_LEVELS[index];
}

/** 按等级 + 微调权重（0–1）向下一等级插值。 */
export function interpolateDistortion(stage: number, weight: number): DistortionParams {
  const clampedStage = Math.min(3, Math.max(0, Math.round(stage)));
  const clampedWeight = Math.min(1, Math.max(0, weight));
  const from = distortionFor(clampedStage);
  if (clampedStage >= 3 || clampedWeight === 0) {
    return from;
  }
  return lerpParams(from, distortionFor(clampedStage + 1), clampedWeight);
}

function lerpParams(from: DistortionParams, to: DistortionParams, weight: number): DistortionParams {
  const mix = (a: number, b: number): number => a + (b - a) * weight;
  return {
    vignetteRadius: mix(from.vignetteRadius, to.vignetteRadius),
    vignetteStrength: mix(from.vignetteStrength, to.vignetteStrength),
    vignetteColor: {
      r: Math.round(mix(from.vignetteColor.r, to.vignetteColor.r)),
      g: Math.round(mix(from.vignetteColor.g, to.vignetteColor.g)),
      b: Math.round(mix(from.vignetteColor.b, to.vignetteColor.b)),
    },
    saturation: mix(from.saturation, to.saturation),
    noiseAlpha: mix(from.noiseAlpha, to.noiseAlpha),
    textJitterPixels: mix(from.textJitterPixels, to.textJitterPixels),
    jitterHz: mix(from.jitterHz, to.jitterHz),
  };
}

/** 低刺激模式下抖动强制归零（docs/engineering/03 §7.3）。 */
export function effectiveJitterPixels(params: DistortionParams, lowStimulation: boolean): number {
  return lowStimulation ? 0 : params.textJitterPixels;
}

/** 生成可直接写到屏幕根节点的 CSS 变量。 */
export function distortionCssVariables(
  params: DistortionParams,
  lowStimulation: boolean,
): Record<string, string> {
  const jitter = effectiveJitterPixels(params, lowStimulation);
  const duration = params.jitterHz > 0 ? 1 / params.jitterHz : 1.6;
  const { r, g, b } = params.vignetteColor;
  return {
    '--dist-saturation': params.saturation.toFixed(3),
    '--dist-vignette': `rgba(${r}, ${g}, ${b}, ${params.vignetteStrength.toFixed(3)})`,
    '--dist-vignette-stop': `${(params.vignetteRadius * 100).toFixed(1)}%`,
    '--dist-noise-alpha': params.noiseAlpha.toFixed(3),
    '--dist-jitter': jitter === 0 ? '0px' : `${jitter.toFixed(2)}px`,
    '--dist-jitter-duration': `${duration.toFixed(2)}s`,
  };
}
