import { Dec } from '../numerics/decimalMath';
import type Decimal from 'decimal.js';

/** 三方阵营。数值与 src/GameCore/Contracts/Role.cs 保持一致。 */
export enum Role {
  Parent = 0,
  Child = 1,
  Teacher = 2,
}

/** 家庭编号：3 人局只有 A。 */
export const FAMILY_NONE = 0;
export const FAMILY_A = 1;
export const FAMILY_B = 2;

export function familyName(family: number): string {
  return family === 0 ? '-' : String.fromCharCode(65 + family - 1);
}

/** 对局模式。 */
export enum MatchMode {
  Standard3 = 3,
  Extended5 = 5,
}

/** 指标归属域。 */
export enum StatDomain {
  Common = 0,
  Child = 1,
  Parent = 2,
  Teacher = 3,
}

/** 17 项指标代号，成员名即协议字段代号。 */
export enum StatCode {
  ACA = 0,
  RANK = 1,
  MOD = 2,
  SAN = 3,
  SELF = 4,
  STA = 5,
  TRUST_P = 6,
  TRUST_T = 7,
  TRAUMA = 8,
  FUND = 9,
  ANX_P = 10,
  EMP_P = 11,
  EXT_P = 12,
  KPI_T = 13,
  BURNOUT_T = 14,
  IDEAL_T = 15,
  ATTN_T = 16,
}

export interface StatDefinition {
  code: StatCode;
  domain: StatDomain;
  chineseName: string;
  initialValue: Decimal | null;
  min: Decimal | null;
  max: Decimal | null;
  unit: string;
}

function definition(
  code: StatCode,
  domain: StatDomain,
  chineseName: string,
  initialValue: number | null,
  min: number | null,
  max: number | null,
  unit: string,
): StatDefinition {
  return {
    code,
    domain,
    chineseName,
    initialValue: initialValue === null ? null : new Dec(initialValue),
    min: min === null ? null : new Dec(min),
    max: max === null ? null : new Dec(max),
    unit,
  };
}

const ALL_STATS: readonly StatDefinition[] = [
  definition(StatCode.ACA, StatDomain.Common, '学业实力', 460, 0, 750, '分'),
  definition(StatCode.RANK, StatDomain.Common, '班级排名', null, 1, 50, '名'),
  definition(StatCode.MOD, StatDomain.Common, '考试发挥修正', 0, -50, 30, '分'),
  definition(StatCode.SAN, StatDomain.Child, '心理防线', 80, 0, 100, ''),
  definition(StatCode.SELF, StatDomain.Child, '自我认同', 55, 0, 100, ''),
  definition(StatCode.STA, StatDomain.Child, '精力值', 80, 0, 100, ''),
  definition(StatCode.TRUST_P, StatDomain.Child, '亲子信任', 60, 0, 100, ''),
  definition(StatCode.TRUST_T, StatDomain.Child, '师生信任', 50, 0, 100, ''),
  definition(StatCode.TRAUMA, StatDomain.Child, '创伤烙印', 0, 0, 10, '层'),
  definition(StatCode.FUND, StatDomain.Parent, '家庭资金', 40, null, null, 'K'),
  definition(StatCode.ANX_P, StatDomain.Parent, '社会体面/攀比焦虑', 40, 0, 100, ''),
  definition(StatCode.EMP_P, StatDomain.Parent, '愧疚与共情', 35, 0, 100, ''),
  definition(StatCode.EXT_P, StatDomain.Parent, '外部生存压力', 40, 0, 100, ''),
  definition(StatCode.KPI_T, StatDomain.Teacher, '教学绩效', 55, 0, 100, ''),
  definition(StatCode.BURNOUT_T, StatDomain.Teacher, '职业倦怠/外部压迫', 35, 0, 100, ''),
  definition(StatCode.IDEAL_T, StatDomain.Teacher, '教育初心', 55, 0, 100, ''),
  definition(StatCode.ATTN_T, StatDomain.Teacher, '关注配额', 3, 0, 3, 'AP'),
];

export const STATS = {
  coreAttributeCount: 16,
  mechanismIndicatorCount: 1,
  totalCount: 17,
  acaInitialMin: new Dec(420),
  acaInitialMax: new Dec(500),
  all: ALL_STATS,

  get(code: StatCode): StatDefinition {
    const found = ALL_STATS[code];
    if (found === undefined) {
      throw new Error(`未定义的指标代号：${code}`);
    }
    return found;
  },

  clamp(code: StatCode, value: Decimal.Value): Decimal {
    const definitionValue = STATS.get(code);
    let result = new Dec(value);
    if (definitionValue.min !== null && result.lessThan(definitionValue.min)) {
      result = definitionValue.min;
    }
    if (definitionValue.max !== null && result.greaterThan(definitionValue.max)) {
      result = definitionValue.max;
    }
    return result;
  },

  ofDomain(domain: StatDomain): StatCode[] {
    return ALL_STATS.filter((item) => item.domain === domain).map((item) => item.code);
  },
};

