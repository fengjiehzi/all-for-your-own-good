import type Decimal from 'decimal.js';
import { Dec } from '../numerics/decimalMath';
import type { Role } from '../contracts';

/** 公共学业域真值。 */
export interface AcademicTruth {
  aca: number;
  rank: number | null;
  mod: number;
}

/** 孩子侧真值。 */
export interface ChildTruth {
  academic: AcademicTruth;
  san: number;
  self: number;
  sta: number;
  trustP: number;
  trustT: number;
  trauma: number;
}

/** 家长侧真值。资金单位为 K。 */
export interface ParentTruth {
  fundK: Decimal;
  salaryPerRoundK: Decimal;
  anxP: number;
  empP: number;
  extP: number;
}

/** 老师侧真值。 */
export interface TeacherTruth {
  kpiT: number;
  burnoutT: number;
  idealT: number;
  attnT: number;
}

/** 单个玩家的完整真值。只有权威端持有。 */
export interface PlayerTruthState {
  id: number;
  role: Role;
  family: number;
  archetypeId: string;
  child?: ChildTruth;
  parent?: ParentTruth;
  teacher?: TeacherTruth;
}

export function copyAcademicTruth(value: AcademicTruth): AcademicTruth {
  return { aca: value.aca, rank: value.rank, mod: value.mod };
}

export function copyChildTruth(value: ChildTruth): ChildTruth {
  return {
    academic: copyAcademicTruth(value.academic),
    san: value.san,
    self: value.self,
    sta: value.sta,
    trustP: value.trustP,
    trustT: value.trustT,
    trauma: value.trauma,
  };
}

export function copyParentTruth(value: ParentTruth): ParentTruth {
  return {
    fundK: new Dec(value.fundK),
    salaryPerRoundK: new Dec(value.salaryPerRoundK),
    anxP: value.anxP,
    empP: value.empP,
    extP: value.extP,
  };
}

export function copyTeacherTruth(value: TeacherTruth): TeacherTruth {
  return {
    kpiT: value.kpiT,
    burnoutT: value.burnoutT,
    idealT: value.idealT,
    attnT: value.attnT,
  };
}

export function copyPlayerTruth(value: PlayerTruthState): PlayerTruthState {
  const result: PlayerTruthState = {
    id: value.id,
    role: value.role,
    family: value.family,
    archetypeId: value.archetypeId,
  };
  if (value.child !== undefined) {
    result.child = copyChildTruth(value.child);
  }
  if (value.parent !== undefined) {
    result.parent = copyParentTruth(value.parent);
  }
  if (value.teacher !== undefined) {
    result.teacher = copyTeacherTruth(value.teacher);
  }
  return result;
}
