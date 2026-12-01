import { FAMILY_NONE, Role, StatDomain, STATS } from '../contracts';
import type { StatDelta } from '../actions/types';
import type { AuthoritativeGameState } from '../state/authoritativeGameState';
import { applyStatDelta } from '../state/statAccess';

/** 把一条增减项按指标归属域路由到家庭内的对应角色。 */
export class StatRouting {
  static apply(state: AuthoritativeGameState, family: number, delta: StatDelta): void {
    const domain = STATS.get(delta.code).domain;
    if (domain === StatDomain.Child || domain === StatDomain.Common) {
      const child = state.findFamilyMember(family, Role.Child);
      if (child !== null) {
        applyStatDelta(child, delta);
      }
      return;
    }
    if (domain === StatDomain.Parent) {
      const parent = state.findFamilyMember(family, Role.Parent);
      if (parent !== null) {
        applyStatDelta(parent, delta);
      }
      return;
    }
    applyStatDelta(state.getTeacher(), delta);
  }

  static applyToAllFamilies(state: AuthoritativeGameState, delta: StatDelta): void {
    for (const family of StatRouting.families(state)) {
      StatRouting.apply(state, family, delta);
    }
  }

  static families(state: AuthoritativeGameState): number[] {
    const result: number[] = [];
    for (const player of state.players.values()) {
      if (player.family !== FAMILY_NONE && !result.includes(player.family)) {
        result.push(player.family);
      }
    }
    return result;
  }
}
