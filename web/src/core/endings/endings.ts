import {
  EndingId,
  EndingSpectrum,
  EpilogueStage,
  NodeId,
  ParentWinTrack,
  Role,
  RULES,
  WinCombination,
  ENDING_CATALOG,
} from '../contracts';
import type { AuthoritativeGameState } from '../state/authoritativeGameState';
import type { ChildTruth, ParentTruth, TeacherTruth } from '../state/playerTruthState';
import { ok, reject, type IntentResult, type PlayerIntent } from '../authority/types';

/** 三方独立胜负与家长胜利轨道。 */
export interface EndingVerdicts {
  winChild: boolean;
  winParent: boolean;
  parentWinTrack: ParentWinTrack;
  winTeacher: boolean;
}

/** 双层终局结算视图。 */
export interface EndingVerdict {
  round: NodeId;
  phase: string;
  scoreGaokao: number;
  verdicts: EndingVerdicts;
  winCombination: WinCombination;
  endingSpectrum: EndingSpectrum;
  endingId: EndingId;
  truthTimelineUnlocked: boolean;
}

/** 志愿锁死博弈的结局。 */
export interface VolunteerOutcome {
  earlyCollapse: boolean;
  optionSelfSubmitted: boolean;
  parentForceLocked: boolean;
}

export interface IEpilogueResolver {
  resolve(state: AuthoritativeGameState, outcome: VolunteerOutcome): EndingVerdict | null;
}

/** 双层结局判定。 */
export class EndingResolver implements IEpilogueResolver {
  resolve(state: AuthoritativeGameState, outcome: VolunteerOutcome): EndingVerdict | null {
    const family = state.primaryFamily;
    const child = state.findFamilyMember(family, Role.Child)?.child;
    const parent = state.findFamilyMember(family, Role.Parent)?.parent;
    const teacher = state.getTeacher().teacher;
    if (child === undefined || parent === undefined || teacher === undefined) {
      return null;
    }

    const dropped = state.earlyCollapse || state.isFamilyDropout(family);
    const score = dropped ? 0 : state.scoreGaokao ?? 0;

    const winChild =
      !dropped &&
      child.san >= RULES.winConditions.childWinSanAt &&
      child.self >= RULES.winConditions.childWinSelfAt &&
      child.trauma <= RULES.winConditions.childWinTraumaMax &&
      (score >= RULES.scoreLines.firstTier || (outcome.optionSelfSubmitted && !outcome.parentForceLocked));

    let track = ParentWinTrack.None;
    if (!dropped && parent.fundK.greaterThanOrEqualTo(RULES.parent.fundDebtBelow)) {
      if (
        score >= RULES.scoreLines.firstTier &&
        child.trustP >= RULES.winConditions.parentTrack2TrustAt &&
        parent.empP >= RULES.winConditions.parentTrack2EmpAt &&
        !outcome.parentForceLocked
      ) {
        track = ParentWinTrack.P2_FamilyAwakening;
      } else if (score >= RULES.scoreLines.c985) {
        track = ParentWinTrack.P1_PrestigeScore;
      }
    }

    const winParent = track !== ParentWinTrack.None;
    const winTeacher = !dropped && teacher.kpiT >= RULES.teacher.kpiWinAt;

    const combination = ENDING_CATALOG.toWinCombination(winChild, winParent, winTeacher);
    let ending: EndingId;
    switch (combination) {
      case WinCombination.Comb1_AllWin:
        ending = track === ParentWinTrack.P2_FamilyAwakening ? EndingId.END_1 : EndingId.END_6B;
        break;
      case WinCombination.Comb2_AllLose:
        ending = dropped ? EndingId.END_2A : parent.fundK.lessThan(RULES.parent.fundDebtBelow) ? EndingId.END_2B : EndingId.END_2C;
        break;
      case WinCombination.Comb3_ChildOnly:
        ending = EndingId.END_3;
        break;
      case WinCombination.Comb4_ParentOnly:
        ending = EndingId.END_4;
        break;
      case WinCombination.Comb5_TeacherOnly:
        ending =
          teacher.kpiT >= RULES.teacher.kpiHighPerfAt && teacher.idealT <= RULES.teacher.idealLowAt
            ? EndingId.END_5A
            : EndingId.END_5B;
        break;
      case WinCombination.Comb6_ParentTeacher:
        ending =
          score >= RULES.scoreLines.top2 &&
          (child.self <= RULES.winConditions.hollowSelfAt ||
            child.san < RULES.child.sanAphasiaBelow ||
            child.trauma >= RULES.winConditions.hollowTraumaAt)
            ? EndingId.END_6A
            : EndingId.END_6B;
        break;
      case WinCombination.Comb7_ChildParent:
        ending = EndingId.END_7;
        break;
      default:
        ending = EndingId.END_8;
        break;
    }

    return {
      round: NodeId.R13,
      phase: 'Epilogue_Settlement',
      scoreGaokao: score,
      verdicts: { winChild, winParent, parentWinTrack: track, winTeacher },
      winCombination: combination,
      endingSpectrum: ENDING_CATALOG.get(ending).spectrum,
      endingId: ending,
      truthTimelineUnlocked: false,
    };
  }
}

