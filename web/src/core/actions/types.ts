import type Decimal from 'decimal.js';
import { StatCode } from '../contracts';

/** 置牌方式。 */
export enum CardPlacement {
  Hidden = 0,
  Open = 1,
}

/** 翻牌结算优先级：P1 最先，P4 最后。 */
export enum RevealPriority {
  P1 = 1,
  P2 = 2,
  P3 = 3,
  P4 = 4,
}

/** 核心冲突判定矩阵编号。 */
export enum ConflictId {
  C_01 = 1,
  C_02 = 2,
  C_03 = 3,
  C_04 = 4,
  C_05 = 5,
  C_06 = 6,
  C_07 = 7,
  C_08 = 8,
}

/** 一项指标的增减量。 */
export interface StatDelta {
  code: StatCode;
  delta: Decimal;
}

export type SketchResult = 'hidden' | 'caught' | 'unfinished' | 'auto';

/** 行动牌置入卡槽的一条记录。 */
export interface ActionSlotEntry {
  cardId: string;
  placement: CardPlacement;
  apCost: number;
  tutorTierK: number | null;
  /** 仅剧情模式的 ACT-C02 查房相遇使用，随行动日志一起回放。 */
  sketch?: SketchResult;
}

export function actionSlot(
  cardId: string,
  placement: CardPlacement,
  apCost: number,
  tutorTierK: number | null = null,
): ActionSlotEntry {
  return { cardId, placement, apCost, tutorTierK };
}

/** 玩家在一回合内的暗置方案真值。 */
export interface SecretPlan {
  player: number;
  entries: ActionSlotEntry[];
  isLocked: boolean;
}

/** 一张被翻开的行动牌及其出牌人。 */
export interface RevealEntry {
  player: number;
  entry: ActionSlotEntry;
}
