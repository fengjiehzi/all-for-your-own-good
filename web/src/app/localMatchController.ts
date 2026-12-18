import { GameAuthority } from '../core/authority/gameAuthority';
import { createStandard3, type MatchSetup } from '../core/state/matchSetup';
import { GameConfig } from '../core/config/gameConfig';
import { EpilogueStage, NodeId, Role, StatCode, TurnPhase } from '../core/contracts';
import type { PlayerIntent, IntentResult } from '../core/authority/types';
import { Dec } from '../core/numerics/decimalMath';
import { reportFor } from '../core/projection/schoolLife';
import type { ProjectedView } from '../core/projection/projectedViews';
import type { TruthSnapshot } from '../core/state/truthSnapshot';
import { chooseAiIntents, chooseVolunteerIntents } from './aiPolicy';
import { StoryCompanion } from '../drama/storyCompanion';
import { roleName } from '../drama/dramaModels';
import type { TimerMode } from './appSettings';
import {
  loadAutosave,
  recordEnding,
  writeAutosave,
  type ChallengeGrade,
  type ExperienceMode,
  type IntentLogEntry,
  type PlayMode,
  type SaveData,
} from './saveStorage';

/** 单次场景挑战检定记录（供手机日程与状态档案读取）。 */
export interface ChallengeRecord {
  round: NodeId;
  challengeId: string;
  grade: ChallengeGrade;
  summary: string;
  deltas: Array<{ code: StatCode; delta: number }>;
}

export interface MatchOptions {
  playMode: PlayMode;
  /** 真人控制的阵营；其余席位由 AI 补位。 */
  humanRoles: Role[];
  seed: number;
  parentArchetype: string;
  childArchetype: string;
  teacherArchetype: string;
  timerMode: TimerMode;
  /** 游玩入口；缺省按 'workbench'（原工作台）处理。 */
  experienceMode?: ExperienceMode;
}

export type ControllerStatus = 'lobby' | 'playing' | 'ended';

/** 真相时间轴中的家长一行（纯数值，不含权威状态引用）。 */
export interface ParentTruthRowView {
  fundK: number;
  anxP: number;
  empP: number;
  extP: number;
}

/** 真相时间轴中的孩子一行。 */
export interface ChildTruthRowView {
  aca: number;
  rank: number | null;
  san: number;
  self: number;
  trustP: number;
  trustT: number;
  trauma: number;
}

/** 真相时间轴中的班主任一行。 */
export interface TeacherTruthRowView {
  kpiT: number;
  burnoutT: number;
  idealT: number;
  attnT: number;
}

/** 单个回合结束时的三方真值快照。 */
export interface TruthTimelineRowView {
  experiences: { role: Role; option?: string; event: string; speech: string; action: string }[];
  conflicts: string[];
  score?: string;
  node: NodeId;
  phase: TurnPhase | null;
  gameTimeMs: number;
  parent: ParentTruthRowView | null;
  child: ChildTruthRowView | null;
  teacher: TeacherTruthRowView | null;
}

/** R13 真相复盘解锁后的完整时间轴。 */
export interface TruthRevealPayloadView {
  rows: TruthTimelineRowView[];
  echoIds: string[];
  admission: { role: Role; text: string }[];
  outcome: string;
  absent: boolean;
}

export interface MatchSnapshot {
  status: ControllerStatus;
  view: ProjectedView;
  activePlayerId: number;
  humanPlayerIds: number[];
  aiPlayerIds: number[];
  players: { id: number; role: Role }[];
  playMode: PlayMode;
  timerMode: TimerMode;
  clockPaused: boolean;
  /** 当前是否处于只能靠时钟推进、需要手动「继续」的终章阶段。 */
  canAdvance: boolean;
  lastRejectedReason: string | null;
  /** 真相时间轴尚未解锁时为 null。 */
  truthReveal: TruthRevealPayloadView | null;
}

const READY_INTENTS = new Set<PlayerIntent['intent']>([
  'acknowledge',
  'endCommunication',
  'lockActions',
  'skipPlayback',
  'dismissReport',
  'proceedToNextNode',
]);

const MANUAL_ADVANCE_PHASES = new Set([
  'ScoreReveal',
  'VolunteerLockIn',
  'Epilogue_Settlement',
  'R13_Epilogue_Review',
]);

