import type Decimal from 'decimal.js';
import {
  Channel,
  CompareOp,
  NodeId,
  Role,
  StatCode,
  STATS,
  runsTurnPhases,
  ALL_NODES,
} from '../contracts';
import { CardPlacement, RevealPriority, type StatDelta } from '../actions/types';
import { Dec } from '../numerics/decimalMath';

import archetypesRaw from '@data/archetypes.json';
import classDistributionRaw from '@data/balance/class_distribution.json';
import actionCardsRaw from '@data/action_cards.json';
import nodeEventsRaw from '@data/node_events.json';
import randomEventsRaw from '@data/random_events.json';
import scriptCardsRaw from '@data/script_cards.json';

/** 配置表缺失或条目数与契约不符。 */
export class ConfigException extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigException';
  }
}

export interface ArchetypeDefinition {
  id: string;
  role: Role;
  name: string;
  stats: Map<StatCode, Decimal>;
  salaryPerRoundK: Decimal | null;
}

export interface ClassDistributionRow {
  node: NodeId;
  mean: number;
  stdDev: number;
  linSiyuanAca: number;
  linSiyuanRank: number;
  kpiRedline: number | null;
}

export interface StatCondition {
  code: StatCode;
  op: CompareOp;
  value: number;
}

/** 条件组：组内任意一条成立即满足；多个组之间取交集。 */
export interface RequirementGroup {
  anyOf: StatCondition[];
}

export function conditionSatisfied(condition: StatCondition, actual: number): boolean {
  switch (condition.op) {
    case CompareOp.Gte:
      return actual >= condition.value;
    case CompareOp.Lte:
      return actual <= condition.value;
    case CompareOp.Gt:
      return actual > condition.value;
    case CompareOp.Lt:
      return actual < condition.value;
    default:
      return actual === condition.value;
  }
}

export function requirementAnyMatches(group: RequirementGroup, read: (code: StatCode) => number): boolean {
  return group.anyOf.length > 0 && group.anyOf.some((condition) => conditionSatisfied(condition, read(condition.code)));
}

export function requirementsAllMatch(groups: readonly RequirementGroup[], read: (code: StatCode) => number): boolean {
  return groups.every((group) => requirementAnyMatches(group, read));
}

export interface ActionCardDefinition {
  id: string;
  name: string;
  role: Role;
  placement: CardPlacement;
  apCost: number;
  priority: RevealPriority;
  tutorTierK: number;
  studyAp: number;
  restAp: number;
  classAp: number;
  focusAp: number;
  lifeAp: number;
  rentK: number;
  overtime: boolean;
  deltas: StatDelta[];
  requirements: RequirementGroup[];
  conflictTag: string | null;
  note: string | null;
}

export interface EventOption {
  id: string;
  role: Role;
  label: string;
  deltas: StatDelta[];
  note: string | null;
}

export interface EventDefinition {
  id: string;
  title: string;
  node: NodeId | null;
  windowFrom: NodeId | null;
  windowTo: NodeId | null;
  onlyNodes: NodeId[] | null;
  requirements: RequirementGroup[];
  options: EventOption[];
  defaultOptionId: string;
  mutuallyExclusiveWith: string[];
  maxTriggersPerMatch: number;
}

export function getEventOption(definition: EventDefinition, role: Role, optionId: string): EventOption {
  const found = definition.options.find((option) => option.role === role && option.id === optionId);
  if (found === undefined) {
    throw new ConfigException(`事件 ${definition.id} 没有 ${Role[role]} 的 ${optionId} 分支。`);
  }
  return found;
}

export interface ScriptCardDefinition {
  id: string;
  applicableRoles: Role[];
  channels: Channel[];
  line: string;
  overtIntent: string;
  trueEffect: string;
  deltas: StatDelta[];
  isValued: boolean;
  canDistort: boolean;
  requirements: RequirementGroup[];
}

// ---------------- 原始 JSON 结构 ----------------

interface RawDelta {
  code: string;
  delta: number;
}

interface RawCondition {
  code: string;
  op: string;
  value: number;
}

interface RawGroup {
  anyOf: RawCondition[];
}

interface RawOption {
  id: string;
  role: string;
  label: string;
  deltas: RawDelta[];
  note?: string | null;
}

interface RawArchetype {
  id: string;
  role: string;
  name: string;
  stats: Record<string, number>;
  salaryPerRoundK?: number | null;
}

interface RawClassRow {
  node: string;
  mean: number;
  stdDev: number;
  linSiyuanAca: number;
  linSiyuanRank: number;
  kpiRedline?: number | null;
}

