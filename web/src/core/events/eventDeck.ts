import { NodeId, Role, StatDomain, STATS, StatCode } from '../contracts';
import type { AuthoritativeGameState } from '../state/authoritativeGameState';
import type { GameConfig, EventDefinition } from '../config/gameConfig';
import { requirementsAllMatch } from '../config/gameConfig';
import type { IGameRng } from '../rng/seededRng';
import { readStat } from '../state/statAccess';
import { StatRouting } from '../turnflow/statRouting';

/** 事件牌堆。 */
export class EventDeck {
  /** 为本回合抽 1 张满足窗口与前提的随机事件。 */
  static drawRandomEvent(state: AuthoritativeGameState, config: GameConfig, rng: IGameRng): string | null {
    const nodeEventId = EventDeck.getNodeEvent(state.node, config);
    const candidates = config.randomEvents.filter((randomEvent) => EventDeck.isEligible(randomEvent, state, nodeEventId));
    if (candidates.length === 0) {
      return null;
    }
    const picked = candidates[rng.next(0, candidates.length)];
    if (picked === undefined) {
      return null;
    }
    state.recordEventTrigger(picked.id);
    return picked.id;
  }

  static getNodeEvent(node: NodeId, config: GameConfig): string {
    return config.getNodeEvent(node).id;
  }

  /** 判断某事件在本回合是否可被抽中。 */
  static isEligible(candidate: EventDefinition, state: AuthoritativeGameState, nodeEventId: string | null): boolean {
    if (candidate.node !== null) {
      return false;
    }
    if (candidate.onlyNodes !== null && candidate.onlyNodes.length > 0) {
      if (!candidate.onlyNodes.includes(state.node)) {
        return false;
      }
    } else if (candidate.windowFrom !== null && candidate.windowTo !== null) {
      if (state.node < candidate.windowFrom || state.node > candidate.windowTo) {
        return false;
      }
    }
    if (candidate.maxTriggersPerMatch > 0 && state.eventTriggerCount(candidate.id) >= candidate.maxTriggersPerMatch) {
      return false;
    }
    if (nodeEventId !== null && candidate.mutuallyExclusiveWith.includes(nodeEventId)) {
      return false;
    }
    if (candidate.requirements.length === 0) {
      return true;
    }
    return StatRouting.families(state).some((family) =>
      requirementsAllMatch(candidate.requirements, (code) => readForFamily(state, family, code)),
    );
  }
}

function readForFamily(state: AuthoritativeGameState, family: number, code: StatCode): number {
  switch (STATS.get(code).domain) {
    // Common 域的学业实力 / 排名 / 发挥修正都记在孩子身上，不能落到老师身上读成 0。
    case StatDomain.Child:
    case StatDomain.Common: {
      const child = state.findFamilyMember(family, Role.Child);
      return child !== null ? readStat(child, code) : 0;
    }
    case StatDomain.Parent: {
      const parent = state.findFamilyMember(family, Role.Parent);
      return parent !== null ? readStat(parent, code) : 0;
    }
    default:
      return readStat(state.getTeacher(), code);
  }
}
