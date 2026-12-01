import type Decimal from 'decimal.js';
import type { ConflictId } from '../actions/types';

/** 阶段 2 的分层限流计数（D-02）。 */
export class CommunicationUsage {
  valuedCards = 0;
  nonValuedMessages = 0;
  totalMessages = 0;
  lastSentAtMs: number | null = null;
}

/** 一次冲突结算的可复盘记录。 */
export interface ConflictRecord {
  conflict: ConflictId;
  actor: number;
  cardId: string;
  outcome: string;
}

/** 阶段 5 打印的成绩单快照。 */
export interface ExamReport {
  aca: number;
  acaDelta: number;
  mod: number;
  rank: number;
  linSiyuanAca: number;
  linSiyuanRank: number;
}

/** 阶段 4 汇总出的本回合学业参数。 */
export interface TurnAcademicInput {
  studyAp: number;
  restAp: number;
  tutorK: Decimal;
  classAp: number;
  focusAp: number;
  lifeAp: number;
  extraAca: number;
  extraMod: number;
  tutorFrustrated: boolean;
}