/** 14 个时间节点。 */
export enum NodeId {
  R0 = 0,
  R1 = 1,
  R2 = 2,
  R3 = 3,
  R4 = 4,
  R5 = 5,
  R6 = 6,
  R7 = 7,
  R8 = 8,
  R9 = 9,
  R10 = 10,
  R11 = 11,
  R12 = 12,
  R13 = 13,
}

/** 幕次。 */
export enum Act {
  Prologue = 0,
  SeniorOne = 1,
  SeniorTwo = 2,
  SeniorThree = 3,
  Epilogue = 4,
}

const NODE_NAMES: Record<NodeId, string> = {
  [NodeId.R0]: '序幕·原生烙印建卡',
  [NodeId.R1]: '高一上期中',
  [NodeId.R2]: '高一上期末',
  [NodeId.R3]: '高一下分科/选科',
  [NodeId.R4]: '高一下期末（第一次家长会风暴）',
  [NodeId.R5]: '高二上期中',
  [NodeId.R6]: '高二上期末',
  [NodeId.R7]: '高二下期中',
  [NodeId.R8]: '高二下期末',
  [NodeId.R9]: '高三上期中',
  [NodeId.R10]: '高三一模',
  [NodeId.R11]: '高三二模',
  [NodeId.R12]: '高三三模',
  [NodeId.R13]: '终章·高考放榜与志愿博弈',
};

const ACT_NAMES: Record<Act, string> = {
  [Act.Prologue]: '序幕',
  [Act.SeniorOne]: '第一幕·高一',
  [Act.SeniorTwo]: '第二幕·高二',
  [Act.SeniorThree]: '第三幕·高三',
  [Act.Epilogue]: '终章',
};

export const TIMELINE = {
  nodeCount: 14,
  roundCount: 12,

  get rounds(): NodeId[] {
    return ALL_NODES.filter((node) => runsTurnPhases(node));
  },

  standardName(node: NodeId): string {
    return NODE_NAMES[node];
  },

  act(node: NodeId): Act {
    if (node === NodeId.R0) {
      return Act.Prologue;
    }
    if (node >= NodeId.R1 && node <= NodeId.R4) {
      return Act.SeniorOne;
    }
    if (node >= NodeId.R5 && node <= NodeId.R8) {
      return Act.SeniorTwo;
    }
    if (node >= NodeId.R9 && node <= NodeId.R12) {
      return Act.SeniorThree;
    }
    return Act.Epilogue;
  },

  actName(act: Act): string {
    return ACT_NAMES[act];
  },
};

export const ALL_NODES: readonly NodeId[] = [
  NodeId.R0,
  NodeId.R1,
  NodeId.R2,
  NodeId.R3,
  NodeId.R4,
  NodeId.R5,
  NodeId.R6,
  NodeId.R7,
  NodeId.R8,
  NodeId.R9,
  NodeId.R10,
  NodeId.R11,
  NodeId.R12,
  NodeId.R13,
];

export function runsTurnPhases(node: NodeId): boolean {
  return node >= NodeId.R1 && node <= NodeId.R12;
}

/** 单回合 6 阶段。 */
export enum TurnPhase {
  System = 1,
  Communication = 2,
  SecretAction = 3,
  RevealAndResolution = 4,
  ExamAndRanking = 5,
  Aftermath = 6,
}

/** R13 终章子阶段。 */
export enum EpilogueStage {
  ScoreReveal = 1,
  VolunteerLockIn = 2,
  Settlement = 3,
  TruthReview = 4,
  Echo = 5,
}

export const EPILOGUE_STAGE_COUNT = 5;

export function epilogueStageWireName(stage: EpilogueStage): string {
  if (stage === EpilogueStage.Settlement) {
    return 'Epilogue_Settlement';
  }
  if (stage === EpilogueStage.TruthReview) {
    return 'R13_Epilogue_Review';
  }
  return EpilogueStage[stage];
}

/** 单阶段契约参数。 */
export interface PhaseRule {
  phase: TurnPhase;
  chineseName: string;
  englishName: string;
  defaultMaxSeconds: number;
  hardCapSeconds: number;
  isAutoPlayback: boolean;
  timeoutSeconds: number;
}