interface RawActionCard {
  id: string;
  name: string;
  role: string;
  placement: string;
  apCost: number;
  priority: string;
  tutorTierK?: number;
  studyAp?: number;
  restAp?: number;
  classAp?: number;
  focusAp?: number;
  lifeAp?: number;
  rentK?: number;
  overtime?: boolean;
  deltas?: RawDelta[];
  requirements?: RawGroup[];
  conflictTag?: string | null;
  note?: string | null;
}

interface RawEvent {
  id: string;
  title: string;
  node?: string | null;
  windowFrom?: string | null;
  windowTo?: string | null;
  onlyNodes?: string[] | null;
  requirements?: RawGroup[];
  options: RawOption[];
  defaultOptionId?: string;
  mutuallyExclusiveWith?: string[];
  maxTriggersPerMatch?: number;
}

interface RawScriptCard {
  id: string;
  applicableRoles: string[];
  channels: string[];
  line: string;
  overtIntent: string;
  trueEffect: string;
  deltas?: RawDelta[];
  isValued?: boolean;
  canDistort?: boolean;
  requirements?: RawGroup[];
}

// ---------------- 名称 → 枚举 ----------------

const ROLE_BY_NAME: Record<string, Role> = {
  Parent: Role.Parent,
  Child: Role.Child,
  Teacher: Role.Teacher,
};

const STAT_BY_NAME: Record<string, StatCode> = {};
for (const definition of STATS.all) {
  STAT_BY_NAME[StatCode[definition.code]] = definition.code;
}

const NODE_BY_NAME: Record<string, NodeId> = {};
for (const node of ALL_NODES) {
  NODE_BY_NAME[NodeId[node]] = node;
}

const PLACEMENT_BY_NAME: Record<string, CardPlacement> = {
  Hidden: CardPlacement.Hidden,
  Open: CardPlacement.Open,
};

const PRIORITY_BY_NAME: Record<string, RevealPriority> = {
  P1: RevealPriority.P1,
  P2: RevealPriority.P2,
  P3: RevealPriority.P3,
  P4: RevealPriority.P4,
};

const OP_BY_NAME: Record<string, CompareOp> = {
  Gte: CompareOp.Gte,
  Lte: CompareOp.Lte,
  Gt: CompareOp.Gt,
  Lt: CompareOp.Lt,
  Eq: CompareOp.Eq,
};

const CHANNEL_BY_NAME: Record<string, Channel> = {};
for (const channel of [
  Channel.TrackA,
  Channel.TrackB,
  Channel.TrackC,
  Channel.TrackAExt,
  Channel.TrackBDual,
  Channel.TrackCPeer,
  Channel.TrackAHome,
]) {
  CHANNEL_BY_NAME[Channel[channel]] = channel;
}

function lookup<T>(map: Record<string, T>, name: string, what: string): T {
  const value = map[name];
  if (value === undefined) {
    throw new ConfigException(`未知的${what}：${name}`);
  }
  return value;
}

function parseDeltas(raw: RawDelta[] | undefined): StatDelta[] {
  return (raw ?? []).map((item) => ({
    code: lookup(STAT_BY_NAME, item.code, '指标代号'),
    delta: new Dec(item.delta),
  }));
}

function parseGroups(raw: RawGroup[] | undefined): RequirementGroup[] {
  return (raw ?? []).map((group) => ({
    anyOf: group.anyOf.map((condition) => ({
      code: lookup(STAT_BY_NAME, condition.code, '指标代号'),
      op: lookup(OP_BY_NAME, condition.op, '比较符'),
      value: condition.value,
    })),
  }));
}

function parseOption(raw: RawOption): EventOption {
  return {
    id: raw.id,
    role: lookup(ROLE_BY_NAME, raw.role, '阵营'),
    label: raw.label,
    deltas: parseDeltas(raw.deltas),
    note: raw.note ?? null,
  };
}

function parseEvent(raw: RawEvent): EventDefinition {
  return {
    id: raw.id,
    title: raw.title,
    node: raw.node != null ? lookup(NODE_BY_NAME, raw.node, '节点') : null,
    windowFrom: raw.windowFrom != null ? lookup(NODE_BY_NAME, raw.windowFrom, '节点') : null,
    windowTo: raw.windowTo != null ? lookup(NODE_BY_NAME, raw.windowTo, '节点') : null,
    onlyNodes: raw.onlyNodes != null ? raw.onlyNodes.map((node) => lookup(NODE_BY_NAME, node, '节点')) : null,
    requirements: parseGroups(raw.requirements),
    options: raw.options.map(parseOption),
    defaultOptionId: raw.defaultOptionId ?? 'A',
    mutuallyExclusiveWith: raw.mutuallyExclusiveWith ?? [],
    maxTriggersPerMatch: raw.maxTriggersPerMatch ?? 0,
  };
}