const VOLUNTEER_LOCK_IN_MS = 60_000;
const SETTLEMENT_MS = 8_000;
const TRUTH_REVIEW_MS = 30_000;
const DEFAULT_LET_GO_THRESHOLD = 55;
const ENDORSED_LET_GO_THRESHOLD = 45;

/** R13 终章流程。 */
export class EpilogueFlow {
  static submit(state: AuthoritativeGameState, resolver: IEpilogueResolver, player: number, intent: PlayerIntent): IntentResult {
    if (state.node !== NodeId.R13) {
      return reject(`当前不在 R13 终章（${NodeId[state.node]}）。`);
    }
    if (state.epilogueStage !== EpilogueStage.VolunteerLockIn) {
      return reject(`终章当前处于 ${state.epilogueStage === null ? 'null' : EpilogueStage[state.epilogueStage]}，不接受志愿博弈意图。`);
    }
    const truth = state.findPlayer(player);
    if (truth === null) {
      return reject(`对局中不存在玩家 P${player}。`);
    }
    if (state.isPlayerFrozen(player)) {
      return reject('该家庭已停摆冻结，不再参与志愿博弈。');
    }

    switch (intent.intent) {
      case 'submitVolunteerOption':
        return handleSubmitOption(state, truth.role, truth.child, intent.optionSelf);
      case 'forceLockVolunteer':
        return handleForceLock(state, truth.role, truth.family);
      case 'endorseVolunteer':
        return handleEndorse(state, truth.role, truth.teacher, intent.respectStudent);
      default:
        return reject(`${intent.intent} 不是 R13 志愿博弈的合法意图。`);
    }
  }

  /** 推进终章时钟，按三段式与超时兜底流转子阶段。 */
  static advance(state: AuthoritativeGameState, resolver: IEpilogueResolver, deltaMs: number): void {
    if (state.node !== NodeId.R13 || deltaMs <= 0) {
      return;
    }
    state.gameTimeMs += deltaMs;

    for (let guard = 0; guard < 8; guard++) {
      if (
        state.epilogueStage === null ||
        state.epilogueStage === EpilogueStage.Echo ||
        state.phaseDeadlineMs === null ||
        state.gameTimeMs < state.phaseDeadlineMs
      ) {
        return;
      }
      const deadline = state.phaseDeadlineMs;
      switch (state.epilogueStage) {
        case EpilogueStage.ScoreReveal:
          enter(state, EpilogueStage.VolunteerLockIn, VOLUNTEER_LOCK_IN_MS, deadline);
          break;
        case EpilogueStage.VolunteerLockIn:
          settle(state, resolver);
          enter(state, EpilogueStage.Settlement, SETTLEMENT_MS, deadline);
          break;
        case EpilogueStage.Settlement:
          enter(state, EpilogueStage.TruthReview, TRUTH_REVIEW_MS, deadline);
          break;
        default:
          enter(state, EpilogueStage.Echo, null, deadline);
          break;
      }
    }
  }
}

function handleSubmitOption(
  state: AuthoritativeGameState,
  role: Role,
  child: ChildTruth | undefined,
  optionSelf: boolean,
): IntentResult {
  if (role !== Role.Child) {
    return reject('只有孩子可以提交志愿草稿。');
  }
  if (state.volunteerDraftSelf !== null) {
    return reject('本局志愿草稿已提交，不能重复提交。');
  }
  if (child === undefined) {
    return reject('该孩子真值不存在。');
  }
  state.requestedSelf = optionSelf;
  state.volunteerDraftSelf = optionSelf && child.self > 0;
  state.touch();
  return ok();
}

function handleForceLock(state: AuthoritativeGameState, role: Role, family: number): IntentResult {
  if (role !== Role.Parent) {
    return reject('只有家长可以发动强改锁死志愿。');
  }
  if (state.volunteerForceLocked) {
    return reject('强改锁死已经发动过。');
  }
  if (state.volunteerDraftSelf !== true) {
    return reject('孩子尚未提交自主志愿，无法强改锁死。');
  }
  const child = state.findFamilyMember(family, Role.Child)?.child;
  if (child === undefined) {
    return reject('该家长所属家庭没有孩子。');
  }
  child.trauma = Math.min(10, Math.max(0, child.trauma + 2));
  child.trustP = Math.min(100, Math.max(0, child.trustP - 30));
  child.self = Math.min(100, Math.max(0, child.self - 20));
  child.san = Math.max(1, child.san - 15);
  state.volunteerForceLocked = true;
  state.touch();
  return ok();
}

function handleEndorse(
  state: AuthoritativeGameState,
  role: Role,
  teacher: TeacherTruth | undefined,
  respectStudent: boolean,
): IntentResult {
  if (role !== Role.Teacher) {
    return reject('只有老师可以背书志愿建议。');
  }
  if (state.teacherEndorsedRespect !== null) {
    return reject('本局背书已经打出，不能重复选择。');
  }
  if (teacher === undefined) {
    return reject('该老师真值不存在。');
  }
  if (respectStudent) {
    if (teacher.idealT < RULES.teacher.endorseRespectIdealAt) {
      return reject(`IDEAL_T 低于 ${RULES.teacher.endorseRespectIdealAt}，无法打出《尊重学生志向背书》。`);
    }
  } else {
    teacher.kpiT = Math.min(100, Math.max(0, teacher.kpiT + RULES.teacher.endorseRateKpiGain));
  }
  state.teacherEndorsedRespect = respectStudent;
  state.touch();
  return ok();
}