/**
 * 本地对局调度核心：整个前端唯一持有 GameAuthority 的类。
 * 对外只暴露当前激活席位的 ProjectedView 与提交意图的入口。
 */
export class LocalMatchController {
  private readonly authority: GameAuthority;

  private readonly config: GameConfig;

  private readonly setup: MatchSetup;

  private readonly playMode: PlayMode;

  private readonly humanPlayerIds: number[];

  private readonly aiPlayerIds: number[];

  private readonly timerMode: TimerMode;

  private readonly experienceMode: ExperienceMode;

  private readonly humanRole: Role;

  private readonly storyCompanionDriven: boolean;

  private readonly companion: StoryCompanion;

  private companionKey = '';

  private syncingCompanions = false;


  private readonly challengeRecords: ChallengeRecord[] = [];
  private storyDraft?: SaveData['storyDraft'];

  private activePlayerId: number;

  private clockPaused: boolean;

  private status: ControllerStatus = 'lobby';

  private intentLog: IntentLogEntry[] = [];

  private pendingAdvanceMs = 0;

  private listeners = new Set<(snapshot: MatchSnapshot) => void>();

  private readonly aiTimers = new Map<string, ReturnType<typeof setTimeout>>();

  private readonly aiDone = new Set<string>();

  private replaying = false;

  private disposed = false;

  /** 上一次写入时钟增量时所在的「节点-阶段」，用于避免跨阶段合并成一条回放记录。 */
  private lastAdvancePhaseKey = '';

  private endingRecorded = false;

  private lastRejectedReason: string | null = null;

  private lastSignal = '';

  private constructor(options: MatchOptions, save: SaveData | null) {
    this.config = GameConfig.loadDefault();
    this.companion = new StoryCompanion(this.config);
    this.playMode = options.playMode;
    this.timerMode = options.timerMode;
    this.experienceMode = save !== null
      ? (save.experienceMode ?? 'workbench')
      : (options.experienceMode ?? 'workbench');
    this.setup = save !== null
      ? save.setup
      : createStandard3(options.seed, options.parentArchetype, options.childArchetype, options.teacherArchetype);

    this.humanPlayerIds = this.setup.players
      .filter((player) => options.humanRoles.includes(player.role))
      .map((player) => player.id);
    if (this.humanPlayerIds.length === 0) {
      throw new Error('至少需要 1 名真人玩家。');
    }
    this.aiPlayerIds = this.setup.players
      .filter((player) => !options.humanRoles.includes(player.role))
      .map((player) => player.id);
    this.activePlayerId = this.humanPlayerIds[0] ?? 0;
    const humanPlayer = this.setup.players.find((player) => player.id === this.activePlayerId);
    if (humanPlayer === undefined) {
      throw new Error('找不到真人玩家席位。');
    }
    this.humanRole = humanPlayer.role;
    this.storyCompanionDriven = this.experienceMode === 'story' && this.playMode === 'solo_ai';

    this.clockPaused = options.timerMode === 'relaxed' || options.playMode === 'hotseat';

    this.authority = new GameAuthority(this.setup, this.config);
    this.authority.start();

    if (save !== null) {
      this.replay(save);
      this.storyDraft = save.storyDraft;
      this.endingRecorded = save.endingRecorded === true;
      this.status = this.computeStatus();
    }
    this.lastSignal = this.signal();
    // 进入时主动排一次 AI 行动（只对新对局与已推进状态生效）。
    if (save !== null) {
      this.scheduleAi();
    }
  }

  /** 新建对局（停在 R0 建卡大厅，等待 beginMatch）。 */
  static create(options: MatchOptions): LocalMatchController {
    return new LocalMatchController(options, null);
  }

  /** 新建单人剧情对局：直接越过 R0 落到 R1 / 阶段 1，另外两席交给剧情托管。 */
  static createStory(humanRole: Role, seed = Date.now() % 1_000_000): LocalMatchController {
    const config = GameConfig.loadDefault();
    const archetype = (role: Role, fallback: string): string => config.archetypesFor(role)[0]?.id ?? fallback;
    const controller = new LocalMatchController(
      {
        playMode: 'solo_ai',
        humanRoles: [humanRole],
        seed,
        parentArchetype: archetype(Role.Parent, 'P-01'),
        childArchetype: archetype(Role.Child, 'C-01'),
        teacherArchetype: archetype(Role.Teacher, 'T-01'),
        timerMode: 'relaxed',
        experienceMode: 'story',
      },
      null,
    );
    controller.beginMatch();
    return controller;
  }

