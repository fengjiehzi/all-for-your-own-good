import type Decimal from 'decimal.js';
import { Dec, roundToEvenInt } from './decimalMath';
import type { AcademicTruth, ChildTruth, ParentTruth, TeacherTruth } from '../state/playerTruthState';
import type { ClassDistributionRow } from '../config/gameConfig';
import type { IGameRng } from '../rng/seededRng';
import { NodeId, RULES } from '../contracts';

const ZERO = new Dec(0);
const HUNDRED = new Dec(100);

const STUDY_WEIGHTS: readonly Decimal[] = [new Dec(0), new Dec(1.0), new Dec(1.75), new Dec(2.2)];

function round(value: Decimal): number {
  return roundToEvenInt(value);
}

function decimalClamp(value: Decimal, min: Decimal, max: Decimal): Decimal {
  if (value.lessThan(min)) {
    return min;
  }
  if (value.greaterThan(max)) {
    return max;
  }
  return value;
}

function isOneOf(value: Decimal, candidates: readonly number[]): number | null {
  for (const candidate of candidates) {
    if (value.equals(candidate)) {
      return candidate;
    }
  }
  return null;
}

/** ΔACA_study：自主学习产出，含过劳边际递减 w(1)=1.00 / w(2)=0.75 / w(3)=0.45。 */
export function studyGain(studyAp: number, child: ChildTruth): number {
  const k = Math.min(3, Math.max(0, studyAp));
  const weight = STUDY_WEIGHTS[k] ?? ZERO;
  const muRaw = decimalClamp(
    new Dec(0.45)
      .plus(new Dec(0.35).times(child.sta).dividedBy(HUNDRED))
      .plus(new Dec(0.25).times(child.san).dividedBy(HUNDRED)),
    new Dec(0.35),
    new Dec(1.05),
  );
  const rhoSan =
    child.self === 0
      ? new Dec(0.9)
      : child.san < RULES.child.sanAphasiaBelow
        ? new Dec(0.65)
        : child.san < RULES.child.sanNumbBelow
          ? new Dec(0.85)
          : new Dec(1.0);

  return round(new Dec(7.5).times(weight).times(muRaw).times(rhoSan));
}

/** ΔACA_tutor：补习档位 C_tutor ∈ {0K, 3K, 6K, 10K}。 */
export function tutorGain(tutorTierK: Decimal, child: ChildTruth): number {
  const tier = isOneOf(tutorTierK, [0, 3, 6, 10]);
  if (tier === null) {
    throw new Error(`补习档位只能是 0K / 3K / 6K / 10K，收到 ${tutorTierK.toString()}K。`);
  }
  const baseGain = new Dec(tier === 0 ? 0 : tier === 3 ? 4 : tier === 6 ? 7 : 10);
  const beyondFirstTier = decimalClamp(
    new Dec(child.academic.aca - RULES.scoreLines.firstTier).dividedBy(190),
    ZERO,
    new Dec(Number.MAX_SAFE_INTEGER),
  );
  const diminishing = new Dec(1).minus(new Dec(0.35).times(beyondFirstTier));
  const rhoTutor = child.self === 0 ? new Dec(0.75) : new Dec(0.6).plus(new Dec(0.4).times(child.san).dividedBy(HUNDRED));
  return round(baseGain.times(diminishing).times(rhoTutor));
}

/** ΔACA_teacher：老师 t_focus_ap 倾斜系数。 */
export function teacherGain(focusAp: number, child: ChildTruth, teacher: TeacherTruth): number {
  if (focusAp <= 0) {
    return 0;
  }
  const trustFactor = new Dec(0.5).plus(new Dec(0.5).times(child.trustT).dividedBy(HUNDRED));
  const burnoutFactor = new Dec(1).minus(new Dec(0.3).times(teacher.burnoutT).dividedBy(HUNDRED));
  return round(new Dec(focusAp).times(4.5).times(trustFactor).times(burnoutFactor));
}

/** ΔACA_class：t_class_ap ≥ 1 得 +5，否则全班放羊得 +1。 */
export function classGain(classAp: number): number {
  return classAp >= 1 ? 5 : 1;
}

/** 学段难度跃迁遗忘扣减。 */
export function forgettingPenalty(node: NodeId): number {
  if (node >= NodeId.R9 && node <= NodeId.R12) {
    return 9;
  }
  if (node >= NodeId.R5 && node <= NodeId.R8) {
    return 7;
  }
  if (node >= NodeId.R1 && node <= NodeId.R4) {
    return 5;
  }
  return 0;
}

/** MOD_base：由 SAN、STA、TRAUMA 与双信任决定，钳位到 [-40, +20]。 */
export function modBase(child: ChildTruth): number {
  const raw = new Dec(0.25)
    .times(child.san - 65)
    .plus(new Dec(0.15).times(child.sta - 60))
    .minus(new Dec(2.5).times(child.trauma))
    .plus(new Dec(0.1).times(child.trustP + child.trustT - 110));
  return Math.min(20, Math.max(-40, round(raw)));
}

