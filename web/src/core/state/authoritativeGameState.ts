import type Decimal from 'decimal.js';
import { Dec } from '../numerics/decimalMath';
import {
  EndingId,
  EpilogueStage,
  FAMILY_NONE,
  MatchMode,
  NodeId,
  Role,
  STATS,
  StatCode,
  TurnPhase,
  RULES,
} from '../contracts';
import type { GameConfig, ArchetypeDefinition } from '../config/gameConfig';
import type { SecretPlan } from '../actions/types';
import type { MatchSetup, PlayerSetup } from './matchSetup';
import { validateSetup } from './matchSetup';
import {
  copyPlayerTruth,
  type ChildTruth,
  type PlayerTruthState,
  type TeacherTruth,
} from './playerTruthState';
import { TurnLedger } from './turnLedger';
import type { DiaryEntry, TruthSnapshot } from './truthSnapshot';
import type { EndingVerdict, VolunteerOutcome } from '../endings/endings';

/**
 * 权威状态。整个对局只有它持有完整真值。
 * 任何广播之前必须经 StateProjection 裁剪；这个对象本身永远不离开权威端。
 */
export class AuthoritativeGameState {
  private static nextMatchNumber = 1;

  readonly matchId: string;

  readonly mode: MatchMode;

  readonly seed: number;

  node: NodeId = NodeId.R0;

  phase: TurnPhase | null = null;

  epilogueStage: EpilogueStage | null = null;

  /** 权威端累计时钟（毫秒），不依赖墙钟。 */
  gameTimeMs = 0;

  phaseDeadlineMs: number | null = null;

  earlyCollapse = false;

  endingId: EndingId | null = null;

  scoreGaokao: number | null = null;

  volunteer: VolunteerOutcome | null = null;

  verdict: EndingVerdict | null = null;

  requestedSelf: boolean | null = null;

  volunteerDraftSelf: boolean | null = null;

  volunteerForceLocked = false;

  teacherEndorsedRespect: boolean | null = null;

  echoCardIds: string[] = [];

  currentTurn: TurnLedger | null = null;

  revision = 0;

  readonly players: Map<number, PlayerTruthState>;

  readonly secretPlans = new Map<number, SecretPlan>();

  readonly truthTimeline: TruthSnapshot[] = [];

  readonly diaryEntries: DiaryEntry[] = [];

  private readonly readyPlayers = new Set<number>();

  private readonly dropoutFamilies = new Set<number>();

  private readonly eventTriggers = new Map<string, number>();

  private readonly alertLevels = new Map<number, number>();

  private readonly alertNodes = new Map<number, number>();

  private readonly backupPhoneUses = new Map<number, number>();

  private kpiBelowRedlineTurns = 0;

  private constructor(setup: MatchSetup, players: Map<number, PlayerTruthState>) {
    this.matchId = `M${AuthoritativeGameState.nextMatchNumber++}`;
    this.mode = setup.mode;
    this.seed = setup.seed;
    this.players = players;
  }

  get readyPlayerIds(): ReadonlySet<number> {
    return this.readyPlayers;
  }

  get kpiBelowRedlineTurnsValue(): number {
    return this.kpiBelowRedlineTurns;
  }

  /** 真值时间轴是否已解锁。 */
  get isTruthTimelineUnlocked(): boolean {
    return (
      this.node === NodeId.R13 &&
      this.endingId !== null &&
      this.epilogueStage !== null &&
      this.epilogueStage >= EpilogueStage.TruthReview
    );
  }

  get dropoutFamilyIds(): ReadonlySet<number> {
    return this.dropoutFamilies;
  }

  get hasChildAtCollapse(): boolean {
    for (const player of this.players.values()) {
      if (player.child?.san === RULES.child.sanCollapse) {
        return true;
      }
    }
    return false;
  }

  get allChildrenAtCollapse(): boolean {
    let hasAnyChild = false;
    for (const player of this.players.values()) {
      if (player.role !== Role.Child) {
        continue;
      }
      hasAnyChild = true;
      if (player.child?.san !== RULES.child.sanCollapse && !this.dropoutFamilies.has(player.family)) {
        return false;
      }
    }
    return hasAnyChild;
  }

  get activePlayerCount(): number {
    let count = 0;
    for (const player of this.players.values()) {
      if (!this.isPlayerFrozen(player.id)) {
        count++;
      }
    }
    return count;
  }

