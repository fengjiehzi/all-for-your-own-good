import { GameAuthority } from '../core/authority/gameAuthority';
import { createStandard3, type MatchSetup } from '../core/state/matchSetup';
import { GameConfig } from '../core/config/gameConfig';
import { EpilogueStage, NodeId, Role, TurnPhase } from '../core/contracts';
import type { PlayerIntent, IntentResult } from '../core/authority/types';
import type { ProjectedView } from '../core/projection/projectedViews';
import type { TruthSnapshot } from '../core/state/truthSnapshot';
import { chooseAiIntents } from './aiPolicy';
import type { TimerMode } from './appSettings';
import {
  loadAutosave,
  recordEnding,
  writeAutosave,
  type IntentLogEntry,
  type PlayMode,
  type SaveData,
} from './saveStorage';

export interface MatchOptions {
  playMode: PlayMode;
  /** 真人控制的阵营；其余席位由 AI 补位。 */
  humanRoles: Role[];
  seed: number;
  parentArchetype: string;
  childArchetype: string;
  teacherArchetype: string;
  timerMode: TimerMode;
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

  private activePlayerId: number;

  private clockPaused: boolean;

  private status: ControllerStatus = 'lobby';

  private intentLog: IntentLogEntry[] = [];

  private pendingAdvanceMs = 0;

  private listeners = new Set<(snapshot: MatchSnapshot) => void>();

  private readonly aiTimers = new Map<string, ReturnType<typeof setTimeout>>();

  private readonly aiDone = new Set<string>();

  private replaying = false;

  private endingRecorded = false;

  private lastRejectedReason: string | null = null;

  private lastSignal = '';

  private constructor(options: MatchOptions, save: SaveData | null) {
    this.config = GameConfig.loadDefault();
    this.playMode = options.playMode;
    this.timerMode = options.timerMode;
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

    this.clockPaused = options.timerMode === 'relaxed' || options.playMode === 'hotseat';

    this.authority = new GameAuthority(this.setup, this.config);
    this.authority.start();

    if (save !== null) {
      this.replay(save);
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

  /** 从存档恢复：按意图日志确定性重放。 */
  static resume(save: SaveData, timerMode: TimerMode): LocalMatchController {
    const options: MatchOptions = {
      playMode: save.playMode,
      humanRoles: save.humanRoles,
      seed: save.setup.seed,
      parentArchetype: findArchetype(save.setup, Role.Parent),
      childArchetype: findArchetype(save.setup, Role.Child),
      teacherArchetype: findArchetype(save.setup, Role.Teacher),
      timerMode,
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
    const view = this.authority.projectFor(this.activePlayerId);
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
    return { rows: timeline.map(toTruthRow) };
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

  setClockPaused(paused: boolean): void {
    this.clockPaused = paused;
    this.notify(true);
  }

  /** 推进权威时钟（由 UI 的 requestAnimationFrame 驱动）。 */
  tick(deltaMs: number): void {
    if (this.status === 'ended' || this.clockPaused || deltaMs <= 0) {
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

  private apply(playerId: number, intent: PlayerIntent, surfaceRejection = false): IntentResult {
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
          this.authority.submit(entry.playerId, entry.intent);
        } else if (typeof entry.advanceMs === 'number' && entry.advanceMs > 0) {
          this.authority.advance(entry.advanceMs);
        }
      }
    } finally {
      this.replaying = false;
    }
    this.intentLog = save.intentLog.map((entry) => ({ ...entry }));
    this.endingRecorded = save.endingRecorded === true;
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
    const last = this.intentLog[this.intentLog.length - 1];
    if (last !== undefined && last.intent === null && last.advanceMs !== undefined) {
      last.advanceMs += this.pendingAdvanceMs;
    } else {
      this.intentLog.push({ playerId: null, intent: null, advanceMs: this.pendingAdvanceMs });
    }
    this.pendingAdvanceMs = 0;
    this.writeSave();
  }

  private writeSave(): void {
    if (this.status === 'lobby') {
      return;
    }
    const save: SaveData = {
      schemaVersion: 1,
      savedAt: new Date().toISOString(),
      playMode: this.playMode,
      humanRoles: this.setup.players
        .filter((player) => this.humanPlayerIds.includes(player.id))
        .map((player) => player.role),
      setup: this.setup,
      intentLog: this.intentLog,
      endingRecorded: this.endingRecorded,
    };
    writeAutosave(save);
  }

  private scheduleAi(): void {
    if (this.replaying || this.status === 'ended') {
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
    if (this.replaying) {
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

function toTruthRow(snapshot: TruthSnapshot): TruthTimelineRowView {
  let parent: ParentTruthRowView | null = null;
  let child: ChildTruthRowView | null = null;
  let teacher: TeacherTruthRowView | null = null;
  for (const player of snapshot.players.values()) {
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
