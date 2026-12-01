import { NodeId, runsTurnPhases } from '../contracts';
import { GameConfig } from '../config/gameConfig';
import { AuthoritativeGameState } from '../state/authoritativeGameState';
import type { MatchSetup } from '../state/matchSetup';
import { SeededRng } from '../rng/seededRng';
import { TurnStateMachine } from '../turnflow/turnStateMachine';
import { TurnPhaseHandlers } from '../turnflow/phases/turnPhaseHandlers';
import { StateProjection } from '../projection/stateProjection';
import { FilterEngine } from '../projection/filterEngine';
import { EndingResolver, EpilogueFlow } from '../endings/endings';
import type { ProjectedView } from '../projection/projectedViews';
import type { TruthSnapshot } from '../state/truthSnapshot';
import { ok, reject, type IntentResult, type PlayerIntent } from './types';

/** 权威端统一接口。 */
export interface IGameAuthority {
  readonly id: string;
  readonly state: AuthoritativeGameState;
  readonly players: number[];
  start(): void;
  submit(player: number, intent: PlayerIntent): IntentResult;
  advance(deltaMs: number): void;
  projectFor(player: number): ProjectedView;
  tryGetTruthTimeline(): readonly TruthSnapshot[] | null;
}

/** 权威端默认实现。 */
export class GameAuthority implements IGameAuthority {
  private readonly stateValue: AuthoritativeGameState;

  private readonly machine: TurnStateMachine;

  private readonly projection: StateProjection;

  private readonly resolver = new EndingResolver();

  private started = false;

  readonly players: number[];

  constructor(setup: MatchSetup, config: GameConfig = GameConfig.loadDefault()) {
    this.stateValue = AuthoritativeGameState.createNew(setup, config);
    this.machine = new TurnStateMachine(
      this.stateValue,
      SeededRng.create(this.stateValue.seed, 'turn'),
      config,
      TurnPhaseHandlers.createDefault(),
    );
    this.projection = new StateProjection(this.stateValue, new FilterEngine());
    this.players = [...this.stateValue.players.keys()];
  }

  get id(): string {
    return this.stateValue.matchId;
  }

  get state(): AuthoritativeGameState {
    return this.stateValue;
  }

  start(): void {
    if (this.started) {
      throw new Error('对局已经开始。');
    }
    this.started = true;
    this.stateValue.touch();
  }

  submit(player: number, intent: PlayerIntent): IntentResult {
    if (!this.started) {
      return reject('对局尚未开始。');
    }
    switch (this.stateValue.node) {
      case NodeId.R0:
        return this.submitInPrologue(player, intent);
      case NodeId.R13:
        return EpilogueFlow.submit(this.stateValue, this.resolver, player, intent);
      default:
        return this.machine.submit(player, intent);
    }
  }

  advance(deltaMs: number): void {
    if (!this.started) {
      return;
    }
    if (this.stateValue.node === NodeId.R13) {
      EpilogueFlow.advance(this.stateValue, this.resolver, deltaMs);
      return;
    }
    if (runsTurnPhases(this.stateValue.node)) {
      this.machine.advance(deltaMs);
    }
  }

  projectFor(player: number): ProjectedView {
    return this.projection.projectFor(player);
  }

  tryGetTruthTimeline(): readonly TruthSnapshot[] | null {
    return this.stateValue.isTruthTimelineUnlocked ? this.stateValue.truthTimeline : null;
  }

  /** 本地样片 / 调试入口：跳过前置节点，直接进入指定回合的第 1 阶段。 */
  jumpTo(node: NodeId): void {
    if (!this.started) {
      throw new Error('对局尚未开始。');
    }
    if (!runsTurnPhases(node)) {
      throw new RangeError(`只能跳到 R1–R12 的回合节点，收到 ${NodeId[node]}。`);
    }
    this.stateValue.clearReady();
    this.stateValue.clearSecretPlans();
    this.machine.beginRound(node);
  }

  private submitInPrologue(player: number, intent: PlayerIntent): IntentResult {
    if (intent.intent !== 'acknowledge') {
      return reject(`R0 建卡阶段只接受已阅，收到 ${intent.intent}。`);
    }
    if (this.stateValue.findPlayer(player) === null) {
      return reject(`对局中不存在玩家 P${player}。`);
    }
    if (this.stateValue.readyPlayerIds.has(player)) {
      return reject(`玩家 P${player} 已就绪。`);
    }
    this.stateValue.markReady(player, true);
    if (this.stateValue.readyPlayerIds.size === this.stateValue.players.size) {
      this.stateValue.clearReady();
      this.machine.beginRound(NodeId.R1);
    }
    return ok();
  }
}