  /** 终局判定的主角家庭：3 人局即唯一家庭；5 人局取首个未停摆家庭。 */
  get primaryFamily(): number {
    const families = [...this.players.values()]
      .filter((player) => player.role === Role.Child && player.family !== FAMILY_NONE && !this.dropoutFamilies.has(player.family))
      .map((player) => player.family)
      .sort((left, right) => left - right);
    return families[0] ?? 1;
  }

  isFamilyDropout(family: number): boolean {
    return this.dropoutFamilies.has(family);
  }

  isPlayerFrozen(id: number): boolean {
    const player = this.players.get(id);
    return player !== undefined && player.family !== FAMILY_NONE && this.dropoutFamilies.has(player.family);
  }

  /** 按建卡参数与配置表创建 R0 初始状态。 */
  static createNew(setup: MatchSetup, config: GameConfig): AuthoritativeGameState {
    validateSetup(setup);

    const players = new Map<number, PlayerTruthState>();
    for (const player of setup.players) {
      const archetype = config.getArchetype(player.archetypeId);
      if (archetype.role !== player.role) {
        throw new Error(`角色原型 ${archetype.id} 属于 ${Role[archetype.role]}，不能用于 ${Role[player.role]} 玩家 P${player.id}。`);
      }
      players.set(player.id, createPlayer(player, archetype));
    }
    return new AuthoritativeGameState(setup, players);
  }

  getPlayer(id: number): PlayerTruthState {
    const found = this.players.get(id);
    if (found === undefined) {
      throw new Error(`对局中不存在玩家 P${id}。`);
    }
    return found;
  }

  findPlayer(id: number): PlayerTruthState | null {
    return this.players.get(id) ?? null;
  }

  getFamily(family: number): PlayerTruthState[] {
    return [...this.players.values()].filter((player) => player.family === family);
  }

  getChild(family: number): PlayerTruthState {
    const found = [...this.players.values()].find((player) => player.family === family && player.role === Role.Child);
    if (found === undefined) {
      throw new Error(`家庭 ${family} 没有孩子。`);
    }
    return found;
  }

  findFamilyMember(family: number, role: Role): PlayerTruthState | null {
    return [...this.players.values()].find((player) => player.family === family && player.role === role) ?? null;
  }

  getTeacher(): PlayerTruthState {
    const found = [...this.players.values()].find((player) => player.role === Role.Teacher);
    if (found === undefined) {
      throw new Error('对局中没有老师。');
    }
    return found;
  }

  touch(): void {
    this.revision++;
  }

  markReady(player: number, isReady: boolean): void {
    if (isReady) {
      this.readyPlayers.add(player);
    } else {
      this.readyPlayers.delete(player);
    }
    this.touch();
  }

  clearReady(): void {
    this.readyPlayers.clear();
  }

  isReady(player: number): boolean {
    return this.readyPlayers.has(player);
  }

  /** 检测并将所有 SAN == 0 的孩子所属家庭标记为停摆冻结，返回本次新增冻结的家庭数量。 */
  freezeCollapsedFamilies(): number {
    let newlyFrozen = 0;
    for (const player of this.players.values()) {
      if (
        player.role === Role.Child &&
        player.child?.san === RULES.child.sanCollapse &&
        player.family !== FAMILY_NONE &&
        !this.dropoutFamilies.has(player.family)
      ) {
        this.dropoutFamilies.add(player.family);
        newlyFrozen++;
      }
    }
    if (newlyFrozen > 0) {
      this.touch();
    }
    return newlyFrozen;
  }

  beginTurn(node: NodeId): void {
    this.currentTurn = new TurnLedger(node);
  }

  eventTriggerCount(eventId: string): number {
    return this.eventTriggers.get(eventId) ?? 0;
  }

  getAlertLevel(family: number): number {
    return this.alertLevels.get(family) ?? 0;
  }

  backupPhoneUsesValue(family: number): number {
    return this.backupPhoneUses.get(family) ?? 0;
  }

  recordBackupPhoneUse(family: number): void {
    this.backupPhoneUses.set(family, this.backupPhoneUsesValue(family) + 1);
  }

  raiseAlertLevel(family: number): void {
    this.alertLevels.set(family, Math.min(2, this.getAlertLevel(family) + 1));
    this.alertNodes.set(family, this.node);
    this.touch();
  }

  setAlertLevel(family: number, level: number): void {
    this.alertLevels.set(family, Math.min(2, Math.max(0, level)));
    this.alertNodes.set(family, this.node);
    this.touch();
  }