function phaseRule(
  phase: TurnPhase,
  chineseName: string,
  englishName: string,
  defaultMaxSeconds: number,
  hardCapSeconds: number,
  isAutoPlayback: boolean,
): PhaseRule {
  return {
    phase,
    chineseName,
    englishName,
    defaultMaxSeconds,
    hardCapSeconds,
    isAutoPlayback,
    timeoutSeconds: Math.min(defaultMaxSeconds, hardCapSeconds),
  };
}

const ALL_PHASE_RULES: readonly PhaseRule[] = [
  phaseRule(TurnPhase.System, '通报与外部压迫', 'System Phase', 20, 20, false),
  phaseRule(TurnPhase.Communication, '双轨沟通与试探', 'Communication Phase', 90, 90, false),
  phaseRule(TurnPhase.SecretAction, '暗置规划', 'Secret Action Phase', 60, 60, false),
  phaseRule(TurnPhase.RevealAndResolution, '明置翻牌与冲突结算', 'Reveal & Resolution Phase', 15, 15, true),
  phaseRule(TurnPhase.ExamAndRanking, '学业/大考结算', 'Exam & Ranking Phase', 20, 20, false),
  phaseRule(TurnPhase.Aftermath, '余韵与认知滤镜更新', 'Aftermath Phase', 20, 20, false),
];

const SYSTEM_BRANCH_NODES: ReadonlySet<NodeId> = new Set([NodeId.R3, NodeId.R7, NodeId.R10]);

export const PHASE_RULES = {
  phaseCount: 6,
  systemAntiMisclickLockSeconds: 3,
  systemBranchNodeSeconds: 30,
  r4CommunicationSeconds: 120,
  confrontationQteSeconds: 10,
  revealConflictMaxSeconds: 30,
  all: ALL_PHASE_RULES,
  systemBranchNodes: SYSTEM_BRANCH_NODES,

  isSystemBranchNode(node: NodeId): boolean {
    return SYSTEM_BRANCH_NODES.has(node);
  },

  get(phase: TurnPhase): PhaseRule {
    const found = ALL_PHASE_RULES[phase - 1];
    if (found === undefined) {
      throw new Error(`未定义的阶段：${phase}`);
    }
    return found;
  },

  next(phase: TurnPhase): TurnPhase | null {
    return phase === TurnPhase.Aftermath ? null : ((phase + 1) as TurnPhase);
  },

  /** 返回该节点该阶段的有效超时秒数（D-01 裁定）。 */
  getTimeoutSeconds(node: NodeId, phase: TurnPhase): number {
    if (phase === TurnPhase.System && SYSTEM_BRANCH_NODES.has(node)) {
      return 30;
    }
    if (node === NodeId.R4 && phase === TurnPhase.Communication) {
      return 120;
    }
    return PHASE_RULES.get(phase).timeoutSeconds;
  },
};

/** 沟通轨道。 */
export enum Channel {
  TrackA = 0,
  TrackB = 1,
  TrackC = 2,
  TrackAExt = 3,
  TrackBDual = 4,
  TrackCPeer = 5,
  TrackAHome = 6,
}

const CHANNEL_NAMES: Record<Channel, string> = {
  [Channel.TrackA]: '客厅餐桌 / 家长会公屏',
  [Channel.TrackB]: '家校微信私聊',
  [Channel.TrackC]: '孩子暗箱层',
  [Channel.TrackAExt]: '五人班级微信家长群',
  [Channel.TrackBDual]: '家校双线私聊',
  [Channel.TrackCPeer]: '同桌传纸条 / 课间私聊',
  [Channel.TrackAHome]: '独立家庭客厅公屏',
};

export const CHANNELS = {
  standard: [Channel.TrackA, Channel.TrackB, Channel.TrackC] as readonly Channel[],
  extended: [Channel.TrackAHome, Channel.TrackAExt, Channel.TrackBDual, Channel.TrackCPeer] as readonly Channel[],

  chineseName(channel: Channel): string {
    return CHANNEL_NAMES[channel];
  },
};

/** 外层 8 大阵营胜负归属。 */
export enum WinCombination {
  Comb1_AllWin = 1,
  Comb2_AllLose = 2,
  Comb3_ChildOnly = 3,
  Comb4_ParentOnly = 4,
  Comb5_TeacherOnly = 5,
  Comb6_ParentTeacher = 6,
  Comb7_ChildParent = 7,
  Comb8_ChildTeacher = 8,
}

/** 内层四大光谱。 */
export enum EndingSpectrum {
  S = 0,
  A = 1,
  B = 2,
  C = 3,
}