/** MOD = clamp(MOD_base + ε_exam, -50, +30)。 */
export function examMod(child: ChildTruth, rng: IGameRng): number {
  let min: number;
  let max: number;
  if (child.san >= 60 && child.trauma <= 2) {
    min = -4;
    max = 8;
  } else if (child.san < 35 || child.trauma >= 5) {
    min = -18;
    max = 4;
  } else {
    min = -10;
    max = 6;
  }
  const epsilon = rng.next(min, max + 1);
  return Math.min(30, Math.max(-50, modBase(child) + epsilon));
}

/** Score_gaokao = clamp(ACA_12 + MOD_13, 0, 750)。 */
export function gaokaoScore(academic: AcademicTruth, mod13: number): number {
  return Math.min(750, Math.max(0, academic.aca + mod13));
}

/** RANK = clamp(round(1 + 49·(1 − Φ(z))), 1, 50)。 */
export function rank(aca: number, mod: number, distribution: ClassDistributionRow): number {
  if (aca <= 0) {
    return 50;
  }
  const effective = aca + 0.5 * mod;
  const z = (effective - distribution.mean) / distribution.stdDev;
  const value = new Dec(1).plus(new Dec(49).times(new Dec(1).minus(normalCdf(z))));
  return Math.min(50, Math.max(1, round(value)));
}

/** STA_t：基础睡眠恢复 − 学习消耗 − 补课消耗 + 休息恢复。 */
export function staminaAfterRound(studyAp: number, restAp: number, tutorTierK: Decimal, child: ChildTruth, node: NodeId): number {
  const baseRecovery = node >= NodeId.R9 ? 4 : 6;
  const tutorCost = tutorStaminaCost(tutorTierK);
  const value = child.sta + baseRecovery - 6 * studyAp - tutorCost + 10 * restAp;
  return Math.min(100, Math.max(0, value));
}

/** SAN_t：学业负荷损耗 + 休息恢复 + 关系压迫（高信任减免 30%）。 */
export function sanityAfterRound(
  child: ChildTruth,
  studyAp: number,
  restAp: number,
  tutorTierK: Decimal,
  rawRelationalPressure: Decimal,
): number {
  const studyLoad = studySanityLoad(studyAp);
  const tutorLoad = tutorSanityLoad(tutorTierK);
  const exhaustedLoad = child.sta < RULES.actionPoints.childExhaustedBelow && studyAp >= 2 ? -5 : 0;
  const raw = studyLoad + tutorLoad + exhaustedLoad;
  const studyLoss = child.self === 0 ? round(new Dec(0.5).times(raw)) : raw;

  const relational =
    rawRelationalPressure.lessThan(0) &&
    (child.trustP >= RULES.child.trustHighAt || child.trustT >= RULES.child.trustHighAt)
      ? round(new Dec(0.7).times(rawRelationalPressure))
      : rawRelationalPressure;

  const value = new Dec(child.san + studyLoss + 5 * restAp).plus(relational);
  return Math.min(100, Math.max(0, value.toNumber()));
}

/** SELF_t：自主/休息恢复 + 麻木惯性磨损。 */
export function selfAfterRound(child: ChildTruth, restAp: number, forcedComplianceDelta: Decimal): number {
  const numb = child.san < RULES.child.sanNumbBelow && restAp === 0 ? -3 : 0;
  const value = child.self + 4 * restAp + numb + round(forcedComplianceDelta);
  return Math.min(100, Math.max(0, value));
}

/** FUND_t：工资 + 加班 − 刚性支出 − 补课 − 租房 − 债务利息。 */
export function fundAfterRound(
  parent: ParentTruth,
  tutorK: Decimal,
  rentK: Decimal,
  overtime: boolean,
  inDebt: boolean,
  node: NodeId,
): Decimal {
  let fixedCost: Decimal;
  if (node >= NodeId.R9 && node <= NodeId.R12) {
    fixedCost = new Dec(8);
  } else if (node >= NodeId.R5 && node <= NodeId.R8) {
    fixedCost = new Dec(7);
  } else {
    fixedCost = new Dec(6);
  }
  const overtimeIncome = overtime ? new Dec(4) : ZERO;
  const debtInterest = inDebt ? new Dec(2) : ZERO;
  return new Dec(parent.fundK)
    .plus(parent.salaryPerRoundK)
    .plus(overtimeIncome)
    .minus(fixedCost)
    .minus(tutorK)
    .minus(rentK)
    .minus(debtInterest);
}

/** EXT_P_t：年龄自然增长 + 债务冲击 +12。 */
export function externalPressureAfterRound(parent: ParentTruth, inDebt: boolean, node: NodeId): number {
  let growth: number;
  if (node >= NodeId.R9 && node <= NodeId.R12) {
    growth = 3;
  } else if (node >= NodeId.R1 && node <= NodeId.R8) {
    growth = 2;
  } else {
    growth = 0;
  }
  const debt = inDebt ? 12 : 0;
  return Math.min(100, Math.max(0, parent.extP + growth + debt));
}

