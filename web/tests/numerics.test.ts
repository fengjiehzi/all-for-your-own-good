import { describe, expect, it } from 'vitest';
import { Dec } from '../src/core/numerics/decimalMath';
import {
  anxietyAfterRound,
  burnoutAfterRound,
  classGain,
  empathyAfterRound,
  examMod,
  externalPressureAfterRound,
  forgettingPenalty,
  fundAfterRound,
  gaokaoScore,
  idealAfterRound,
  kpiAfterRound,
  modBase,
  rank,
  sanityAfterRound,
  selfAfterRound,
  staminaAfterRound,
  studyGain,
  teacherGain,
  tutorGain,
} from '../src/core/numerics/statFormulas';
import { GameConfig } from '../src/core/config/gameConfig';
import { NodeId } from '../src/core/contracts';
import type { IGameRng } from '../src/core/rng/seededRng';
import type { ChildTruth, ParentTruth, TeacherTruth } from '../src/core/state/playerTruthState';

function child(overrides: Partial<ChildTruth> = {}): ChildTruth {
  return {
    academic: { aca: 460, rank: null, mod: 0, ...(overrides.academic ?? {}) },
    san: overrides.san ?? 80,
    self: overrides.self ?? 55,
    sta: overrides.sta ?? 80,
    trustP: overrides.trustP ?? 60,
    trustT: overrides.trustT ?? 50,
    trauma: overrides.trauma ?? 0,
  };
}

function parent(overrides: Partial<{ fund: number; salary: number; anx: number; emp: number; ext: number }> = {}): ParentTruth {
  return {
    fundK: new Dec(overrides.fund ?? 40),
    salaryPerRoundK: new Dec(overrides.salary ?? 10),
    anxP: overrides.anx ?? 40,
    empP: overrides.emp ?? 35,
    extP: overrides.ext ?? 40,
  };
}

function teacher(overrides: Partial<{ kpi: number; burnout: number; ideal: number }> = {}): TeacherTruth {
  return {
    kpiT: overrides.kpi ?? 55,
    burnoutT: overrides.burnout ?? 35,
    idealT: overrides.ideal ?? 55,
    attnT: 3,
  };
}

class CapturingRng implements IGameRng {
  lastRange: [number, number] | null = null;

  nextDouble(): number {
    return 0.5;
  }

  next(minValueInclusive: number, maxValueExclusive: number): number {
    this.lastRange = [minValueInclusive, maxValueExclusive];
    return minValueInclusive;
  }
}

