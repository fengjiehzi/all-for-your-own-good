import type Decimal from 'decimal.js';
import { NodeId } from '../contracts';
import type { CommunicationUsage, ConflictRecord, ExamReport, TurnAcademicInput } from './turnLedgerTypes';
import type { ChatMessage } from '../communication/types';
import type { ChildTruth, TeacherTruth } from './playerTruthState';

export type { CommunicationUsage, ConflictRecord, ExamReport, TurnAcademicInput } from './turnLedgerTypes';

/** 单回合的临时账本：只承载阶段之间必须传递的中间结果，回合结束即丢弃。 */
export class TurnLedger {
  readonly node: NodeId;

  /** 本回合固定节点事件编号。 */
  nodeEventId: string | null = null;

  /** 本回合抽中的随机事件编号。 */
  randomEventId: string | null = null;

  /** 按事件编号记录各玩家在阶段 1 提交的 A/B 选择。 */
  readonly eventChoices = new Map<string, Map<number, string>>();

  /** 阶段 2 的分层限流计数。 */
  readonly communication = new Map<number, CommunicationUsage>();

  /** 本回合已路由的消息。 */
  readonly messages: ChatMessage[] = [];

  /** 阶段 5 为每个家庭打印的成绩单。 */
  readonly examReports = new Map<number, ExamReport>();

  /** 阶段 4 开始时各家庭孩子的期初快照。 */
  readonly childBaselines = new Map<number, ChildTruth>();

  /** 阶段 4 开始时老师的期初快照。 */
  teacherBaseline: TeacherTruth | null = null;

  /** 阶段 4 汇总出的本回合学业参数。 */
  readonly academics = new Map<number, TurnAcademicInput>();

  /** 阶段 4 触发的冲突记录。 */
  readonly conflicts: ConflictRecord[] = [];

  constructor(node: NodeId) {
    this.node = node;
  }

  getChoice(eventId: string, player: number): string | null {
    return this.eventChoices.get(eventId)?.get(player) ?? null;
  }

  setChoice(eventId: string, player: number, optionId: string): void {
    let choices = this.eventChoices.get(eventId);
    if (choices === undefined) {
      choices = new Map<number, string>();
      this.eventChoices.set(eventId, choices);
    }
    choices.set(player, optionId);
  }
}
