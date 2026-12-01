import { Dec } from '../numerics/decimalMath';
import { NodeId, Role, StatCode } from '../contracts';
import type { StatDelta } from '../actions/types';
import type { AuthoritativeGameState } from '../state/authoritativeGameState';
import type { GameConfig } from '../config/gameConfig';
import { StatRouting } from '../turnflow/statRouting';

/** NPC 参照系焦虑引擎。 */
export class ReferenceEngine {
  static readonly chenZixuanBaselineAca = 655;
  static readonly chenZixuanTop2Aca = 690;
  static readonly linSiyuanMod = 4;
  static readonly chenZixuanNodes: readonly NodeId[] = [NodeId.R2, NodeId.R4, NodeId.R6, NodeId.R10, NodeId.R13];
  static readonly gapSanThreshold = 80;

  /** 计算本回合参照系对指标的自动化施压。 */
  static applyPressure(state: AuthoritativeGameState, config: GameConfig, family?: number): StatDelta[] {
    const target = family ?? StatRouting.families(state)[0];
    if (target === undefined) {
      return [];
    }
    const child = state.findFamilyMember(target, Role.Child);
    if (child?.child === undefined) {
      return [];
    }
    const truth = child.child;
    const deltas: StatDelta[] = [];
    const rank = truth.academic.rank ?? 0;

    if (ReferenceEngine.chenZixuanNodes.includes(state.node) && rank > 15) {
      deltas.push({ code: StatCode.ANX_P, delta: new Dec(8) });
    }
    if (config.getDistribution(state.node).linSiyuanAca - truth.academic.aca > ReferenceEngine.gapSanThreshold) {
      deltas.push({ code: StatCode.SAN, delta: new Dec(-3) });
    }
    return deltas;
  }
}