  /** 从存档恢复：按意图日志确定性重放。 */
  static resume(save: SaveData, timerMode: TimerMode): LocalMatchController {
    const options: MatchOptions = {
      playMode: save.playMode,
      humanRoles: save.humanRoles,
      seed: save.setup.seed,
      parentArchetype: findArchetype(save.setup, Role.Parent),
      childArchetype: findArchetype(save.setup, Role.Child),
      teacherArchetype: findArchetype(save.setup, Role.Teacher),
      timerMode: save.experienceMode === 'story' ? 'relaxed' : timerMode,
    };
    return new LocalMatchController(options, save);
  }

  /** 读取最近一次存档并恢复；无存档或存档损坏返回 null。 */
  static tryResumeFromStorage(timerMode: TimerMode): LocalMatchController | null {
    const save = loadAutosave();
    if (save === null) {
      return null;
    }
    try {
      return LocalMatchController.resume(save, timerMode);
    } catch {
      return null;
    }
  }

  getSnapshot(): MatchSnapshot {
    return this.buildSnapshot(this.authority.projectFor(this.activePlayerId));
  }

  /** 只读切看指定阵营视角（不改变 activePlayerId，也不改变可提交席位）。 */
  getSnapshotForRole(role: Role): MatchSnapshot {
    return this.buildSnapshot(this.projectForRole(role));
  }

  /** 指定阵营在当前权威状态下的裁剪视图（只读，绝不携带他方真值）。 */
  projectForRole(role: Role): ProjectedView {
    if (this.storyCompanionDriven && role !== this.humanRole) throw new Error('本局只能查看自己的经历。');
    return this.authority.projectFor(this.playerIdForRole(role));
  }

  /** 玩家自己主导的席位（剧情模式固定为进入时选择的阵营）。 */
  getHumanRole(): Role {
    return this.humanRole;
  }

  getHumanRoles(): readonly Role[] {
    return this.setup.players
      .filter((player) => this.humanPlayerIds.includes(player.id))
      .map((player) => player.role);
  }

  private buildSnapshot(view: ProjectedView): MatchSnapshot {
    return {
      status: this.status,
      view,
      activePlayerId: this.activePlayerId,
      humanPlayerIds: [...this.humanPlayerIds],
      aiPlayerIds: [...this.aiPlayerIds],
      players: this.setup.players.map((player) => ({ id: player.id, role: player.role })),
      playMode: this.playMode,
      timerMode: this.timerMode,
      clockPaused: this.clockPaused,
      canAdvance:
        this.clockPaused &&
        this.status === 'playing' &&
        view.phaseEndsInSeconds !== null &&
        (view.round === NodeId.R13 || MANUAL_ADVANCE_PHASES.has(view.phase)),
      lastRejectedReason: this.lastRejectedReason,
      truthReveal: this.buildTruthReveal(),
    };
  }

  private buildTruthReveal(): TruthRevealPayloadView | null {
    const timeline = this.authority.tryGetTruthTimeline();
    if (timeline === null) {
      return null;
    }
    const state = this.authority.state;
    const outcome = state.earlyCollapse ? '休学后，这一年的高考和志愿表都留了白。'
      : state.volunteerForceLocked ? '家长改掉了孩子提交的第一志愿。'
      : state.volunteer?.optionSelfSubmitted ? '孩子填下的第一志愿，最后留在了表上。'
      : state.volunteerDraftSelf ? '孩子填过自己的方向，但家里始终没能达成一致。'
      : state.requestedSelf ? '孩子想选自己的路。到了提交那一刻，还是照着家里的单子填了。'
      : state.requestedSelf === false ? '孩子自己选了家里建议的方向。' : '提交前，孩子没有填下自己的方向。';
    const admission = state.earlyCollapse ? [] : [
      { role: Role.Child, text: state.volunteerDraftSelf ? '第一稿填的是自己想去的方向。'
        : state.requestedSelf ? '想自己选，落笔时还是照着家里的单子填了。'
        : state.requestedSelf === false ? '自己选了家里建议的方向。' : '没有交出草稿。' },
      { role: Role.Parent, text: state.volunteerForceLocked ? '改了第一志愿，没给孩子再改回去的机会。'
        : state.volunteerDraftSelf ? '没有改动孩子交来的草稿。' : '看到的表上没有另一份选择。' },
      { role: Role.Teacher, text: state.teacherEndorsedRespect === null ? '意见栏留了白。'
        : state.teacherEndorsedRespect ? '在意见栏里写下了“尊重学生志向”。' : '给家里提了优先考虑升学的建议。' },
    ];
    return { admission, rows: timeline.map(row => toTruthRow(row, this.config)), echoIds: [...state.echoCardIds], outcome, absent: state.earlyCollapse };
  }

