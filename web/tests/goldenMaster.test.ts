import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GameAuthority } from '../src/core/authority/gameAuthority';
import { GameConfig } from '../src/core/config/gameConfig';
import {
  Channel,
  EndingId,
  EndingSpectrum,
  EpilogueStage,
  FAMILY_A,
  FAMILY_B,
  FAMILY_NONE,
  MatchMode,
  NodeId,
  ParentWinTrack,
  Role,
  TurnPhase,
  WinCombination,
  familyName,
} from '../src/core/contracts';
import { DistortionGrade } from '../src/core/communication/types';
import type { PlayerIntent } from '../src/core/authority/types';
import type { ActionSlotEntry } from '../src/core/actions/types';
import { CardPlacement, ConflictId } from '../src/core/actions/types';
import type { MatchSetup } from '../src/core/state/matchSetup';
import type { AuthoritativeGameState } from '../src/core/state/authoritativeGameState';
import { Dec } from '../src/core/numerics/decimalMath';
import { toWireView } from '../src/core/projection/projectedViews';

interface GoldenStep {
  kind: 'start' | 'submit' | 'advance' | 'patch';
  player?: number;
  intent?: Record<string, unknown>;
  accepted?: boolean;
  deltaMs?: number;
  playerId?: number;
  field?: string;
  value?: number | string;
}

interface GoldenPlayerSetup {
  id: number;
  role: string;
  family: string;
  archetypeId: string;
}

interface GoldenFile {
  id: string;
  seed: number;
  mode: string;
  players: GoldenPlayerSetup[];
  steps: GoldenStep[];
  snapshots: Array<{ stepIndex: number; state: Record<string, unknown> }>;
}

const goldenDir = fileURLToPath(new URL('./fixtures/golden', import.meta.url));
const files = readdirSync(goldenDir)
  .filter((name) => /^g\d+\.json$/.test(name))
  .sort();

const ROLE_BY_NAME: Record<string, Role> = { Parent: Role.Parent, Child: Role.Child, Teacher: Role.Teacher };
const FAMILY_BY_NAME: Record<string, number> = { '-': FAMILY_NONE, A: FAMILY_A, B: FAMILY_B };

function parseIntent(raw: Record<string, unknown>): PlayerIntent {
  const intent = raw.intent as string;
  switch (intent) {
    case 'acknowledge':
      return { intent: 'acknowledge' };
    case 'chooseEventOption':
      return { intent, eventId: raw.eventId as string, optionId: raw.optionId as string };
    case 'endCommunication':
      return { intent };
    case 'playScriptCard':
      return {
        intent,
        cardId: raw.cardId as string,
        channel: Channel[raw.channel as keyof typeof Channel] as Channel,
        phraseParts: raw.phraseParts as string[],
      };
    case 'lockActions':
      return {
        intent,
        slots: (raw.slots as Array<Record<string, unknown>>).map(
          (slot): ActionSlotEntry => ({
            cardId: slot.cardId as string,
            placement: CardPlacement[slot.placement as keyof typeof CardPlacement],
            apCost: slot.apCost as number,
            tutorTierK: (slot.tutorTierK as number | null) ?? null,
          }),
        ),
      };
    case 'answerConfrontation':
      return { intent, optionId: raw.optionId as string };
    case 'skipPlayback':
      return { intent };
    case 'dismissReport':
      return { intent };
    case 'proceedToNextNode':
      return { intent };
    case 'writeDiary':
      return { intent, entryId: raw.entryId as string };
    case 'submitVolunteerOption':
      return { intent, optionSelf: raw.optionSelf as boolean };
    case 'forceLockVolunteer':
      return { intent };
    case 'endorseVolunteer':
      return { intent, respectStudent: raw.respectStudent as boolean };
    default:
      throw new Error(`未知意图：${intent}`);
  }
}

function applyPatch(state: AuthoritativeGameState, step: GoldenStep): void {
  const player = state.getPlayer(step.playerId!);
  const value = String(step.value);
  switch (step.field) {
    case 'child.aca':
      player.child!.academic.aca = Number(value);
      break;
    case 'child.mod':
      player.child!.academic.mod = Number(value);
      break;
    case 'child.san':
      player.child!.san = Number(value);
      break;
    case 'child.self':
      player.child!.self = Number(value);
      break;
    case 'child.sta':
      player.child!.sta = Number(value);
      break;
    case 'child.trustP':
      player.child!.trustP = Number(value);
      break;
    case 'child.trustT':
      player.child!.trustT = Number(value);
      break;
    case 'child.trauma':
      player.child!.trauma = Number(value);
      break;
    case 'parent.fundK':
      player.parent!.fundK = new Dec(value);
      break;
    case 'parent.anxP':
      player.parent!.anxP = Number(value);
      break;
    case 'parent.empP':
      player.parent!.empP = Number(value);
      break;
    case 'parent.extP':
      player.parent!.extP = Number(value);
      break;
    case 'teacher.kpiT':
      player.teacher!.kpiT = Number(value);
      break;
    case 'teacher.burnoutT':
      player.teacher!.burnoutT = Number(value);
      break;
    case 'teacher.idealT':
      player.teacher!.idealT = Number(value);
      break;
    default:
      throw new Error(`未知补丁字段：${step.field}`);
  }
}