  decayAlertLevel(family: number): void {
    if (this.getAlertLevel(family) <= 0 || this.node - (this.alertNodes.get(family) ?? 0) < 2) {
      return;
    }
    this.alertLevels.set(family, this.getAlertLevel(family) - 1);
    this.alertNodes.set(family, this.node);
    this.touch();
  }

  recordEventTrigger(eventId: string): void {
    this.eventTriggers.set(eventId, this.eventTriggerCount(eventId) + 1);
  }

  hasDiaryEntry(node: NodeId, player: number): boolean {
    return this.diaryEntries.some((entry) => entry.node === node && entry.player === player);
  }

  recordDiary(player: number, entryId: string): void {
    this.diaryEntries.push({ node: this.node, player, entryId, gameTimeMs: this.gameTimeMs });
    this.touch();
  }

  /** 登记一次 KPI 红线检定。 */
  registerKpiRedlineCheck(belowRedline: boolean): boolean {
    if (!belowRedline) {
      this.kpiBelowRedlineTurns = 0;
      return false;
    }
    this.kpiBelowRedlineTurns++;
    if (this.kpiBelowRedlineTurns < RULES.teacher.kpiRedlineWarningTurns) {
      return false;
    }
    this.kpiBelowRedlineTurns = 0;
    return true;
  }

  setSecretPlan(plan: SecretPlan): void {
    this.secretPlans.set(plan.player, plan);
    this.touch();
  }

  clearSecretPlans(): void {
    this.secretPlans.clear();
  }

  recordTruthSnapshot(): void {
    const snapshotPlayers = new Map<number, PlayerTruthState>();
    for (const [id, player] of this.players) {
      snapshotPlayers.set(id, copyPlayerTruth(player));
    }
    this.truthTimeline.push({
      turn: this.currentTurn ?? undefined,
      actions: new Map([...this.secretPlans].map(([id, plan]) => [id, plan.entries.map(item => item.cardId)])),
      node: this.node,
      phase: this.phase,
      gameTimeMs: this.gameTimeMs,
      players: snapshotPlayers,
    });
  }
}

function createPlayer(player: PlayerSetup, archetype: ArchetypeDefinition): PlayerTruthState {
  const initial = (code: StatCode) => resolveInitial(archetype, code);

  switch (player.role) {
    case Role.Parent:
      return {
        id: player.id,
        role: player.role,
        family: player.family,
        archetypeId: archetype.id,
        parent: {
          fundK: initial(StatCode.FUND),
          salaryPerRoundK: archetype.salaryPerRoundK ?? new Dec(RULES.parent.salaryBaselineK),
          anxP: initial(StatCode.ANX_P).trunc().toNumber(),
          empP: initial(StatCode.EMP_P).trunc().toNumber(),
          extP: initial(StatCode.EXT_P).trunc().toNumber(),
        },
      };
    case Role.Child:
      return {
        id: player.id,
        role: player.role,
        family: player.family,
        archetypeId: archetype.id,
        child: {
          academic: { aca: initial(StatCode.ACA).trunc().toNumber(), rank: null, mod: 0 },
          san: initial(StatCode.SAN).trunc().toNumber(),
          self: initial(StatCode.SELF).trunc().toNumber(),
          sta: initial(StatCode.STA).trunc().toNumber(),
          trustP: initial(StatCode.TRUST_P).trunc().toNumber(),
          trustT: initial(StatCode.TRUST_T).trunc().toNumber(),
          trauma: initial(StatCode.TRAUMA).trunc().toNumber(),
        },
      };
    default:
      return {
        id: player.id,
        role: player.role,
        family: player.family,
        archetypeId: archetype.id,
        teacher: {
          kpiT: initial(StatCode.KPI_T).trunc().toNumber(),
          burnoutT: initial(StatCode.BURNOUT_T).trunc().toNumber(),
          idealT: initial(StatCode.IDEAL_T).trunc().toNumber(),
          attnT: initial(StatCode.ATTN_T).trunc().toNumber(),
        },
      };
  }
}

function resolveInitial(archetype: ArchetypeDefinition, code: StatCode): Decimal {
  const fromArchetype = archetype.stats.get(code);
  if (fromArchetype !== undefined) {
    return STATS.clamp(code, fromArchetype);
  }
  return STATS.get(code).initialValue ?? new Dec(0);
}

export type { ChildTruth, TeacherTruth };
