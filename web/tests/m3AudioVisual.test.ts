import { describe, expect, it } from 'vitest';
import { NodeId } from '../src/core/contracts';
import type { ProjectedView } from '../src/core/projection/projectedViews';
import {
  clockBpmFor,
  lowPassCutoffFor,
  psychologicalPressureFor,
  SPRINT_MODERATE_PRESSURE,
} from '../src/audio/audioDirector';
import { distortionCssVariables, effectiveJitterPixels, interpolateDistortion } from '../src/visual/distortionLevels';

function parentView(anx: number, visualStage: number, round: NodeId = NodeId.R5): ProjectedView {
  return {
    role: 'Parent',
    round,
    phase: 'System',
    playerId: 1,
    revision: 1,
    phaseEndsInSeconds: 30,
    biasLevel: 2,
    isReady: false,
    lockSignals: null,
    epilogueSettlement: null,
    selfState: {
      FUND_K: 120,
      ANX_P: anx,
      EMP_P: 50,
      EXT_P: 50,
      visualStage,
      distortionWeight: 0,
    },
    childObserved: null,
    teacherObserved: null,
  };
}

describe('Web Audio 单向心理滤波', () => {
  it('压迫度 0 / 0.65 / 1 的截止频率对齐 20k / 1.4k 线性插值', () => {
    expect(lowPassCutoffFor(0)).toBeCloseTo(20000, 5);
    expect(lowPassCutoffFor(1)).toBeCloseTo(1400, 5);
    expect(lowPassCutoffFor(SPRINT_MODERATE_PRESSURE)).toBeCloseTo(20000 - 18600 * 0.65, 5);
  });

  it('Lv.3 满压；R10–R12 且 Lv.2 为中高压；其余为 0', () => {
    expect(psychologicalPressureFor(parentView(10, 3, NodeId.R3))).toBe(1);
    expect(psychologicalPressureFor(parentView(10, 2, NodeId.R10))).toBeCloseTo(0.65, 5);
    expect(psychologicalPressureFor(parentView(10, 2, NodeId.R5))).toBe(0);
    expect(psychologicalPressureFor(parentView(85, 0, NodeId.R5))).toBe(1);
  });

  it('挂钟分档：>20s 60 BPM，<=20s 90 BPM，<=10s 120 BPM', () => {
    expect(clockBpmFor(21)).toBe(60);
    expect(clockBpmFor(20)).toBe(90);
    expect(clockBpmFor(10)).toBe(120);
  });
});

describe('四级视觉异化参数', () => {
  it('等级 + 权重向下一级插值，Lv.3 封顶', () => {
    const atLevel2 = interpolateDistortion(2, 0);
    const halfway = interpolateDistortion(2, 0.5);
    expect(atLevel2.saturation).toBeCloseTo(0.62, 5);
    expect(halfway.saturation).toBeCloseTo(0.45, 5);
    expect(interpolateDistortion(3, 1).saturation).toBeCloseTo(0.28, 5);
  });

  it('低刺激开启时抖动归零，并写入 0px CSS 变量', () => {
    const params = interpolateDistortion(2, 0);
    expect(effectiveJitterPixels(params, true)).toBe(0);
    const variables = distortionCssVariables(params, true);
    expect(variables['--dist-jitter']).toBe('0px');
    expect(distortionCssVariables(params, false)['--dist-jitter']).not.toBe('0px');
  });
});
