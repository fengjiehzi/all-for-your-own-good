import { Channel, RULES, Role, StatCode, TurnPhase } from '../core/contracts';
import type { GameConfig } from '../core/config/gameConfig';
import type { ProjectedView } from '../core/projection/projectedViews';
import type { PlayerIntent } from '../core/authority/types';
import type { StatDelta } from '../core/actions/types';
import { actionSlot } from '../core/actions/types';
import { Dec } from '../core/numerics/decimalMath';
import type Decimal from 'decimal.js';

/** 剧情托管给出的一条演出指令：真实 Intent + 给玩家看的一句台词 / 牌名。 */
export interface CompanionBeat {
  intent: PlayerIntent;
  visibleLine: string | null;
}

/**
 * 单人剧情模式的「另外两席」（1:1 迁移 StoryCompanion.cs）：
 * 按角色性格权重，从公开配置表里挑事件分支、话术卡与行动牌，再按阶段提交就绪。
 * 它不看任何真值，只读本席位的 ProjectedView 与配置表；所有指令仍由权威端校验。
 */
export class StoryCompanion {
  constructor(private readonly config: GameConfig) {}

  /** 生成该席位在当前阶段的完整演出计划（动作 + 就绪）。 */
  plan(role: Role, view: ProjectedView): CompanionBeat[] {
    switch (phaseOf(view.phase)) {
      case TurnPhase.System:
        return [this.eventChoice(role, view.round), { intent: { intent: 'acknowledge' }, visibleLine: null }];
      case TurnPhase.Communication:
        return [this.speech(role), { intent: { intent: 'endCommunication' }, visibleLine: null }];
      case TurnPhase.SecretAction:
        return [this.action(role, view), { intent: { intent: 'lockActions', slots: [] }, visibleLine: null }];
      case TurnPhase.RevealAndResolution:
        return [{ intent: { intent: 'skipPlayback' }, visibleLine: null }];
      case TurnPhase.ExamAndRanking:
        return [{ intent: { intent: 'dismissReport' }, visibleLine: null }];
      case TurnPhase.Aftermath:
        return [{ intent: { intent: 'proceedToNextNode' }, visibleLine: null }];
      default:
        return [];
    }
  }

  private eventChoice(role: Role, round: ProjectedView['round']): CompanionBeat {
    const nodeEvent = this.config.getNodeEvent(round);
    const options = nodeEvent.options.filter((candidate) => candidate.role === role);
    const option = bestBy(options, (candidate) => utility(role, candidate.deltas));
    if (option === undefined) {
      return { intent: { intent: 'acknowledge' }, visibleLine: null };
    }
    return {
      intent: { intent: 'chooseEventOption', eventId: nodeEvent.id, optionId: option.id },
      visibleLine: option.label,
    };
  }

  private speech(role: Role): CompanionBeat {
    const card = bestBy(
      this.config.scriptCards.filter(
        (candidate) =>
          candidate.applicableRoles.includes(role) &&
          candidate.channels.includes(Channel.TrackA) &&
          candidate.requirements.length === 0,
      ),
      (candidate) => utility(role, candidate.deltas),
    );
    if (card === undefined) {
      return { intent: { intent: 'endCommunication' }, visibleLine: null };
    }
    return {
      intent: { intent: 'playScriptCard', cardId: card.id, channel: Channel.TrackA, phraseParts: [card.line] },
      visibleLine: card.line,
    };
  }

  private action(role: Role, view: ProjectedView): CompanionBeat {
    const budget = actionPoints(role, view);
    const card = bestBy(
      this.config.actionCards.filter(
        (candidate) => candidate.role === role && candidate.tutorTierK === 0 && candidate.apCost <= budget,
      ),
      (candidate) => utility(role, candidate.deltas),
    );
    if (card === undefined) {
      return { intent: { intent: 'lockActions', slots: [] }, visibleLine: null };
    }
    return {
      intent: { intent: 'lockActions', slots: [actionSlot(card.id, card.placement, card.apCost)] },
      visibleLine: card.name,
    };
  }
}

function actionPoints(role: Role, view: ProjectedView): number {
  if (role === Role.Child) {
    return view.role === 'Child' ? view.selfState.MAX_AP : RULES.actionPoints.base;
  }
  if (role === Role.Teacher) {
    return view.role === 'Teacher' ? view.selfState.ATTN_T : RULES.actionPoints.base;
  }
  return RULES.actionPoints.base;
}

/** 取权重效用最高的一项；同分时保留先出现者（对齐 OrderByDescending 的稳定排序）。 */
function bestBy<T>(items: readonly T[], score: (item: T) => Decimal): T | undefined {
  let best: T | undefined;
  let bestScore: Decimal | null = null;
  for (const item of items) {
    const value = score(item);
    if (bestScore === null || value.greaterThan(bestScore)) {
      best = item;
      bestScore = value;
    }
  }
  return best;
}

function utility(role: Role, deltas: readonly StatDelta[]): Decimal {
  let total = new Dec(0);
  for (const delta of deltas) {
    total = total.plus(delta.delta.times(weight(role, delta.code)));
  }
  return total;
}

// 性格权重：孩子保自我与喘息，家长押学业与愧疚，老师权衡绩效与初心。
function weight(role: Role, code: StatCode): number {
  if (role === Role.Child) {
    switch (code) {
      case StatCode.SELF:
        return 1.2;
      case StatCode.SAN:
        return 1.1;
      case StatCode.TRUST_P:
        return 0.8;
      case StatCode.TRUST_T:
        return 0.6;
      case StatCode.STA:
        return 0.5;
      case StatCode.ACA:
        return 0.4;
      case StatCode.MOD:
        return 0.2;
      case StatCode.TRAUMA:
        return -1.5;
      default:
        return 0;
    }
  }
  if (role === Role.Parent) {
    switch (code) {
      case StatCode.ACA:
        return 0.8;
      case StatCode.ANX_P:
        return -1.2;
      case StatCode.EMP_P:
        return 1.0;
      case StatCode.EXT_P:
        return -0.5;
      case StatCode.FUND:
        return 0.6;
      case StatCode.TRUST_P:
        return 0.6;
      case StatCode.SAN:
        return 0.3;
      case StatCode.MOD:
        return 0.1;
      default:
        return 0;
    }
  }
  switch (code) {
    case StatCode.KPI_T:
      return 1.1;
    case StatCode.BURNOUT_T:
      return -1.0;
    case StatCode.IDEAL_T:
      return 1.0;
    case StatCode.ACA:
      return 0.6;
    case StatCode.SAN:
      return 0.3;
    case StatCode.TRUST_T:
      return 0.4;
    case StatCode.ANX_P:
      return -0.2;
    case StatCode.MOD:
      return 0.1;
    default:
      return 0;
  }
}

function phaseOf(phase: string): TurnPhase {
  switch (phase) {
    case 'Communication':
      return TurnPhase.Communication;
    case 'SecretAction':
      return TurnPhase.SecretAction;
    case 'RevealAndResolution':
      return TurnPhase.RevealAndResolution;
    case 'ExamAndRanking':
      return TurnPhase.ExamAndRanking;
    case 'Aftermath':
      return TurnPhase.Aftermath;
    default:
      return TurnPhase.System;
  }
}
