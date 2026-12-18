import {
  EndingId,
  EndingSpectrum,
  NodeId,
  ParentWinTrack,
  Role,
  WinCombination,
} from '../contracts';
import type { EndingVerdict } from '../endings/endings';
import type { BiasLevel } from './filterEngine';

/** 阶段 3 对其余玩家广播的极简布尔锁定信号。 */
export interface SecretLockSignal {
  role: Role;
  isLocked: boolean;
  playerId: number | null;
  family: string | null;
}

export interface SchoolReport {
  round: NodeId;
  score: string;
  rank: number;
  previousRank?: number;
  peerRank: number;
  comment: string;
}

export interface PersonalMemory {
  round: NodeId;
  option?: string;
  speech?: string;
  action?: string;
  actions?: string[];
  incidents: string[];
  changes: string[];
}

export interface ProjectedViewBase {
  reports?: SchoolReport[];
  memories?: PersonalMemory[];
  messages?: { round: NodeId; sender: Role; text: string; private: boolean; distortion: number; changes?: string[] }[];
  admission?: {
    absent: boolean;
    score: number;
    submitted: boolean;
    canOverride: boolean;
    receipt: string;
  };
  /** 当前节点。 */
  round: NodeId;
  /** 当前阶段名。 */
  phase: string;
  /** 本视图所属的玩家编号。 */
  playerId: number;
  /** 生成本视图时的状态版本。 */
  revision: number;
  /** 距阶段截止的剩余秒数；无截止时为 null。 */
  phaseEndsInSeconds: number | null;
  /** 本视角当前的认知滤镜等级。 */
  biasLevel: BiasLevel;
  /** 本玩家在当前阶段是否已就绪。 */
  isReady: boolean;
  /** 阶段 3 其余玩家的锁定信号。 */
  lockSignals: SecretLockSignal[] | null;
  /** R13 终章双层结算视图。 */
  epilogueSettlement: EndingVerdict | null;
}

export interface ParentSelfState {
  FUND_K: number;
  ANX_P: number;
  EMP_P: number;
  EXT_P: number;
  visualStage: number;
  distortionWeight: number;
}

export interface ChildObservedByParent {
  ACA_Range?: string | null;
  RANK?: number | null;
  behaviorTag?: string | null;
  doorState?: string | null;
}

export interface TeacherObservedByParent {
  publicNotice?: string | null;
  wechatUnreadCount?: number | null;
}

export interface ParentView extends ProjectedViewBase {
  role: 'Parent';
  selfState: ParentSelfState;
  childObserved?: ChildObservedByParent | null;
  teacherObserved?: TeacherObservedByParent | null;
}

export interface ChildSelfState {
  SAN: number;
  SELF: number;
  STA: number;
  MAX_AP: number;
  TRUST_P: number;
  TRUST_T: number;
  TRAUMA: number;
  ACA_Range?: string | null;
  RANK?: number | null;
  ACA_FeelTag?: string | null;
  visualStage: number;
  distortionWeight: number;
}

export interface ParentObservedByChild {
  perceivedTone?: string | null;
  doorKnockWarning?: boolean;
}

export interface TeacherObservedByChild {
  attentionFeelTag?: string | null;
}

export interface TopFiveBoardEntry {
  name: string;
  RANK: number;
  ACA_Range?: string | null;
}

export interface SecretDrawerView {
  items: string[];
}

export interface ChildView extends ProjectedViewBase {
  role: 'Child';
  selfState: ChildSelfState;
  parentObserved?: ParentObservedByChild | null;
  teacherObserved?: TeacherObservedByChild | null;
  topFiveBoard?: TopFiveBoardEntry[] | null;
  secretDrawer?: SecretDrawerView | null;
}

export interface TeacherSelfState {
  KPI_T: number;
  BURNOUT_T: number;
  IDEAL_T: number;
  ATTN_T: number;
  visualStage: number;
  distortionWeight: number;
}

export interface RosterEntry {
  ACA: number;
  RANK: number;
}

export interface ProtagonistRosterEntry {
  family?: string | null;
  ACA: number;
  RANK: number;
  trend?: number | null;
  teacherFilterTag?: string | null;
}

export interface ClassRosterView {
  linSiyuan?: RosterEntry | null;
  protagonist?: ProtagonistRosterEntry | null;
  protagonists?: ProtagonistRosterEntry[] | null;
}

export interface TeacherView extends ProjectedViewBase {
  role: 'Teacher';
  selfState: TeacherSelfState;
  classRoster?: ClassRosterView | null;
}

export type ProjectedView = ParentView | ChildView | TeacherView;

/** 线协议版本（对齐 GameProtocol.Json：枚举输出成员名、null 字段物理不输出）。 */
export function toWireView(view: ProjectedView): unknown {
  const base: Record<string, unknown> = {
    role: view.role,
    round: NodeId[view.round],
    phase: view.phase,
    playerId: view.playerId,
    revision: view.revision,
    phaseEndsInSeconds: view.phaseEndsInSeconds,
    biasLevel: biasLevelName(view.biasLevel),
    isReady: view.isReady,
    lockSignals:
      view.lockSignals === null
        ? null
        : view.lockSignals.map((signal) => ({
            role: Role[signal.role],
            isLocked: signal.isLocked,
            playerId: signal.playerId,
            family: signal.family,
          })),
    epilogueSettlement: view.epilogueSettlement === null ? null : wireVerdict(view.epilogueSettlement),
    selfState: view.selfState,
    reports: view.reports,
    memories: view.memories,
    messages: view.messages,
    admission: view.admission,
  };

  if (view.role === 'Parent') {
    base.childObserved = view.childObserved ?? null;
    base.teacherObserved = view.teacherObserved ?? null;
  } else if (view.role === 'Child') {
    base.parentObserved = view.parentObserved ?? null;
    base.teacherObserved = view.teacherObserved ?? null;
    base.topFiveBoard = view.topFiveBoard ?? null;
    base.secretDrawer = view.secretDrawer ?? null;
  } else {
    base.classRoster = view.classRoster ?? null;
  }

  return stripNulls(base);
}

function biasLevelName(level: BiasLevel): string {
  if (level === 1) {
    return 'Light';
  }
  if (level === 2) {
    return 'Moderate';
  }
  return 'Severe';
}

function wireVerdict(verdict: EndingVerdict): Record<string, unknown> {
  return {
    round: NodeId[verdict.round],
    phase: verdict.phase,
    scoreGaokao: verdict.scoreGaokao,
    verdicts: {
      WIN_C: verdict.verdicts.winChild,
      WIN_P: verdict.verdicts.winParent,
      parentWinTrack: ParentWinTrack[verdict.verdicts.parentWinTrack],
      WIN_T: verdict.verdicts.winTeacher,
    },
    winCombination: WinCombination[verdict.winCombination],
    endingSpectrum: EndingSpectrum[verdict.endingSpectrum],
    endingId: EndingId[verdict.endingId],
    truthTimelineUnlocked: verdict.truthTimelineUnlocked,
  };
}

/** 递归剥离 null/undefined 对象字段；数组保持。 */
function stripNulls(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stripNulls);
  }
  if (value !== null && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if (item === null || item === undefined) {
        continue;
      }
      result[key] = stripNulls(item);
    }
    return result;
  }
  return value;
}