function uniqueBy<T>(items: readonly T[], key: (item: T) => string, table: string): Map<string, T> {
  const result = new Map<string, T>();
  for (const item of items) {
    const itemKey = key(item);
    if (result.has(itemKey)) {
      throw new ConfigException(`${table}存在重复键：${itemKey}。`);
    }
    result.set(itemKey, item);
  }
  return result;
}

export class GameConfig {
  static readonly archetypeCount = 9;
  static readonly classDistributionRowCount = 13;
  static readonly actionCardCount = 36;
  static readonly nodeEventCount = 12;
  static readonly randomEventCount = 24;
  static readonly scriptCardCount = 30;

  readonly archetypes: ArchetypeDefinition[];
  readonly classDistribution: ClassDistributionRow[];
  readonly actionCards: ActionCardDefinition[];
  readonly nodeEvents: EventDefinition[];
  readonly randomEvents: EventDefinition[];
  readonly scriptCards: ScriptCardDefinition[];

  private readonly distributionByNode: Map<NodeId, ClassDistributionRow>;
  private readonly actionCardsById: Map<string, ActionCardDefinition>;
  private readonly nodeEventsByNode: Map<NodeId, EventDefinition>;
  private readonly scriptCardsById: Map<string, ScriptCardDefinition>;

  private constructor(parts: {
    archetypes: ArchetypeDefinition[];
    classDistribution: ClassDistributionRow[];
    actionCards: ActionCardDefinition[];
    nodeEvents: EventDefinition[];
    randomEvents: EventDefinition[];
    scriptCards: ScriptCardDefinition[];
  }) {
    if (parts.archetypes.length !== GameConfig.archetypeCount) {
      throw new ConfigException(`角色原型应为 ${GameConfig.archetypeCount} 套，实际 ${parts.archetypes.length} 套。`);
    }
    if (parts.classDistribution.length !== GameConfig.classDistributionRowCount) {
      throw new ConfigException(`班级分布应为 ${GameConfig.classDistributionRowCount} 行（R0–R12），实际 ${parts.classDistribution.length} 行。`);
    }
    if (parts.actionCards.length !== GameConfig.actionCardCount) {
      throw new ConfigException(`行动牌应为 ${GameConfig.actionCardCount} 张，实际 ${parts.actionCards.length} 张。`);
    }
    if (parts.nodeEvents.length !== GameConfig.nodeEventCount) {
      throw new ConfigException(`固定节点事件应为 ${GameConfig.nodeEventCount} 个，实际 ${parts.nodeEvents.length} 个。`);
    }
    if (parts.randomEvents.length !== GameConfig.randomEventCount) {
      throw new ConfigException(`随机事件应为 ${GameConfig.randomEventCount} 个，实际 ${parts.randomEvents.length} 个。`);
    }
    if (parts.scriptCards.length !== GameConfig.scriptCardCount) {
      throw new ConfigException(`话术卡应为 ${GameConfig.scriptCardCount} 张，实际 ${parts.scriptCards.length} 张。`);
    }

    this.archetypes = parts.archetypes;
    this.classDistribution = parts.classDistribution;
    this.actionCards = parts.actionCards;
    this.nodeEvents = parts.nodeEvents;
    this.randomEvents = parts.randomEvents;
    this.scriptCards = parts.scriptCards;

    this.distributionByNode = new Map(parts.classDistribution.map((row) => [row.node, row]));
    this.actionCardsById = uniqueBy(parts.actionCards, (card) => card.id, '行动牌');
    this.nodeEventsByNode = new Map<NodeId, EventDefinition>();
    for (const nodeEvent of parts.nodeEvents) {
      if (nodeEvent.node === null) {
        throw new ConfigException(`固定节点事件 ${nodeEvent.id} 缺少节点。`);
      }
      if (this.nodeEventsByNode.has(nodeEvent.node)) {
        throw new ConfigException(`固定节点事件存在重复键：${nodeEvent.node}。`);
      }
      this.nodeEventsByNode.set(nodeEvent.node, nodeEvent);
    }
    this.scriptCardsById = uniqueBy(parts.scriptCards, (card) => card.id, '话术卡');
  }

  private static cached: GameConfig | null = null;