function settle(state: AuthoritativeGameState, resolver: IEpilogueResolver): void {
  const outcome = buildOutcome(state);
  const verdict = resolver.resolve(state, outcome);
  state.volunteer = outcome;
  if (verdict === null) {
    return;
  }
  state.verdict = verdict;
  state.endingId = verdict.endingId;
  state.echoCardIds = [
    EchoCardPicker.pick(EchoCardSubject.Child, verdict.endingId, state),
    EchoCardPicker.pick(EchoCardSubject.Parent, verdict.endingId, state),
    EchoCardPicker.pick(EchoCardSubject.Teacher, verdict.endingId, state),
  ];
}

function buildOutcome(state: AuthoritativeGameState): VolunteerOutcome {
  if (state.earlyCollapse) {
    return { earlyCollapse: true, optionSelfSubmitted: false, parentForceLocked: state.volunteerForceLocked };
  }
  if (state.volunteerForceLocked) {
    return { earlyCollapse: false, optionSelfSubmitted: false, parentForceLocked: true };
  }
  const family = state.primaryFamily;
  const child = state.findFamilyMember(family, Role.Child)?.child;
  const parent = state.findFamilyMember(family, Role.Parent)?.parent;
  if (state.volunteerDraftSelf !== true || child === undefined || parent === undefined) {
    return { earlyCollapse: false, optionSelfSubmitted: false, parentForceLocked: false };
  }
  const threshold = state.teacherEndorsedRespect === true ? ENDORSED_LET_GO_THRESHOLD : DEFAULT_LET_GO_THRESHOLD;
  const letGo = child.trustP >= threshold && parent.empP >= threshold;
  return { earlyCollapse: false, optionSelfSubmitted: letGo, parentForceLocked: false };
}

function enter(state: AuthoritativeGameState, stage: EpilogueStage, durationMs: number | null, startedAtMs: number): void {
  state.epilogueStage = stage;
  state.phaseDeadlineMs = durationMs === null ? null : startedAtMs + durationMs;
  state.clearReady();
  state.touch();
}

/** 回响卡的适用主体。 */
export enum EchoCardSubject {
  Child = 0,
  Parent = 1,
  Teacher = 2,
}

/** 十年后代际回响卡片：每个主体各抽 1 张。 */
export class EchoCardPicker {
  static pick(subject: EchoCardSubject, ending: EndingId, state: AuthoritativeGameState): string {
    const family = state.primaryFamily;
    const child = state.findFamilyMember(family, Role.Child)?.child;
    const parent = state.findFamilyMember(family, Role.Parent)?.parent;
    const teacher = state.getTeacher().teacher;
    const verdicts = state.verdict?.verdicts;

    switch (subject) {
      case EchoCardSubject.Child:
        return pickChild(ending, child, verdicts);
      case EchoCardSubject.Parent:
        return pickParent(ending, parent);
      default:
        return pickTeacher(ending, child, teacher, verdicts);
    }
  }
}

function pickChild(ending: EndingId, child: ChildTruth | undefined, verdicts: EndingVerdicts | undefined): string {
  const trauma = child?.trauma ?? 0;
  const self = child?.self ?? 0;
  if (ending === EndingId.END_6A || ending === EndingId.END_6B || (trauma >= 4 && self <= 35)) {
    return 'ECHO-K01';
  }
  return verdicts?.winChild === true ? 'ECHO-K03' : 'ECHO-K02';
}

function pickParent(ending: EndingId, parent: ParentTruth | undefined): string {
  const emp = parent?.empP ?? 0;
  if ((ending === EndingId.END_1 || ending === EndingId.END_7) && emp >= RULES.winConditions.parentTrack2EmpAt) {
    return 'ECHO-P03';
  }
  return ending === EndingId.END_4 ||
    ending === EndingId.END_5A ||
    ending === EndingId.END_5B ||
    ending === EndingId.END_6A ||
    ending === EndingId.END_6B
    ? 'ECHO-P02'
    : 'ECHO-P01';
}

function pickTeacher(
  ending: EndingId,
  child: ChildTruth | undefined,
  teacher: TeacherTruth | undefined,
  verdicts: EndingVerdicts | undefined,
): string {
  if (ending === EndingId.END_5A || ending === EndingId.END_6A || (teacher?.idealT ?? 0) <= RULES.teacher.idealLowAt) {
    return 'ECHO-T01';
  }
  if (ending === EndingId.END_1 || ending === EndingId.END_8 || (verdicts?.winTeacher === true && (child?.trustT ?? 0) >= 70)) {
    return 'ECHO-T03';
  }
  return verdicts?.winTeacher === false ? 'ECHO-T02' : 'ECHO-T01';
}
