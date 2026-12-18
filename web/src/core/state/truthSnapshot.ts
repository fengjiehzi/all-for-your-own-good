import { NodeId, TurnPhase } from '../contracts';
import type { PlayerTruthState } from './playerTruthState';

/** 某一回合结束时三方真实状态的快照。 */
export interface TruthSnapshot {
  /** 已结束回合的账本；下一回合会新建账本。 */
  turn?: import('./turnLedger').TurnLedger;
  actions?: Map<number, string[]>;
  node: NodeId;
  phase: TurnPhase | null;
  gameTimeMs: number;
  players: Map<number, PlayerTruthState>;
}

/** 阶段 6 免费写下的 1 条加密日记碎片。 */
export interface DiaryEntry {
  node: NodeId;
  player: number;
  entryId: string;
  gameTimeMs: number;
}