  /** 读取仓库根目录 data/*.json（构建期由 Vite / tsconfig 别名直接内联）。 */
  static loadDefault(): GameConfig {
    if (GameConfig.cached !== null) {
      return GameConfig.cached;
    }

    const archetypes = (archetypesRaw as unknown as RawArchetype[]).map((raw) => ({
      id: raw.id,
      role: lookup(ROLE_BY_NAME, raw.role, '阵营'),
      name: raw.name,
      stats: new Map(
        Object.entries(raw.stats).map(([code, value]) => [lookup(STAT_BY_NAME, code, '指标代号'), new Dec(value)] as const),
      ),
      salaryPerRoundK: raw.salaryPerRoundK != null ? new Dec(raw.salaryPerRoundK) : null,
    }));

    const classDistribution = (classDistributionRaw as unknown as RawClassRow[]).map((raw) => ({
      node: lookup(NODE_BY_NAME, raw.node, '节点'),
      mean: raw.mean,
      stdDev: raw.stdDev,
      linSiyuanAca: raw.linSiyuanAca,
      linSiyuanRank: raw.linSiyuanRank,
      kpiRedline: raw.kpiRedline ?? null,
    }));

    const actionCards = (actionCardsRaw as unknown as RawActionCard[]).map((raw) => ({
      id: raw.id,
      name: raw.name,
      role: lookup(ROLE_BY_NAME, raw.role, '阵营'),
      placement: lookup(PLACEMENT_BY_NAME, raw.placement, '置牌方式'),
      apCost: raw.apCost,
      priority: lookup(PRIORITY_BY_NAME, raw.priority, '翻牌顺位'),
      tutorTierK: raw.tutorTierK ?? 0,
      studyAp: raw.studyAp ?? 0,
      restAp: raw.restAp ?? 0,
      classAp: raw.classAp ?? 0,
      focusAp: raw.focusAp ?? 0,
      lifeAp: raw.lifeAp ?? 0,
      rentK: raw.rentK ?? 0,
      overtime: raw.overtime ?? false,
      deltas: parseDeltas(raw.deltas),
      requirements: parseGroups(raw.requirements),
      conflictTag: raw.conflictTag ?? null,
      note: raw.note ?? null,
    }));

    const nodeEvents = (nodeEventsRaw as unknown as RawEvent[]).map(parseEvent);
    const randomEvents = (randomEventsRaw as unknown as RawEvent[]).map(parseEvent);

    const scriptCards = (scriptCardsRaw as unknown as RawScriptCard[]).map((raw) => ({
      id: raw.id,
      applicableRoles: raw.applicableRoles.map((role) => lookup(ROLE_BY_NAME, role, '阵营')),
      channels: raw.channels.map((channel) => lookup(CHANNEL_BY_NAME, channel, '轨道')),
      line: raw.line,
      overtIntent: raw.overtIntent,
      trueEffect: raw.trueEffect,
      deltas: parseDeltas(raw.deltas),
      isValued: raw.isValued ?? true,
      canDistort: raw.canDistort ?? true,
      requirements: parseGroups(raw.requirements),
    }));

    GameConfig.cached = new GameConfig({
      archetypes,
      classDistribution,
      actionCards,
      nodeEvents,
      randomEvents,
      scriptCards,
    });
    return GameConfig.cached;
  }

  getActionCard(id: string): ActionCardDefinition {
    const found = this.actionCardsById.get(id);
    if (found === undefined) {
      throw new ConfigException(`未定义的行动牌：${id}`);
    }
    return found;
  }

  getNodeEvent(node: NodeId): EventDefinition {
    const found = this.nodeEventsByNode.get(node);
    if (found === undefined) {
      throw new ConfigException(`节点 ${NodeId[node]} 没有固定事件。`);
    }
    return found;
  }

  getScriptCard(id: string): ScriptCardDefinition {
    const found = this.scriptCardsById.get(id);
    if (found === undefined) {
      throw new ConfigException(`未定义的话术卡：${id}`);
    }
    return found;
  }

  getArchetype(id: string): ArchetypeDefinition {
    const found = this.archetypes.find((archetype) => archetype.id === id);
    if (found === undefined) {
      throw new ConfigException(`未定义的角色原型：${id}`);
    }
    return found;
  }

  archetypesFor(role: Role): ArchetypeDefinition[] {
    return this.archetypes.filter((archetype) => archetype.role === role);
  }

  /** 取某节点的班级分布基准；R13 沿用 R12。 */
  getDistribution(node: NodeId): ClassDistributionRow {
    const target = runsTurnPhases(node) || node === NodeId.R0 ? node : NodeId.R12;
    const found = this.distributionByNode.get(target);
    if (found === undefined) {
      throw new ConfigException(`缺少节点 ${NodeId[target]} 的班级分布。`);
    }
    return found;
  }
}
