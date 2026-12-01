import { StatCode, STATS } from '../contracts';
import type { StatDelta } from '../actions/types';
import { roundToEvenInt, truncateToInt } from '../numerics/decimalMath';
import type { PlayerTruthState } from './playerTruthState';

/** 按指标代号读取玩家真值。读取不存在的域时返回 0。 */
export function readStat(player: PlayerTruthState, code: StatCode): number {
  switch (code) {
    case StatCode.ACA:
      return player.child?.academic.aca ?? 0;
    case StatCode.RANK:
      return player.child?.academic.rank ?? 0;
    case StatCode.MOD:
      return player.child?.academic.mod ?? 0;
    case StatCode.SAN:
      return player.child?.san ?? 0;
    case StatCode.SELF:
      return player.child?.self ?? 0;
    case StatCode.STA:
      return player.child?.sta ?? 0;
    case StatCode.TRUST_P:
      return player.child?.trustP ?? 0;
    case StatCode.TRUST_T:
      return player.child?.trustT ?? 0;
    case StatCode.TRAUMA:
      return player.child?.trauma ?? 0;
    case StatCode.FUND:
      return player.parent !== undefined ? truncateToInt(player.parent.fundK) : 0;
    case StatCode.ANX_P:
      return player.parent?.anxP ?? 0;
    case StatCode.EMP_P:
      return player.parent?.empP ?? 0;
    case StatCode.EXT_P:
      return player.parent?.extP ?? 0;
    case StatCode.KPI_T:
      return player.teacher?.kpiT ?? 0;
    case StatCode.BURNOUT_T:
      return player.teacher?.burnoutT ?? 0;
    case StatCode.IDEAL_T:
      return player.teacher?.idealT ?? 0;
    default:
      return player.teacher?.attnT ?? 0;
  }
}

/** 把一条增减项应用到某个玩家的真值上。域不匹配时忽略。 */
export function applyStatDelta(player: PlayerTruthState, delta: StatDelta): void {
  const value = roundToEvenInt(delta.delta);

  switch (delta.code) {
    case StatCode.ACA:
      if (player.child !== undefined) {
        player.child.academic.aca = clamp(StatCode.ACA, player.child.academic.aca + value);
      }
      break;
    case StatCode.RANK:
      if (player.child !== undefined && player.child.academic.rank !== null) {
        player.child.academic.rank = clamp(StatCode.RANK, player.child.academic.rank + value);
      }
      break;
    case StatCode.MOD:
      if (player.child !== undefined) {
        player.child.academic.mod = clamp(StatCode.MOD, player.child.academic.mod + value);
      }
      break;
    case StatCode.SAN:
      if (player.child !== undefined) {
        player.child.san = clamp(StatCode.SAN, player.child.san + value);
      }
      break;
    case StatCode.SELF:
      if (player.child !== undefined) {
        player.child.self = clamp(StatCode.SELF, player.child.self + value);
      }
      break;
    case StatCode.STA:
      if (player.child !== undefined) {
        player.child.sta = clamp(StatCode.STA, player.child.sta + value);
      }
      break;
    case StatCode.TRUST_P:
      if (player.child !== undefined) {
        player.child.trustP = clamp(StatCode.TRUST_P, player.child.trustP + value);
      }
      break;
    case StatCode.TRUST_T:
      if (player.child !== undefined) {
        player.child.trustT = clamp(StatCode.TRUST_T, player.child.trustT + value);
      }
      break;
    case StatCode.TRAUMA:
      if (player.child !== undefined) {
        player.child.trauma = clamp(StatCode.TRAUMA, player.child.trauma + value);
      }
      break;
    case StatCode.FUND:
      if (player.parent !== undefined) {
        player.parent.fundK = player.parent.fundK.plus(delta.delta);
      }
      break;
    case StatCode.ANX_P:
      if (player.parent !== undefined) {
        player.parent.anxP = clamp(StatCode.ANX_P, player.parent.anxP + value);
      }
      break;
    case StatCode.EMP_P:
      if (player.parent !== undefined) {
        player.parent.empP = clamp(StatCode.EMP_P, player.parent.empP + value);
      }
      break;
    case StatCode.EXT_P:
      if (player.parent !== undefined) {
        player.parent.extP = clamp(StatCode.EXT_P, player.parent.extP + value);
      }
      break;
    case StatCode.KPI_T:
      if (player.teacher !== undefined) {
        player.teacher.kpiT = clamp(StatCode.KPI_T, player.teacher.kpiT + value);
      }
      break;
    case StatCode.BURNOUT_T:
      if (player.teacher !== undefined) {
        player.teacher.burnoutT = clamp(StatCode.BURNOUT_T, player.teacher.burnoutT + value);
      }
      break;
    case StatCode.IDEAL_T:
      if (player.teacher !== undefined) {
        player.teacher.idealT = clamp(StatCode.IDEAL_T, player.teacher.idealT + value);
      }
      break;
    default:
      if (player.teacher !== undefined) {
        player.teacher.attnT = clamp(StatCode.ATTN_T, player.teacher.attnT + value);
      }
      break;
  }
}

function clamp(code: StatCode, value: number): number {
  return STATS.clamp(code, value).toNumber();
}