describe('StatFormulas 数值公式', () => {
  it('学习产出遵循边际权重与效率', () => {
    const target = child({ san: 80, self: 55, sta: 80 });
    expect(studyGain(1, target)).toBe(7);
    expect(studyGain(2, target)).toBe(12);
    expect(studyGain(3, target)).toBe(15);
    expect(studyGain(0, target)).toBe(0);
  });

  it('麻木/失语效率折扣', () => {
    expect(studyGain(2, child({ san: 40, self: 55, sta: 80 }))).toBe(9);
    expect(studyGain(2, child({ san: 20, self: 55, sta: 80 }))).toBe(7);
    expect(studyGain(2, child({ san: 20, self: 0, sta: 80 }))).toBe(9);
  });

  it('补习一本线以上边际递减且受 SAN 影响', () => {
    expect(tutorGain(new Dec(6), child({ academic: { aca: 600, rank: null, mod: 0 }, san: 80 }))).toBe(6);
    expect(tutorGain(new Dec(3), child({ academic: { aca: 600, rank: null, mod: 0 }, san: 80 }))).toBe(3);
    expect(tutorGain(new Dec(0), child({ academic: { aca: 600, rank: null, mod: 0 }, san: 80 }))).toBe(0);
    expect(tutorGain(new Dec(10), child({ academic: { aca: 700, rank: null, mod: 0 }, san: 20 }))).toBeLessThan(
      tutorGain(new Dec(10), child({ academic: { aca: 500, rank: null, mod: 0 }, san: 80 })),
    );
  });

  it('老师与全班大盘产出', () => {
    const target = child({ trustT: 60, san: 80 });
    const targetTeacher = teacher({ burnout: 40 });
    expect(teacherGain(2, target, targetTeacher)).toBe(6);
    expect(teacherGain(0, target, targetTeacher)).toBe(0);
    expect(classGain(1)).toBe(5);
    expect(classGain(0)).toBe(1);
  });

  it('遗忘扣减按学段递增', () => {
    expect(forgettingPenalty(NodeId.R1)).toBe(5);
    expect(forgettingPenalty(NodeId.R4)).toBe(5);
    expect(forgettingPenalty(NodeId.R5)).toBe(7);
    expect(forgettingPenalty(NodeId.R8)).toBe(7);
    expect(forgettingPenalty(NodeId.R9)).toBe(9);
    expect(forgettingPenalty(NodeId.R12)).toBe(9);
    expect(forgettingPenalty(NodeId.R0)).toBe(0);
  });

  it('MOD_base 舍入并钳位', () => {
    expect(modBase(child({ san: 80, sta: 80, trauma: 0, trustP: 60, trustT: 50 }))).toBe(7);
    expect(modBase(child({ san: 20, sta: 20, trauma: 5, trustP: 20, trustT: 20 }))).toBe(-37);
    expect(modBase(child({ san: 0, sta: 0, trauma: 10, trustP: 0, trustT: 0 }))).toBe(-40);
    expect(modBase(child({ san: 100, sta: 100, trauma: 0, trustP: 100, trustT: 100 }))).toBe(20);
  });

  it('ExamMod 的 ε 区间', () => {
    const stable = new CapturingRng();
    examMod(child({ san: 70, sta: 80, trauma: 2 }), stable);
    expect(stable.lastRange).toEqual([-4, 9]);

    const normal = new CapturingRng();
    examMod(child({ san: 50, sta: 80, trauma: 3 }), normal);
    expect(normal.lastRange).toEqual([-10, 7]);

    const fragile = new CapturingRng();
    examMod(child({ san: 30, sta: 80, trauma: 5 }), fragile);
    expect(fragile.lastRange).toEqual([-18, 5]);
  });

  it('排名映射与钳位', () => {
    const distribution = GameConfig.loadDefault().getDistribution(NodeId.R0);
    expect(rank(535, 0, distribution)).toBe(4);
    expect(rank(0, 0, distribution)).toBe(50);
    expect(rank(750, 30, distribution)).toBe(1);
    expect(rank(460, 0, distribution)).toBeGreaterThanOrEqual(9);
    expect(rank(460, 0, distribution)).toBeLessThanOrEqual(32);
  });

  it('体力与 SAN 的回合拓扑', () => {
    const target = child({ san: 80, sta: 80, self: 55, trustP: 60, trustT: 50 });
    expect(staminaAfterRound(3, 0, new Dec(0), target, NodeId.R1)).toBe(68);
    expect(staminaAfterRound(0, 1, new Dec(0), target, NodeId.R9)).toBe(94);
    expect(sanityAfterRound(target, 3, 0, new Dec(6), new Dec(-10))).toBe(63);
    expect(
      sanityAfterRound(child({ san: 80, sta: 80, self: 55, trustP: 70, trustT: 50 }), 3, 0, new Dec(6), new Dec(-10)),
    ).toBe(66);
  });

  it('SELF 磨损与休息', () => {
    expect(selfAfterRound(child({ san: 40, self: 55 }), 0, new Dec(0))).toBe(52);
    expect(selfAfterRound(child({ san: 40, self: 55 }), 1, new Dec(0))).toBe(59);
    expect(selfAfterRound(child({ san: 40, self: 55 }), 0, new Dec(-10))).toBe(42);
  });

  it('资金与外部压力含债务规则', () => {
    const target = parent({ fund: 40, salary: 10, ext: 40 });
    expect(fundAfterRound(target, new Dec(6), new Dec(0), false, false, NodeId.R1).toNumber()).toBe(38);
    expect(fundAfterRound(target, new Dec(6), new Dec(0), false, true, NodeId.R1).toNumber()).toBe(36);
    expect(fundAfterRound(target, new Dec(10), new Dec(5), true, false, NodeId.R9).toNumber()).toBe(31);
    expect(externalPressureAfterRound(target, false, NodeId.R1)).toBe(42);
    expect(externalPressureAfterRound(target, true, NodeId.R1)).toBe(54);
  });

  it('焦虑与共情公式', () => {
    const target = parent({ anx: 40, ext: 60, emp: 35, fund: 10 });
    expect(anxietyAfterRound(target, 20, new Dec(5), new Dec(0))).toBe(48);
    expect(anxietyAfterRound(parent({ anx: 40, ext: 60, fund: -3 }), 20, new Dec(0), new Dec(0))).toBe(53);
    expect(empathyAfterRound(parent({ anx: 75, emp: 35 }), new Dec(0))).toBe(32);
    expect(empathyAfterRound(target, new Dec(5))).toBe(40);
  });

  it('老师绩效/倦怠/初心规则', () => {
    expect(kpiAfterRound(teacher({ kpi: 55, burnout: 30 }), 1, 4, false)).toBe(61);
    expect(kpiAfterRound(teacher({ kpi: 55, burnout: 30 }), 1, 4, true)).toBe(45);
    expect(burnoutAfterRound(teacher({ burnout: 35 }), 0, new Dec(0))).toBe(39);
    expect(burnoutAfterRound(teacher({ burnout: 35 }), 1, new Dec(0))).toBe(30);
    expect(idealAfterRound(teacher({ ideal: 55, burnout: 70 }), new Dec(0))).toBe(52);
    expect(idealAfterRound(teacher({ ideal: 55, burnout: 40 }), new Dec(5))).toBe(60);
  });

  it('高考总分钳位', () => {
    expect(gaokaoScore({ aca: 721, rank: null, mod: 0 }, -33)).toBe(688);
    expect(gaokaoScore({ aca: 0, rank: null, mod: 0 }, -50)).toBe(0);
    expect(gaokaoScore({ aca: 750, rank: null, mod: 0 }, 30)).toBe(750);
  });
});
