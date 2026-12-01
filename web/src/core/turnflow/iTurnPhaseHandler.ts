import { TurnPhase } from '../contracts';
import type { GameConfig } from '../config/gameConfig';
import type { IGameRng } from '../rng/seededRng';
import type { AuthoritativeGameState } from '../state/authoritativeGameState';
import type { PlayerIntent, IntentResult } from '../authority/types';

/** 一次阶段回调的上下文。 */
export interface TurnPhaseContext {
  state: AuthoritativeGameState;
  rng: IGameRng;
  config: GameConfig;
  phase: TurnPhase;
}

/** 单个回合阶段的处理器。 */
export interface ITurnPhaseHandler {
  readonly phase: TurnPhase;
  onEntered(context: TurnPhaseContext): void;
  onIntent(player: number, intent: PlayerIntent, context: TurnPhaseContext): IntentResult;
  onTimeout(context: TurnPhaseContext): void;
  onCompleted(context: TurnPhaseContext): void;
}