/** 家长胜利双轨。 */
export enum ParentWinTrack {
  None = 0,
  P1_PrestigeScore = 1,
  P2_FamilyAwakening = 2,
}

/** 12 个标准结局。 */
export enum EndingId {
  END_1 = 1,
  END_2A = 2,
  END_2B = 3,
  END_2C = 4,
  END_3 = 5,
  END_4 = 6,
  END_5A = 7,
  END_5B = 8,
  END_6A = 9,
  END_6B = 10,
  END_7 = 11,
  END_8 = 12,
}

export interface EndingDefinition {
  id: EndingId;
  winCombination: WinCombination;
  spectrum: EndingSpectrum;
  title: string;
}

const ALL_ENDINGS: readonly EndingDefinition[] = [
  { id: EndingId.END_1, winCombination: WinCombination.Comb1_AllWin, spectrum: EndingSpectrum.S, title: '不完美的和解' },
  { id: EndingId.END_2A, winCombination: WinCombination.Comb2_AllLose, spectrum: EndingSpectrum.C, title: '失语的房间' },
  { id: EndingId.END_2B, winCombination: WinCombination.Comb2_AllLose, spectrum: EndingSpectrum.C, title: '碎裂的账单' },
  { id: EndingId.END_2C, winCombination: WinCombination.Comb2_AllLose, spectrum: EndingSpectrum.C, title: '失控的拉锯' },
  { id: EndingId.END_3, winCombination: WinCombination.Comb3_ChildOnly, spectrum: EndingSpectrum.B, title: '迟来的道歉' },
  { id: EndingId.END_4, winCombination: WinCombination.Comb4_ParentOnly, spectrum: EndingSpectrum.A, title: '高分陌生人' },
  { id: EndingId.END_5A, winCombination: WinCombination.Comb5_TeacherOnly, spectrum: EndingSpectrum.A, title: '金牌班主任的勋章' },
  { id: EndingId.END_5B, winCombination: WinCombination.Comb5_TeacherOnly, spectrum: EndingSpectrum.B, title: '体面的失职' },
  { id: EndingId.END_6A, winCombination: WinCombination.Comb6_ParentTeacher, spectrum: EndingSpectrum.A, title: '清北空壳' },
  { id: EndingId.END_6B, winCombination: WinCombination.Comb6_ParentTeacher, spectrum: EndingSpectrum.B, title: '另一种轮回' },
  { id: EndingId.END_7, winCombination: WinCombination.Comb7_ChildParent, spectrum: EndingSpectrum.B, title: '被调离的理想主义者' },
  { id: EndingId.END_8, winCombination: WinCombination.Comb8_ChildTeacher, spectrum: EndingSpectrum.S, title: '破窗' },
];

export const ENDING_CATALOG = {
  winCombinationCount: 8,
  endingCount: 12,
  all: ALL_ENDINGS,

  get(id: EndingId): EndingDefinition {
    const found = ALL_ENDINGS[id - 1];
    if (found === undefined) {
      throw new Error(`未定义的结局：${id}`);
    }
    return found;
  },

  toWinCombination(winChild: boolean, winParent: boolean, winTeacher: boolean): WinCombination {
    if (winChild && winParent && winTeacher) {
      return WinCombination.Comb1_AllWin;
    }
    if (!winChild && !winParent && !winTeacher) {
      return WinCombination.Comb2_AllLose;
    }
    if (winChild && !winParent && !winTeacher) {
      return WinCombination.Comb3_ChildOnly;
    }
    if (!winChild && winParent && !winTeacher) {
      return WinCombination.Comb4_ParentOnly;
    }
    if (!winChild && !winParent && winTeacher) {
      return WinCombination.Comb5_TeacherOnly;
    }
    if (!winChild && winParent && winTeacher) {
      return WinCombination.Comb6_ParentTeacher;
    }
    if (winChild && winParent && !winTeacher) {
      return WinCombination.Comb7_ChildParent;
    }
    return WinCombination.Comb8_ChildTeacher;
  },
};