  subscribe(listener: (snapshot: MatchSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** R0 「入学报到」：全部席位确认建卡，进入 R1。 */
  beginMatch(): void {
    if (this.status !== 'lobby') {
      return;
    }
    for (const player of this.setup.players) {
      this.apply(player.id, { intent: 'acknowledge' });
    }
    this.status = 'playing';
    this.writeSave();
    this.notify(true);
    this.scheduleAi();
  }

  /** 以当前激活席位提交意图。 */
  submit(intent: PlayerIntent): IntentResult {
    return this.apply(this.activePlayerId, intent, true);
  }

  getStoryDraft(): string[] {
    return this.storyDraft?.round === this.authority.state.node ? [...this.storyDraft.actions] : [];
  }

  /** 玩家确认偷画后才检查本轮是否发生查房，草稿和角色视图不含对方计划。 */
  hasSketchEncounter(): boolean {
    if (!this.storyCompanionDriven || this.humanRole !== Role.Child) return false;
    const plan = this.authority.state.secretPlans.get(this.playerIdForRole(Role.Parent));
    return plan?.entries.some(slot => slot.cardId === 'ACT-P01') ?? false;
  }

  saveStoryDraft(actions: string[]): void {
    this.storyDraft = actions.length ? { round: this.authority.state.node, actions } : undefined;
    this.writeSave();
  }

  /** 提交一次场景互动挑战检定结果，经权威端夹紧写入数值并同步记录进存档。 */
  submitSceneChallenge(
    challengeId: string,
    grade: ChallengeGrade,
    summary: string,
    deltas: Array<{ code: StatCode; delta: number }>,
  ): IntentResult {
    if (this.disposed || this.status === 'ended') {
      return { isAccepted: false, reason: '当前对局已结束。' };
    }
    if (this.authority.state.currentTurn?.examReports.size) {
      return { isAccepted: false, reason: '成绩已经公布，本轮只可练习。' };
    }
    this.flushAdvance();
    const round = this.authority.state.node;
    const result = this.authority.applySceneChallenge(
      this.activePlayerId,
      challengeId,
      deltas.map((item) => ({ code: item.code, delta: Dec(item.delta) })),
    );
    if (!result.isAccepted) {
      return result;
    }
    this.challengeRecords.push({ round, challengeId, grade, summary, deltas });
    this.intentLog.push({
      playerId: this.activePlayerId,
      intent: null,
      challenge: { challengeId, grade, summary, deltas },
    });
    this.writeSave();
    this.notify(true);
    return result;
  }

  /** 获取本局已结算的全部场景挑战记录。 */
  getChallengeRecords(): readonly ChallengeRecord[] {
    return [...this.challengeRecords];
  }

  /** 指定回合已完成检定的挑战次数（上限 2 次）。 */
  getRoundChallengeCount(round: NodeId): number {
    return this.challengeRecords.filter((item) => item.round === round).length;
  }

  /** 指定回合是否已完成某项挑战检定。 */
  hasCompletedChallenge(round: NodeId, challengeId: string): boolean {
    return this.challengeRecords.some((item) => item.round === round && item.challengeId === challengeId);
  }

  /** 热座切换席位（仅允许真人席位）。 */
  setActivePlayer(playerId: number): void {
    if (!this.humanPlayerIds.includes(playerId)) {
      return;
    }
    this.activePlayerId = playerId;
    this.notify(true);
  }

  /** 尚未就绪的其他真人席位（热座交接幕布使用）。 */
  unreadyHumanPlayerIds(): number[] {
    return this.humanPlayerIds.filter((playerId) => !this.authority.projectFor(playerId).isReady);
  }

  /** 剧情托管生成的最近合奏台词（最多 3 条）。 */
  getChorusLines(): readonly string[] {
    const view = this.authority.projectFor(this.activePlayerId);
    return (view.messages ?? []).filter(m => m.round === view.round && m.sender !== this.humanRole).map(m =>
      (m.private ? '私信 · ' : '') + roleName(m.sender) + '：' + (m.distortion === 2 ? '「' + m.text + '」' : m.text));
  }

  replayStory(role: Role): LocalMatchController {
    return LocalMatchController.create({
      playMode: 'solo_ai', humanRoles: [role], seed: this.setup.seed, timerMode: 'relaxed', experienceMode: 'story',
      parentArchetype: findArchetype(this.setup, Role.Parent),
      childArchetype: findArchetype(this.setup, Role.Child),
      teacherArchetype: findArchetype(this.setup, Role.Teacher),
    });
  }

  /** R13 真相时间轴是否已解锁。 */
  isTruthTimelineUnlocked(): boolean {
    return this.authority.tryGetTruthTimeline() !== null;
  }

  /**
   * 单人剧情模式的另两席托管：按当前阶段为每个非本人席位生成并提交真实 Intent。
   * 提交后若阶段推进，继续补齐（最多 6 段），与 StoryStageScreen.PlayCompanions 保持一致。
   */
  syncStoryCompanions(): void {
    if (!this.storyCompanionDriven || this.replaying || this.syncingCompanions || this.status === 'ended') {
      return;
    }
    this.syncingCompanions = true;
    try {
      for (let guard = 0; guard < 6; guard++) {
        const view = this.authority.projectFor(this.activePlayerId);
        if (view.round === NodeId.R13) {
          this.syncStoryEpilogue();
          return;
        }
        const key = `${view.round}|${view.phase}`;
        if (key === this.companionKey) {
          return;
        }
        this.companionKey = key;
        for (const role of [Role.Child, Role.Parent, Role.Teacher]) {
          if (role === this.humanRole) {
            continue;
          }
          const seat = this.playerIdForRole(role);
          const projected = this.authority.projectFor(seat);
          if (projected.isReady) continue;
          const memory = projected.memories?.at(-1);
          for (const beat of this.companion.plan(role, projected)) {
            if (beat.intent.intent === 'chooseEventOption' && memory?.option) continue;
            if (beat.intent.intent === 'playScriptCard' && memory?.speech) continue;
            const result = this.apply(seat, beat.intent);
            if (!result.isAccepted && beat.intent.intent === 'lockActions') this.apply(seat, { intent: 'lockActions', slots: [] });
          }
        }
      }
    } finally {
      this.syncingCompanions = false;
    }
  }

  /** R13 终章快进：按 30s 步长推进权威时钟，直到真相时间轴解锁（最多 8 步）。 */
  fastForwardEpilogue(): void {
    for (let index = 0; index < 8; index++) {
      if (this.authority.tryGetTruthTimeline() !== null) {
        break;
      }
      this.authority.advance(30_000);
      this.pendingAdvanceMs += 30_000;
    }
    this.flushAdvance();
    this.status = this.computeStatus();
    this.notify(true);
  }

  /** 剧情模式 R13：让非真人席位在志愿博弈阶段提交自己的真实意图（只读各自视图）。 */
  private syncStoryEpilogue(): void {
    const view = this.authority.projectFor(this.activePlayerId);
    if (view.phase !== 'VolunteerLockIn' || view.admission?.absent) return;
    for (const role of [Role.Child, Role.Teacher, Role.Parent]) {
      const seat = this.playerIdForRole(role);
      const projected = this.authority.projectFor(seat);
      if (projected.admission?.submitted) continue;
      if (role === this.humanRole) return;
      if (role === Role.Parent && !projected.admission?.canOverride) return;
      for (const intent of chooseVolunteerIntents(projected)) {
        const result = this.apply(seat, intent);
        if (!result.isAccepted && role === Role.Teacher) this.apply(seat, { intent: 'endorseVolunteer', respectStudent: false });
      }
    }
  }

  private playerIdForRole(role: Role): number {
    const player = this.setup.players.find((candidate) => candidate.role === role);
    if (player === undefined) {
      throw new Error(`对局中不存在 ${roleName(role)} 席位。`);
    }
    return player.id;
  }

  setClockPaused(paused: boolean): void {
    this.clockPaused = paused;
    this.notify(true);
  }

  /** 推进权威时钟（由 UI 的 requestAnimationFrame 驱动）。 */
  tick(deltaMs: number): void {
    if (this.disposed || this.status === 'ended' || this.clockPaused || deltaMs <= 0) {
      return;
    }
    this.authority.advance(deltaMs);
    this.pendingAdvanceMs += deltaMs;
    if (this.pendingAdvanceMs >= 800) {
      this.flushAdvance();
    }
    this.notifyIfChanged();
  }

  /** 无压力模式下跳过当前终章阶段（或当前剩余时间）。 */
  forceAdvance(): void {
    const view = this.authority.projectFor(this.activePlayerId);
    const seconds = view.phaseEndsInSeconds ?? 1;
    this.authority.advance(Math.max(500, seconds * 1000 + 100));
    this.pendingAdvanceMs += Math.max(500, seconds * 1000 + 100);
    this.flushAdvance();
    this.notifyIfChanged();
  }

  /**
   * 剧情模式的 R13 终章按真实时间推进（对齐 Godot 的 App._Process → Session.Tick）。
   * 普通回合仍保持宽松模式，由玩家自己决定节奏。
   */
  advanceEpilogue(deltaMs: number): void {
    if (deltaMs <= 0 || this.status === 'ended') {
      return;
    }
    const view = this.authority.projectFor(this.activePlayerId);
    if (view.round !== NodeId.R13) {
      return;
    }
    this.authority.advance(deltaMs);
    this.pendingAdvanceMs += deltaMs;
    if (this.pendingAdvanceMs >= 1000) {
      this.flushAdvance();
    }
    this.notifyIfChanged();
  }

  private apply(playerId: number, intent: PlayerIntent, surfaceRejection = false): IntentResult {
    if (this.disposed) {
      return { isAccepted: false, reason: '对局已切换。' };
    }
    if (this.status === 'ended') {
      return { isAccepted: false, reason: '对局已结束。' };
    }
    this.flushAdvance();
    const result = this.authority.submit(playerId, intent);
    if (!result.isAccepted) {
      if (surfaceRejection) {
        this.lastRejectedReason = result.reason;
        this.notify(true);
      }
      return result;
    }
    if (surfaceRejection) {
      this.lastRejectedReason = null;
    }
    if (intent.intent === 'lockActions' && playerId === this.activePlayerId) this.storyDraft = undefined;
    this.intentLog.push({ playerId, intent });
    this.status = this.computeStatus();
    this.writeSave();
    this.notify(true);
    if (!this.replaying) {
      this.scheduleAi();
    }
    return result;
  }

  private replay(save: SaveData): void {
    this.replaying = true;
    try {
      for (const entry of save.intentLog) {
        if (entry.intent !== null && entry.playerId !== null) {
          const result = this.authority.submit(entry.playerId, entry.intent);
          if (!result.isAccepted) throw new Error('旧存档中有无法还原的操作。');
        } else if (entry.challenge !== undefined && entry.playerId !== null) {
          const round = this.authority.state.node;
          const res = this.authority.applySceneChallenge(
            entry.playerId,
            entry.challenge.challengeId,
            entry.challenge.deltas.map((item) => ({ code: item.code, delta: Dec(item.delta) })),
          );
          if (!res.isAccepted) throw new Error('旧存档中有无法还原的互动。');
          this.challengeRecords.push({
            round,
            challengeId: entry.challenge.challengeId,
            grade: entry.challenge.grade,
            summary: entry.challenge.summary,
            deltas: entry.challenge.deltas,
          });
        } else if (typeof entry.advanceMs === 'number' && entry.advanceMs > 0) {
          this.authority.advance(entry.advanceMs);
        }
      }
    } finally {
      this.replaying = false;
    }
    this.intentLog = save.intentLog.map((entry) => ({ ...entry }));
    this.endingRecorded = save.endingRecorded === true;
    this.lastAdvancePhaseKey = this.phaseKey();
  }

  /** 当前权威状态所处的「节点-阶段」。 */
  private phaseKey(): string {
    return `${this.authority.state.node}:${this.authority.state.phase}`;
  }

  /** 废弃本控制器：取消全部待处理的 AI 回调，阻止旧对局继续写存档或通知界面。 */
  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    for (const timer of this.aiTimers.values()) {
      clearTimeout(timer);
    }
    this.aiTimers.clear();
    this.listeners.clear();
  }

  private computeStatus(): ControllerStatus {
    const state = this.authority.state;
    if (state.node === NodeId.R0) {
      return 'lobby';
    }
    if (state.node === NodeId.R13 && state.epilogueStage === EpilogueStage.Echo) {
      return 'ended';
    }
    return 'playing';
  }

  private flushAdvance(): void {
    if (this.pendingAdvanceMs <= 0) {
      return;
    }
    // 阶段不同就不能合并：回放时一次 advance 最多结束一个阶段，合并会把两次阶段变化压成一次。
    const phaseKey = this.phaseKey();
    const last = this.intentLog[this.intentLog.length - 1];
    if (
      last !== undefined &&
      last.intent === null &&
      last.advanceMs !== undefined &&
      phaseKey === this.lastAdvancePhaseKey
    ) {
      last.advanceMs += this.pendingAdvanceMs;
    } else {
      this.intentLog.push({ playerId: null, intent: null, advanceMs: this.pendingAdvanceMs });
    }
    this.lastAdvancePhaseKey = phaseKey;
    this.pendingAdvanceMs = 0;
    this.writeSave();
  }

  private writeSave(): void {
    if (this.disposed || this.status === 'lobby') {
      return;
    }
    const save: SaveData = {
      schemaVersion: 1,
      storyDraft: this.storyDraft?.round === this.authority.state.node ? this.storyDraft : undefined,
      savedAt: new Date().toISOString(),
      playMode: this.playMode,
      humanRoles: this.setup.players
        .filter((player) => this.humanPlayerIds.includes(player.id))
        .map((player) => player.role),
      setup: this.setup,
      intentLog: this.intentLog,
      endingRecorded: this.endingRecorded,
      experienceMode: this.experienceMode,
    };
    writeAutosave(save);
  }

  private scheduleAi(): void {
    if (this.disposed || this.replaying || this.status === 'ended' || this.storyCompanionDriven) {
      return;
    }
    for (const aiId of this.aiPlayerIds) {
      const view = this.authority.projectFor(aiId);
      const key = `${aiId}:${view.round}:${view.phase}`;
      if (this.aiDone.has(key) || this.aiTimers.has(key)) {
        continue;
      }
      const timer = setTimeout(() => {
        this.aiTimers.delete(key);
        this.runAi(aiId, key);
      }, aiDelayFor(view.playerId, roleFromViewKey(view.role)));
      this.aiTimers.set(key, timer);
    }
  }

  private runAi(aiId: number, key: string): void {
    if (this.status === 'ended' || this.aiDone.has(key)) {
      return;
    }
    const view = this.authority.projectFor(aiId);
    if (`${aiId}:${view.round}:${view.phase}` !== key) {
      return;
    }
    // 先标记完成，避免 apply 触发的 notify 再次为同一阶段排 AI 定时器。
    this.aiDone.add(key);
    const intents = chooseAiIntents(aiId, view, this.config, this.setup.mode);
    for (const intent of intents) {
      const result = this.apply(aiId, intent);
      if (!result.isAccepted && intent.intent === 'lockActions') {
        // 方案被拒时退回空方案，保证 AI 席位一定能进入就绪态，不阻塞阶段推进。
        this.apply(aiId, { intent: 'lockActions', slots: [] });
      }
      const latest = this.authority.projectFor(aiId);
      if (`${latest.round}:${latest.phase}` !== `${view.round}:${view.phase}`) {
        break;
      }
    }
    if (this.computeStatus() !== 'ended') {
      this.scheduleAi();
    }
  }

  private signal(): string {
    const view = this.authority.projectFor(this.activePlayerId);
    return `${view.revision}:${view.round}:${view.phase}:${view.isReady ? 1 : 0}`;
  }

  private notifyIfChanged(): void {
    if (this.replaying) {
      return;
    }
    this.status = this.computeStatus();
    const signal = this.signal();
    if (signal !== this.lastSignal) {
      this.lastSignal = signal;
      this.notify(false);
    }
  }

  private notify(force: boolean): void {
    if (this.disposed || this.replaying) {
      return;
    }
    if (force) {
      this.lastSignal = this.signal();
    }
    this.captureEnding();
    const snapshot = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }

  private captureEnding(): void {
    const verdict = this.authority.state.verdict;
    if (verdict === null || this.endingRecorded) {
      return;
    }
    this.endingRecorded = true;
    recordEnding(verdict.endingId, verdict.scoreGaokao);
    this.writeSave();
  }
}

function toTruthRow(snapshot: TruthSnapshot, config: GameConfig): TruthTimelineRowView {
  const experiences: TruthTimelineRowView['experiences'] = [];
  let score: string | undefined;
  let parent: ParentTruthRowView | null = null;
  let child: ChildTruthRowView | null = null;
  let teacher: TeacherTruthRowView | null = null;
  for (const player of snapshot.players.values()) {
    const turn = snapshot.turn;
    if (turn) {
      const option = turn.getChoice(turn.nodeEventId ?? '', player.id);
      const event = config.getNodeEvent(snapshot.node).options.find(o => o.role === player.role && o.id === option);
      const speech = turn.messages.filter(m => m.sender === player.id).map(m => m.phraseParts.join('')).join(' ');
      const ids = new Set(snapshot.actions?.get(player.id));
      const action = [...ids].map(id => config.getActionCard(id).name).join('、');
      experiences.push({ role: player.role, option: option ?? undefined, event: event?.label ?? '', speech, action });
      if (player.child) score = reportFor(turn, player.family, Role.Teacher)?.score;
    }
    if (player.role === Role.Parent && player.parent !== undefined) {
      parent = {
        fundK: player.parent.fundK.toNumber(),
        anxP: player.parent.anxP,
        empP: player.parent.empP,
        extP: player.parent.extP,
      };
    } else if (player.role === Role.Child && player.child !== undefined) {
      child = {
        aca: player.child.academic.aca,
        rank: player.child.academic.rank,
        san: player.child.san,
        self: player.child.self,
        trustP: player.child.trustP,
        trustT: player.child.trustT,
        trauma: player.child.trauma,
      };
    } else if (player.role === Role.Teacher && player.teacher !== undefined) {
      teacher = {
        kpiT: player.teacher.kpiT,
        burnoutT: player.teacher.burnoutT,
        idealT: player.teacher.idealT,
        attnT: player.teacher.attnT,
      };
    }
  }
  return {
    experiences, score, conflicts: snapshot.turn?.conflicts.map(c => c.outcome) ?? [],
    node: snapshot.node,
    phase: snapshot.phase,
    gameTimeMs: snapshot.gameTimeMs,
    parent,
    child,
    teacher,
  };
}

function findArchetype(setup: MatchSetup, role: Role): string {
  const player = setup.players.find((candidate) => candidate.role === role);
  if (player === undefined) {
    throw new Error(`建卡参数缺少 ${Role[role]} 席位。`);
  }
  return player.archetypeId;
}

/** AI 行动延迟：孩子先手（志愿草稿），家长后手（强改依赖草稿）。 */
function aiDelayFor(playerId: number, role: Role): number {
  const base = role === Role.Child ? 450 : role === Role.Teacher ? 650 : 850;
  return base + (playerId % 2) * 60;
}

function roleFromViewKey(role: 'Parent' | 'Child' | 'Teacher'): Role {
  return role === 'Parent' ? Role.Parent : role === 'Child' ? Role.Child : Role.Teacher;
}

/** 判断意图是否会让自己进入就绪态（热座幕布轮转使用）。 */
export function marksReady(intent: PlayerIntent): boolean {
  return READY_INTENTS.has(intent.intent);
}