/** ANX_P_t：排名落后与 EXT_P 溢出部分的转化，叠加社交刺激与主动卸压。 */
export function anxietyAfterRound(parent: ParentTruth, rankValue: number, socialDelta: Decimal, reliefDelta: Decimal): number {
  const rankPenalty = round(new Dec(0.25).times(Math.max(0, rankValue - RULES.winConditions.rankAnxTriggerAbove)));
  const extPenalty = round(new Dec(0.15).times(Math.max(0, parent.extP - RULES.parent.extConvertAbove)));
  const debtAnxiety = parent.fundK.lessThan(RULES.parent.fundDebtBelow) ? 10 : 0;
  const value = parent.anxP + rankPenalty + extPenalty + debtAnxiety + round(socialDelta) + round(reliefDelta);
  return Math.min(100, Math.max(0, value));
}

/** EMP_P_t：高焦虑钝化 + 行动/事件变化。 */
export function empathyAfterRound(parent: ParentTruth, actionDelta: Decimal): number {
  const numb = parent.anxP >= RULES.parent.anxNumbEmpAt ? -3 : 0;
  const value = parent.empP + numb + round(actionDelta);
  return Math.min(100, Math.max(0, value));
}

/** KPI_T_t：全班大盘 Δ_class + 重点目标生排位 Δ_perf + 严重倦怠拖累。 */
export function kpiAfterRound(teacher: TeacherTruth, classAp: number, protagonistRank: number, protagonistCollapsed: boolean): number {
  const classDelta = classAp >= RULES.actionPoints.teacherClassReserve ? 2 : -6;
  let perf: number;
  if (protagonistCollapsed) {
    perf = -12;
  } else if (protagonistRank <= 0) {
    perf = 0;
  } else if (protagonistRank <= 5) {
    perf = 4;
  } else if (protagonistRank <= 12) {
    perf = 2;
  } else if (protagonistRank <= 25) {
    perf = 0;
  } else {
    perf = -3;
  }
  const burnoutDrag = teacher.burnoutT >= RULES.teacher.burnoutDragKpiAt ? -2 : 0;
  return Math.min(100, Math.max(0, teacher.kpiT + classDelta + perf + burnoutDrag));
}

/** BURNOUT_T_t：未留个人生活点数 +4，投入 1 AP 休整 −5。 */
export function burnoutAfterRound(teacher: TeacherTruth, lifeAp: number, eventDelta: Decimal): number {
  const life = lifeAp <= 0 ? 4 : -5;
  const value = teacher.burnoutT + life + round(eventDelta);
  return Math.min(100, Math.max(0, value));
}

/** IDEAL_T_t：BURNOUT_T ≥ 70 时每回合 −3，主动护航时 +2 ~ +6。 */
export function idealAfterRound(teacher: TeacherTruth, actionDelta: Decimal): number {
  const burn = teacher.burnoutT >= RULES.teacher.burnoutErodeIdealAt ? -3 : 0;
  const value = teacher.idealT + burn + round(actionDelta);
  return Math.min(100, Math.max(0, value));
}

function tutorStaminaCost(tutorTierK: Decimal): number {
  const tier = isOneOf(tutorTierK, [0, 3, 6, 10]);
  if (tier === null) {
    throw new Error(`补习档位只能是 0K / 3K / 6K / 10K，收到 ${tutorTierK.toString()}K。`);
  }
  return tier === 0 ? 0 : tier === 3 ? 2 : tier === 6 ? 4 : 6;
}

function studySanityLoad(studyAp: number): number {
  const clamped = Math.min(3, Math.max(0, studyAp));
  if (clamped <= 1) {
    return 0;
  }
  return clamped === 2 ? -2 : -4;
}

function tutorSanityLoad(tutorTierK: Decimal): number {
  const tier = isOneOf(tutorTierK, [0, 3, 6, 10]);
  if (tier === null) {
    throw new Error(`补习档位只能是 0K / 3K / 6K / 10K，收到 ${tutorTierK.toString()}K。`);
  }
  return tier === 0 ? 0 : tier === 3 ? -1 : tier === 6 ? -3 : -5;
}

/** Abramowitz–Stegun 7.1.26（绝对误差 < 7.5e-8），结果按 C# double→decimal 的 15 位有效数字转换。 */
function normalCdf(z: number): Decimal {
  const absolute = Math.abs(z);
  const t = 1 / (1 + 0.2316419 * absolute);
  const density = 0.3989422804014327 * Math.exp(-0.5 * absolute * absolute);
  const tail =
    density *
    t *
    (0.31938153 +
      t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const cdf = z >= 0 ? 1 - tail : tail;
  return new Dec(cdf.toPrecision(15));
}