/** 契约级硬性阈值。 */
export const RULES = {
  scoreLines: { firstTier: 560, c985: 635, top2: 685 },
  actionPoints: { base: 3, childExhausted: 2, childExhaustedBelow: 30, teacherClassReserve: 1 },
  child: {
    sanTenseBelow: 65,
    sanNumbBelow: 50,
    sanAphasiaBelow: 25,
    sanCollapse: 0,
    selfHollow: 0,
    trustHighAt: 65,
    trustParentTenseBelow: 55,
    trustTeacherTenseBelow: 45,
    trustLowBelow: 30,
    trustParentModerateBelow: 45,
    trustTeacherModerateBelow: 40,
    traumaTenseAt: 2,
  },
  parent: {
    salaryBaselineK: 10,
    salaryMinK: 8,
    salaryMaxK: 12,
    fundDebtBelow: 0,
    anxTenseAt: 45,
    anxModerateAt: 60,
    anxExtSevereAt: 70,
    anxNumbEmpAt: 75,
    anxSevereAt: 80,
    empSevereAt: 15,
    empLowBelow: 25,
    empBufferAt: 55,
    extConvertAbove: 50,
    extTenseAt: 60,
    extSqueezeAt: 80,
  },
  teacher: {
    kpiWinAt: 65,
    kpiHighPerfAt: 85,
    burnoutTenseAt: 45,
    burnoutModerateAt: 60,
    burnoutSevereAt: 80,
    burnoutErodeIdealAt: 70,
    burnoutDragKpiAt: 75,
    idealTenseBelow: 40,
    idealLowAt: 25,
    kpiRedlineWarningTurns: 2,
    endorseRespectIdealAt: 50,
    endorseRateKpiGain: 4,
  },
  winConditions: {
    childWinSanAt: 45,
    childWinSelfAt: 55,
    childWinTraumaMax: 4,
    parentTrack2TrustAt: 60,
    parentTrack2EmpAt: 60,
    rankAnxTriggerAbove: 15,
    rankKpiDragAbove: 25,
    hollowSelfAt: 15,
    hollowTraumaAt: 5,
  },
};

/** 校方 KPI 红线：高一 45 → 高二 55 → 高三 65。 */
export function kpiRedline(node: NodeId): number {
  if (node >= NodeId.R9 && node <= NodeId.R12) {
    return 65;
  }
  if (node >= NodeId.R5 && node <= NodeId.R8) {
    return 55;
  }
  return 45;
}

/** 四级可见性。 */
export enum Visibility {
  Transparent = 0,
  BlurredTagged = 1,
  Delayed = 2,
  Blackbox = 3,
}

const VISIBILITY_TABLE: readonly (readonly Visibility[])[] = [
  [Visibility.BlurredTagged, Visibility.BlurredTagged, Visibility.Transparent],
  [Visibility.Delayed, Visibility.Delayed, Visibility.Transparent],
  [Visibility.Blackbox, Visibility.BlurredTagged, Visibility.Blackbox],
  [Visibility.BlurredTagged, Visibility.Transparent, Visibility.BlurredTagged],
  [Visibility.Blackbox, Visibility.Transparent, Visibility.Blackbox],
  [Visibility.BlurredTagged, Visibility.Transparent, Visibility.BlurredTagged],
  [Visibility.BlurredTagged, Visibility.Transparent, Visibility.BlurredTagged],
  [Visibility.BlurredTagged, Visibility.Transparent, Visibility.BlurredTagged],
  [Visibility.Blackbox, Visibility.Transparent, Visibility.Blackbox],
  [Visibility.Transparent, Visibility.Blackbox, Visibility.Blackbox],
  [Visibility.Transparent, Visibility.BlurredTagged, Visibility.BlurredTagged],
  [Visibility.Transparent, Visibility.BlurredTagged, Visibility.BlurredTagged],
  [Visibility.Transparent, Visibility.Blackbox, Visibility.Blackbox],
  [Visibility.Blackbox, Visibility.Blackbox, Visibility.Transparent],
  [Visibility.Blackbox, Visibility.Blackbox, Visibility.Transparent],
  [Visibility.Blackbox, Visibility.Blackbox, Visibility.Transparent],
  [Visibility.Blackbox, Visibility.BlurredTagged, Visibility.Transparent],
];

export const VISION_MATRIX = {
  get(stat: StatCode, viewer: Role): Visibility {
    const row = VISIBILITY_TABLE[stat];
    const cell = row?.[viewer];
    if (cell === undefined) {
      throw new Error(`视野矩阵缺项：${stat}/${viewer}`);
    }
    return cell;
  },

  isBlackbox(stat: StatCode, viewer: Role): boolean {
    return VISION_MATRIX.get(stat, viewer) === Visibility.Blackbox;
  },

  blackboxedFor(viewer: Role): StatCode[] {
    return STATS.all.filter((item) => VISION_MATRIX.isBlackbox(item.code, viewer)).map((item) => item.code);
  },
};

/** 数值条件比较符。 */
export enum CompareOp {
  Gte = 0,
  Lte = 1,
  Gt = 2,
  Lt = 3,
  Eq = 4,
}
