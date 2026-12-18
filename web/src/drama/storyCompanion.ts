import { Role, StatCode, TurnPhase } from '../core/contracts';
import type { GameConfig } from '../core/config/gameConfig';
import type { ProjectedView } from '../core/projection/projectedViews';
import type { PlayerIntent } from '../core/authority/types';
import type { StatDelta } from '../core/actions/types';
import { storyChoices } from './choices';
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
        return [this.eventChoice(role, view), { intent: { intent: 'acknowledge' }, visibleLine: null }];
      case TurnPhase.Communication:
        return [this.choose(role, view), { intent: { intent: 'endCommunication' }, visibleLine: null }];
      case TurnPhase.SecretAction:
        return [this.choose(role, view)];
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

  private eventChoice(role: Role, view: ProjectedView): CompanionBeat {
    const nodeEvent = this.config.getNodeEvent(view.round);
    const options = nodeEvent.options.filter((candidate) => candidate.role === role);
    const last = view.memories?.find(m => m.round === view.round - 1);
    const stressed = view.role === 'Child' ? view.selfState.SAN < 35 :
      view.role === 'Parent' ? view.selfState.ANX_P >= 65 && view.selfState.EMP_P < 55 : view.selfState.BURNOUT_T >= 70;
    const preferred = last?.incidents.length ? 'B' : stressed && role === Role.Parent ? 'A' : null;
    const option = bestBy(options, candidate => utility(role, candidate.deltas)
      .plus(candidate.id === preferred ? 18 : 0));
    if (option === undefined) {
      return { intent: { intent: 'acknowledge' }, visibleLine: null };
    }
    return {
      intent: { intent: 'chooseEventOption', eventId: nodeEvent.id, optionId: option.id },
      visibleLine: option.label,
    };
  }

  private choose(role: Role, view: ProjectedView): CompanionBeat {
    const choices = storyChoices(this.config, role, view);
    const last = view.memories?.find(m => m.round === view.round - 1);
    const choice = bestBy(choices, item => {
      const id = item.artId!;
      const speech = item.intent.intent === 'playScriptCard';
      const card = speech ? this.config.getScriptCard(id) : this.config.getActionCard(id);
      let bonus = item === choices[0] ? 4 : 0;
      if (id === last?.speech || id === last?.action) bonus -= 20;
      if (view.role === 'Parent') {
        if (view.selfState.FUND_K < 6 && id === 'ACT-P11') bonus += 35;
        if (view.selfState.ANX_P >= 65 && view.selfState.EMP_P < 55 &&
          ['ACT-P01','ACT-P02','ACT-P05','ACT-P06'].includes(id)) bonus += 28;
        if (last?.incidents.length && ['ACT-P09','ACT-P04','CARD_ICE_BREAK_P'].includes(id)) bonus += 25;
      }
      if (view.role === 'Child' && view.selfState.SAN < 35 && ['ACT-C07','ACT-C10','CARD_DEF_07'].includes(id)) bonus += 22;
      if (view.role === 'Teacher' && view.selfState.BURNOUT_T >= 75 && id === 'ACT-T12') bonus += 25;
      return utility(role, card.deltas).plus(bonus);
    });
    if (!choice) return { intent: { intent: 'lockActions', slots: [] }, visibleLine: null };
    return { intent: choice.intent, visibleLine: choice.intent.intent === 'playScriptCard'
      ? choice.label : this.config.getActionCard(choice.artId!).name };
  }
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
