import { EpilogueStage, NodeId, PHASE_RULES, Role, TurnPhase, runsTurnPhases } from '../contracts';
import type { GameConfig } from '../config/gameConfig';
import type { IGameRng } from '../rng/seededRng';
import type { AuthoritativeGameState } from '../state/authoritativeGameState';
import { examMod } from '../numerics/statFormulas';
import { IntentPolicy } from './intentPolicy';
import type { ITurnPhaseHandler, TurnPhaseContext } from './iTurnPhaseHandler';
import { reject, type IntentResult, type PlayerIntent } from '../authority/types';

const SCORE_REVEAL_MS = 10_000;

/** R0–R13 与单回合 6 阶段的状态机。 */
export class TurnStateMachine {
  private readonly handlers: Map<TurnPhase, ITurnPhaseHandler>;

  constructor(
    private readonly state: AuthoritativeGameState,
    private readonly rng: IGameRng,
    private readonly config: GameConfig,
    handlers: readonly ITurnPhaseHandler[],
  ) {
    this.handlers = new Map<TurnPhase, ITurnPhaseHandler>();
    for (const handler of handlers) {
      this.handlers.set(handler.phase, handler);
    }
    for (const phase of [
      TurnPhase.System,
      TurnPhase.Communication,
      TurnPhase.SecretAction,
      TurnPhase.RevealAndResolution,
      TurnPhase.ExamAndRanking,
      TurnPhase.Aftermath,
    ]) {
      if (!this.handlers.has(phase)) {
        throw new Error(`缺少阶段 ${TurnPhase[phase]} 的处理器。`);
      }
    }
  }

  get timeToDeadlineMs(): number | null {
    return this.state.phaseDeadlineMs === null ? null : this.state.phaseDeadlineMs - this.state.gameTimeMs;
  }

  /** 进入指定节点的第 1 阶段。 */
  beginRound(node: NodeId): void {
    if (!runsTurnPhases(node)) {
      throw new Error(`节点 ${NodeId[node]} 不走 6 阶段状态机。`);
    }
    this.state.node = node;
    this.state.beginTurn(node);
    this.enter(TurnPhase.System);
  }

  /** 进入 R13 终章。 */
  beginEpilogue(earlyCollapse: boolean): void {
    this.state.node = NodeId.R13;
    this.state.currentTurn = null;
    this.state.earlyCollapse = earlyCollapse;
    this.state.phase = null;
    this.state.epilogueStage = EpilogueStage.ScoreReveal;
    this.state.phaseDeadlineMs = this.state.gameTimeMs + SCORE_REVEAL_MS;
    this.state.scoreGaokao = earlyCollapse ? 0 : this.computeGaokaoScore();
    this.state.volunteerDraftSelf = null;
    this.state.volunteerForceLocked = false;
    this.state.teacherEndorsedRespect = null;
    this.state.clearReady();
    this.state.clearSecretPlans();
    this.state.touch();
  }

  /** Score_gaokao = clamp(ACA_12 + MOD_13, 0, 750)。 */
  private computeGaokaoScore(): number {
    const child = this.state.findFamilyMember(this.state.primaryFamily, Role.Child)?.child;
    if (child === undefined) {
      return 0;
    }
    return Math.min(750, Math.max(0, child.academic.aca + examMod(child, this.rng)));
  }

  /** 提交意图。校验失败或处理器拒绝时不改变就绪态。 */
  submit(player: number, intent: PlayerIntent): IntentResult {
    const phase = this.state.phase;
    if (phase === null) {
      return reject(`当前不在 6 阶段回合内（${NodeId[this.state.node]}）。`);
    }
    if (this.state.findPlayer(player) === null) {
      return reject(`对局中不存在玩家 P${player}。`);
    }
    if (this.state.isPlayerFrozen(player)) {
      return reject(`家庭已因 SAN = 0 停摆冻结，退出后续学业回合。`);
    }
    if (!IntentPolicy.isAllowedInPhase(intent, phase)) {
      return reject(`${intent.intent} 不允许在阶段 ${TurnPhase[phase]} 提交。`);
    }
    if (IntentPolicy.marksReady(intent) && this.state.readyPlayerIds.has(player)) {
      return reject(`玩家 P${player} 在阶段 ${TurnPhase[phase]} 已就绪。`);
    }

    const context: TurnPhaseContext = { state: this.state, rng: this.rng, config: this.config, phase };
    const result = this.handlers.get(phase)!.onIntent(player, intent, context);
    if (!result.isAccepted) {
      return result;
    }
    if (IntentPolicy.marksReady(intent)) {
      this.state.markReady(player, true);
    } else {
      this.state.touch();
    }
    if (this.state.readyPlayerIds.size >= this.state.activePlayerCount) {
      this.completePhase(phase, context);
    }
    return result;
  }

  /** 推进权威时钟。越过截止时刻时触发超时兜底并结束当前阶段。 */
  advance(deltaMs: number): void {
    if (deltaMs <= 0) {
      return;
    }
    this.state.gameTimeMs += deltaMs;
    const phase = this.state.phase;
    const deadline = this.state.phaseDeadlineMs;
    if (phase === null || deadline === null || this.state.gameTimeMs < deadline) {
      return;
    }
    const context: TurnPhaseContext = { state: this.state, rng: this.rng, config: this.config, phase };
    this.handlers.get(phase)!.onTimeout(context);
    this.completePhase(phase, context);
  }

  private enter(phase: TurnPhase): void {
    this.state.clearReady();
    this.state.phase = phase;
    this.state.phaseDeadlineMs = this.state.gameTimeMs + PHASE_RULES.getTimeoutSeconds(this.state.node, phase) * 1000;
    this.state.touch();
    this.handlers.get(phase)!.onEntered({ state: this.state, rng: this.rng, config: this.config, phase });
  }

  private completePhase(phase: TurnPhase, context: TurnPhaseContext): void {
    this.handlers.get(phase)!.onCompleted(context);
    this.state.clearReady();
    this.state.phase = null;
    this.state.phaseDeadlineMs = null;

    if (phase === TurnPhase.RevealAndResolution || phase === TurnPhase.Aftermath) {
      this.state.freezeCollapsedFamilies();
      if (this.state.allChildrenAtCollapse) {
        this.state.recordTruthSnapshot();
        this.beginEpilogue(true);
        return;
      }
    }

    const next = PHASE_RULES.next(phase);
    if (next !== null) {
      this.enter(next);
      return;
    }

    if (this.state.node < NodeId.R12) {
      this.state.recordTruthSnapshot();
      this.state.clearSecretPlans();
      this.beginRound((this.state.node + 1) as NodeId);
      return;
    }

    this.state.recordTruthSnapshot();
    this.state.clearSecretPlans();
    this.beginEpilogue(false);
  }
}
