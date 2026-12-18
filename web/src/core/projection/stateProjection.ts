import { projectSchoolLife } from './schoolLife';
import {
  EpilogueStage,
  FAMILY_NONE,
  MatchMode,
  NodeId,
  Role,
  RULES,
  TurnPhase,
  epilogueStageWireName,
} from '../contracts';
import type { AuthoritativeGameState } from '../state/authoritativeGameState';
import type { ChildTruth } from '../state/playerTruthState';
import type { FilterEngine } from './filterEngine';
import type { ProjectedView, SecretLockSignal } from './projectedViews';

/** 状态裁剪器：真值离开权威端的唯一出口。 */
export class StateProjection {
  constructor(
    private readonly state: AuthoritativeGameState,
    private readonly filter: FilterEngine,
  ) {}

  projectFor(playerId: number): ProjectedView {
    const truth = this.state.getPlayer(playerId);
    const biasLevel = this.filter.evaluate(truth);
    const visualStage = this.filter.evaluateVisualStage(truth);
    const distortionWeight = this.filter.evaluateDistortionWeight(truth);

    let view: ProjectedView;
    switch (truth.role) {
      case Role.Parent: {
        const parent = truth.parent!;
        view = {
          role: 'Parent',
          round: this.state.node,
          phase: '',
          playerId: 0,
          revision: 0,
          phaseEndsInSeconds: null,
          biasLevel,
          isReady: false,
          lockSignals: null,
          epilogueSettlement: null,
          selfState: {
            FUND_K: parent.fundK.toNumber(),
            ANX_P: parent.anxP,
            EMP_P: parent.empP,
            EXT_P: parent.extP,
            visualStage,
            distortionWeight,
          },
        };
        break;
      }
      case Role.Child: {
        const child = truth.child!;
        view = {
          role: 'Child',
          round: this.state.node,
          phase: '',
          playerId: 0,
          revision: 0,
          phaseEndsInSeconds: null,
          biasLevel,
          isReady: false,
          lockSignals: null,
          epilogueSettlement: null,
          selfState: {
            SAN: child.san,
            SELF: child.self,
            STA: child.sta,
            MAX_AP: availableActionPoints(child),
            TRUST_P: child.trustP,
            TRUST_T: child.trustT,
            TRAUMA: child.trauma,
            visualStage,
            distortionWeight,
          },
        };
        break;
      }
      default: {
        const teacher = truth.teacher!;
        view = {
          role: 'Teacher',
          round: this.state.node,
          phase: '',
          playerId: 0,
          revision: 0,
          phaseEndsInSeconds: null,
          biasLevel,
          isReady: false,
          lockSignals: null,
          epilogueSettlement: null,
          selfState: {
            KPI_T: teacher.kpiT,
            BURNOUT_T: teacher.burnoutT,
            IDEAL_T: teacher.idealT,
            ATTN_T: teacher.attnT,
            visualStage,
            distortionWeight,
          },
        };
        break;
      }
    }

    view.round = this.state.node;
    view.phase = describePhase(this.state);
    view.playerId = playerId;
    view.revision = this.state.revision;
    view.phaseEndsInSeconds = remainingSeconds(this.state);
    view.biasLevel = biasLevel;
    view.isReady = this.state.readyPlayerIds.has(playerId);
    view.lockSignals = buildLockSignals(this.state, playerId);
    view.epilogueSettlement = this.state.verdict;
    if (this.state.mode === MatchMode.Standard3) projectSchoolLife(this.state, view);
    return view;
  }
}

/** 孩子本回合可用行动点：STA < 30 时由 3 AP 降为 2 AP。 */
export function availableActionPoints(child: ChildTruth): number {
  return child.sta < RULES.actionPoints.childExhaustedBelow ? RULES.actionPoints.childExhausted : RULES.actionPoints.base;
}

function describePhase(state: AuthoritativeGameState): string {
  if (state.phase !== null) {
    return TurnPhase[state.phase];
  }
  if (state.epilogueStage !== null) {
    return epilogueStageWireName(state.epilogueStage);
  }
  if (state.node === NodeId.R0) {
    return 'Prologue_CardBuild';
  }
  return 'Idle';
}

function remainingSeconds(state: AuthoritativeGameState): number | null {
  if (state.phaseDeadlineMs === null) {
    return null;
  }
  return Math.round(((state.phaseDeadlineMs - state.gameTimeMs) / 1000) * 10) / 10;
}

function buildLockSignals(state: AuthoritativeGameState, viewer: number): SecretLockSignal[] | null {
  if (state.phase !== TurnPhase.SecretAction) {
    return null;
  }
  const signals: SecretLockSignal[] = [];
  for (const other of state.players.values()) {
    if (other.id === viewer) {
      continue;
    }
    signals.push({
      role: other.role,
      isLocked: state.readyPlayerIds.has(other.id),
      playerId: other.id,
      family: state.mode === MatchMode.Extended5 && other.family !== FAMILY_NONE ? familyLetter(other.family) : null,
    });
  }
  return signals;
}

function familyLetter(family: number): string {
  return String.fromCharCode(65 + family - 1);
}

export { EpilogueStage };
