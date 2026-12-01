import { Channel } from '../contracts';
import type { ActionSlotEntry } from '../actions/types';

/** 玩家意图（线协议以 intent 字段区分具体类型）。 */
export type PlayerIntent =
  | { intent: 'acknowledge' }
  | { intent: 'chooseEventOption'; eventId: string; optionId: string }
  | { intent: 'endCommunication' }
  | { intent: 'playScriptCard'; cardId: string; channel: Channel; phraseParts: string[] }
  | { intent: 'lockActions'; slots: ActionSlotEntry[] }
  | { intent: 'answerConfrontation'; optionId: string }
  | { intent: 'skipPlayback' }
  | { intent: 'dismissReport' }
  | { intent: 'proceedToNextNode' }
  | { intent: 'writeDiary'; entryId: string }
  | { intent: 'submitVolunteerOption'; optionSelf: boolean }
  | { intent: 'forceLockVolunteer' }
  | { intent: 'endorseVolunteer'; respectStudent: boolean };

/** 意图处理结果。 */
export interface IntentResult {
  isAccepted: boolean;
  reason: string | null;
}

export function ok(): IntentResult {
  return { isAccepted: true, reason: null };
}

export function reject(reason: string): IntentResult {
  return { isAccepted: false, reason };
}