function buildSetup(golden: GoldenFile): MatchSetup {
  return {
    mode: MatchMode[golden.mode as keyof typeof MatchMode],
    seed: golden.seed,
    players: golden.players.map((player) => ({
      id: player.id,
      role: ROLE_BY_NAME[player.role]!,
      family: FAMILY_BY_NAME[player.family]!,
      archetypeId: player.archetypeId,
    })),
  };
}

function enumName<T extends Record<string, string | number>>(enumObject: T, value: number | null): string | null {
  return value === null ? null : (enumObject[value] as string);
}

function stateSnapshot(state: AuthoritativeGameState, authority: GameAuthority, config: GameConfig): Record<string, unknown> {
  const families: number[] = [];
  for (const player of state.players.values()) {
    if (player.family !== FAMILY_NONE && !families.includes(player.family)) {
      families.push(player.family);
    }
  }
  families.sort((left, right) => left - right);

  const ledger = state.currentTurn;
  return {
    node: NodeId[state.node],
    phase: enumName(TurnPhase, state.phase),
    epilogueStage: enumName(EpilogueStage, state.epilogueStage),
    gameTimeMs: state.gameTimeMs,
    phaseDeadlineMs: state.phaseDeadlineMs,
    revision: state.revision,
    earlyCollapse: state.earlyCollapse,
    endingId: enumName(EndingId, state.endingId),
    scoreGaokao: state.scoreGaokao,
    volunteer:
      state.volunteer === null
        ? null
        : {
            earlyCollapse: state.volunteer.earlyCollapse,
            optionSelfSubmitted: state.volunteer.optionSelfSubmitted,
            parentForceLocked: state.volunteer.parentForceLocked,
          },
    verdict:
      state.verdict === null
        ? null
        : {
            round: NodeId[state.verdict.round],
            phase: state.verdict.phase,
            scoreGaokao: state.verdict.scoreGaokao,
            verdicts: {
              WIN_C: state.verdict.verdicts.winChild,
              WIN_P: state.verdict.verdicts.winParent,
              parentWinTrack: ParentWinTrack[state.verdict.verdicts.parentWinTrack],
              WIN_T: state.verdict.verdicts.winTeacher,
            },
            winCombination: WinCombination[state.verdict.winCombination],
            endingSpectrum: EndingSpectrum[state.verdict.endingSpectrum],
            endingId: EndingId[state.verdict.endingId],
            truthTimelineUnlocked: state.verdict.truthTimelineUnlocked,
          },
    volunteerDraftSelf: state.volunteerDraftSelf,
    volunteerForceLocked: state.volunteerForceLocked,
    teacherEndorsedRespect: state.teacherEndorsedRespect,
    echoCardIds: [...state.echoCardIds],
    kpiBelowRedlineTurns: state.kpiBelowRedlineTurnsValue,
    readyPlayers: [...state.readyPlayerIds].sort((left, right) => left - right),
    dropoutFamilies: [...state.dropoutFamilyIds].map(familyName).sort(),
    alertLevels: families.map((family) => ({ family: familyName(family), level: state.getAlertLevel(family) })),
    backupPhoneUses: families.map((family) => ({ family: familyName(family), uses: state.backupPhoneUsesValue(family) })),
    eventTriggers: config.randomEvents
      .map((definition) => definition.id)
      .filter((id) => state.eventTriggerCount(id) > 0)
      .map((id) => ({ id, count: state.eventTriggerCount(id) })),
    diaryEntries: state.diaryEntries.map((entry) => ({
      node: NodeId[entry.node],
      player: entry.player,
      entryId: entry.entryId,
      gameTimeMs: entry.gameTimeMs,
    })),
    truthTimelineLength: state.truthTimeline.length,
    players: [...state.players.values()].map((player) => ({
      id: player.id,
      role: Role[player.role],
      family: familyName(player.family),
      archetypeId: player.archetypeId,
      child:
        player.child === undefined
          ? null
          : {
              aca: player.child.academic.aca,
              rank: player.child.academic.rank,
              mod: player.child.academic.mod,
              san: player.child.san,
              self: player.child.self,
              sta: player.child.sta,
              trustP: player.child.trustP,
              trustT: player.child.trustT,
              trauma: player.child.trauma,
            },
      parent:
        player.parent === undefined
          ? null
          : {
              fundK: player.parent.fundK.toString(),
              salaryPerRoundK: player.parent.salaryPerRoundK.toString(),
              anxP: player.parent.anxP,
              empP: player.parent.empP,
              extP: player.parent.extP,
            },
      teacher:
        player.teacher === undefined
          ? null
          : {
              kpiT: player.teacher.kpiT,
              burnoutT: player.teacher.burnoutT,
              idealT: player.teacher.idealT,
              attnT: player.teacher.attnT,
            },
    })),
    currentTurn:
      ledger === null
        ? null
        : {
            node: NodeId[ledger.node],
            nodeEventId: ledger.nodeEventId,
            randomEventId: ledger.randomEventId,
            eventChoices: Object.fromEntries(
              [...ledger.eventChoices.entries()].map(([eventId, choices]) => [
                eventId,
                Object.fromEntries([...choices.entries()].map(([playerId, optionId]) => [String(playerId), optionId])),
              ]),
            ),
            communication: Object.fromEntries(
              [...ledger.communication.entries()].map(([playerId, usage]) => [
                String(playerId),
                {
                  valuedCards: usage.valuedCards,
                  nonValuedMessages: usage.nonValuedMessages,
                  totalMessages: usage.totalMessages,
                  lastSentAtMs: usage.lastSentAtMs,
                },
              ]),
            ),
            messages: ledger.messages.map((message) => ({
              id: message.id,
              sender: message.sender,
              channel: Channel[message.channel],
              recipients: [...message.recipients],
              scriptCardId: message.scriptCardId,
              phraseParts: [...message.phraseParts],
              distortion: Object.fromEntries(
                [...message.distortion.entries()].map(([playerId, grade]) => [String(playerId), DistortionGrade[grade]]),
              ),
            })),
            examReports: Object.fromEntries(
              [...ledger.examReports.entries()].map(([family, report]) => [
                familyName(family),
                {
                  aca: report.aca,
                  acaDelta: report.acaDelta,
                  mod: report.mod,
                  rank: report.rank,
                  linSiyuanAca: report.linSiyuanAca,
                  linSiyuanRank: report.linSiyuanRank,
                },
              ]),
            ),
            childBaselines: Object.fromEntries(
              [...ledger.childBaselines.entries()].map(([family, child]) => [
                familyName(family),
                {
                  aca: child.academic.aca,
                  rank: child.academic.rank,
                  mod: child.academic.mod,
                  san: child.san,
                  self: child.self,
                  sta: child.sta,
                  trustP: child.trustP,
                  trustT: child.trustT,
                  trauma: child.trauma,
                },
              ]),
            ),
            teacherBaseline:
              ledger.teacherBaseline === null
                ? null
                : {
                    kpiT: ledger.teacherBaseline.kpiT,
                    burnoutT: ledger.teacherBaseline.burnoutT,
                    idealT: ledger.teacherBaseline.idealT,
                    attnT: ledger.teacherBaseline.attnT,
                  },
            academics: Object.fromEntries(
              [...ledger.academics.entries()].map(([family, input]) => [
                familyName(family),
                {
                  studyAp: input.studyAp,
                  restAp: input.restAp,
                  tutorK: input.tutorK.toString(),
                  classAp: input.classAp,
                  focusAp: input.focusAp,
                  lifeAp: input.lifeAp,
                  extraAca: input.extraAca,
                  extraMod: input.extraMod,
                  tutorFrustrated: input.tutorFrustrated,
                },
              ]),
            ),
            conflicts: ledger.conflicts.map((conflict) => ({
              conflict: ConflictId[conflict.conflict],
              actor: conflict.actor,
              cardId: conflict.cardId,
              outcome: conflict.outcome,
            })),
          },
    views: [...state.players.keys()].map((player) =>
      JSON.parse(JSON.stringify(toWireView(authority.projectFor(player)))) as Record<string, unknown>,
    ),
  };
}

describe('Golden Master：10 组 C# 黄金快照跨语言对齐', () => {
  for (const file of files) {
    it(`${file} 逐步骤数值与视图 100% 一致`, () => {
      const golden = JSON.parse(readFileSync(`${goldenDir}/${file}`, 'utf8')) as GoldenFile;
      const config = GameConfig.loadDefault();
      const authority = new GameAuthority(buildSetup(golden), config);

      expect(golden.snapshots.length).toBe(golden.steps.length);

      for (let index = 0; index < golden.steps.length; index++) {
        const step = golden.steps[index]!;
        switch (step.kind) {
          case 'start':
            authority.start();
            break;
          case 'submit': {
            const result = authority.submit(step.player!, parseIntent(step.intent!));
            expect(result.isAccepted, `step ${index} 提交受理结果`).toBe(step.accepted);
            break;
          }
          case 'advance':
            authority.advance(step.deltaMs!);
            break;
          case 'patch':
            applyPatch(authority.state, step);
            break;
          default:
            throw new Error(`未知步骤类型：${String(step.kind)}`);
        }

        expect(stateSnapshot(authority.state, authority, config), `step ${index} (${step.kind})`).toEqual(
          golden.snapshots[index]!.state,
        );
      }
    });
  }
});
