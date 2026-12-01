import { TurnPhase } from '../contracts';
import type { PlayerIntent } from '../authority/types';

/** 意图合法性契约表。 */
export class IntentPolicy {
  static isAllowedInPhase(intent: PlayerIntent, phase: TurnPhase): boolean {
    switch (intent.intent) {
      case 'acknowledge':
      case 'chooseEventOption':
        return phase === TurnPhase.System;
      case 'endCommunication':
      case 'playScriptCard':
        return phase === TurnPhase.Communication;
      case 'lockActions':
        return phase === TurnPhase.SecretAction;
      case 'answerConfrontation':
        return phase === TurnPhase.RevealAndResolution;
      case 'skipPlayback':
        return phase === TurnPhase.RevealAndResolution || phase === TurnPhase.ExamAndRanking;
      case 'dismissReport':
        return phase === TurnPhase.ExamAndRanking;
      case 'proceedToNextNode':
      case 'writeDiary':
        return phase === TurnPhase.Aftermath;
      default:
        return false;
    }
  }

  /** 该意图是否表示「我已就绪」。 */
  static marksReady(intent: PlayerIntent): boolean {
    return (
      intent.intent === 'acknowledge' ||
      intent.intent === 'endCommunication' ||
      intent.intent === 'lockActions' ||
      intent.intent === 'skipPlayback' ||
      intent.intent === 'dismissReport' ||
      intent.intent === 'proceedToNextNode'
    );
  }
}
