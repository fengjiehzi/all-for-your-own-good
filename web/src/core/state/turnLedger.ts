import type Decimal from 'decimal.js';
import { NodeId } from '../contracts';
import type { CommunicationUsage, ConflictRecord, ExamReport, TurnAcademicInput } from './turnLedgerTypes';
import type { ChatMessage } from '../communication/types';
import type { ChildTruth, TeacherTruth, PlayerTruthState } from './playerTruthState';

export type { CommunicationUsage, ConflictRecord, ExamReport, TurnAcademicInput } from './turnLedgerTypes';

/** 单回合账本，回合结束后仅作历史记录读取。 */
export class TurnLedger {
  readonly node: NodeId;

  /** 行动前各席自己的可见指标，供翻牌时对比。 */
  readonly before = new Map<number, Record<string, number>>();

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

  /** 考前获得的加成不能写进上一次的成绩，翻牌后也可能收到挑战结果。 */
  readonly examBonuses = new Map<number, { aca: number; mod: number }>();

  addExamBonus(family: number, aca: number, mod: number): void {
    const bonus = this.examBonuses.get(family) ?? { aca: 0, mod: 0 };
    this.examBonuses.set(family, { aca: bonus.aca + aca, mod: bonus.mod + mod });
  }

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

export function personalIndicators(player: PlayerTruthState): Record<string, number> {
  const { child, parent, teacher } = player;
  if (child) return { 精力: child.sta, 防线: child.san, 认同: child.self, 亲子信任: child.trustP, 师生信任: child.trustT };
  if (parent) return { 余额: parent.fundK.toNumber(), 焦虑: parent.anxP, 共情: parent.empP, 压力: parent.extP };
  return { 绩效: teacher!.kpiT, 倦怠: teacher!.burnoutT, 初心: teacher!.idealT };
}

export function indicatorChanges(before: Record<string, number>, player: PlayerTruthState): string[] {
  const changes: string[] = [];
  for (const [label, value] of Object.entries(personalIndicators(player))) {
    const diff = value - before[label]!;
    if (diff) changes.push(label + (diff > 0 ? ' +' : ' ') + diff + (label === '余额' ? '千元' : ''));
  }
  return changes;
}
