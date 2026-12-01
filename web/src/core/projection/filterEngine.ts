import type { ChildTruth, ParentTruth, PlayerTruthState, TeacherTruth } from '../state/playerTruthState';
import type { AuthoritativeGameState } from '../state/authoritativeGameState';
import { Role, RULES } from '../contracts';
import type Decimal from 'decimal.js';
import { Dec, roundToEven } from '../numerics/decimalMath';

/** 认知滤镜三级。 */
export enum BiasLevel {
  Light = 1,
  Moderate = 2,
  Severe = 3,
}

/** 单端独立零泄露认知失真滤波器。 */
export class FilterEngine {
  evaluate(viewer: PlayerTruthState): BiasLevel {
    switch (this.evaluateVisualStage(viewer)) {
      case 3:
        return BiasLevel.Severe;
      case 2:
        return BiasLevel.Moderate;
      default:
        return BiasLevel.Light;
    }
  }

  /** 严格按玩家自身透明指标评估四级视觉异化等级（0..3）。 */
  evaluateVisualStage(viewer: PlayerTruthState): number {
    switch (viewer.role) {
      case Role.Parent:
        return evaluateParentStage(viewer.parent as ParentTruth);
      case Role.Child:
        return evaluateChildStage(viewer.child as ChildTruth);
      default:
        return evaluateTeacherStage(viewer.teacher as TeacherTruth);
    }
  }

  /** 归一化压力权重 0.00..1.00。 */
  evaluateDistortionWeight(viewer: PlayerTruthState): number {
    let raw: Decimal;
    switch (viewer.role) {
      case Role.Parent:
        raw = evaluateParentWeight(viewer.parent as ParentTruth);
        break;
      case Role.Child:
        raw = evaluateChildWeight(viewer.child as ChildTruth);
        break;
      default:
        raw = evaluateTeacherWeight(viewer.teacher as TeacherTruth);
        break;
    }
    const clamped = raw.lessThan(0) ? new Dec(0) : raw.greaterThan(1) ? new Dec(1) : raw;
    return roundToEven(clamped, 2);
  }

  toVisualStage(level: BiasLevel): number {
    switch (level) {
      case BiasLevel.Severe:
        return 3;
      case BiasLevel.Moderate:
        return 2;
      default:
        return 0;
    }
  }
}

// 保留双参签名以兼容既有调用；判定严格单端独立。
export function evaluateWithState(viewer: PlayerTruthState, _state: AuthoritativeGameState): BiasLevel {
  return new FilterEngine().evaluate(viewer);
}

function evaluateParentStage(parent: ParentTruth): number {
  if (
    parent.anxP >= RULES.parent.anxSevereAt ||
    (parent.extP >= RULES.parent.extSqueezeAt && parent.anxP >= RULES.parent.anxExtSevereAt) ||
    parent.empP <= RULES.parent.empSevereAt
  ) {
    return 3;
  }
  if (parent.anxP >= RULES.parent.anxModerateAt || (parent.anxP >= RULES.parent.anxTenseAt && parent.empP < RULES.parent.empLowBelow)) {
    return 2;
  }
  if (parent.anxP >= RULES.parent.anxTenseAt || parent.empP < RULES.parent.empLowBelow || parent.extP >= RULES.parent.extTenseAt) {
    return 1;
  }
  return 0;
}

function evaluateChildStage(child: ChildTruth): number {
  if (child.san < RULES.child.sanAphasiaBelow || child.trustP < RULES.child.trustLowBelow) {
    return 3;
  }
  if (child.san < RULES.child.sanNumbBelow || child.trustP < RULES.child.trustParentModerateBelow || child.trustT < RULES.child.trustTeacherModerateBelow) {
    return 2;
  }
  if (
    child.san < RULES.child.sanTenseBelow ||
    child.trustP < RULES.child.trustParentTenseBelow ||
    child.trustT < RULES.child.trustTeacherTenseBelow ||
    child.trauma >= RULES.child.traumaTenseAt
  ) {
    return 1;
  }
  return 0;
}

function evaluateTeacherStage(teacher: TeacherTruth): number {
  if (teacher.burnoutT >= RULES.teacher.burnoutSevereAt || teacher.idealT <= RULES.teacher.idealLowAt) {
    return 3;
  }
  if (teacher.burnoutT >= RULES.teacher.burnoutModerateAt) {
    return 2;
  }
  if (teacher.burnoutT >= RULES.teacher.burnoutTenseAt || teacher.idealT < RULES.teacher.idealTenseBelow) {
    return 1;
  }
  return 0;
}

function evaluateParentWeight(parent: ParentTruth): Decimal {
  return new Dec(0.55)
    .times(parent.anxP)
    .dividedBy(100)
    .plus(new Dec(0.25).times(parent.extP).dividedBy(100))
    .plus(new Dec(0.2).times(100 - parent.empP).dividedBy(100));
}

function evaluateChildWeight(child: ChildTruth): Decimal {
  return new Dec(0.5)
    .times(100 - child.san)
    .dividedBy(100)
    .plus(new Dec(0.25).times(child.trauma).dividedBy(10))
    .plus(new Dec(0.25).times(100 - child.trustP).dividedBy(100));
}

function evaluateTeacherWeight(teacher: TeacherTruth): Decimal {
  return new Dec(0.65).times(teacher.burnoutT).dividedBy(100).plus(new Dec(0.35).times(100 - teacher.idealT).dividedBy(100));
}
