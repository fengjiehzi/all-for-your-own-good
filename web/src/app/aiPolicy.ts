import { Channel, MatchMode, NodeId, Role, StatCode } from '../core/contracts';
import type { GameConfig, RequirementGroup } from '../core/config/gameConfig';
import { requirementsAllMatch } from '../core/config/gameConfig';
import { actionSlot, type ActionSlotEntry, type StatDelta } from '../core/actions/types';
import type { ProjectedView } from '../core/projection/projectedViews';
import type { PlayerIntent } from '../core/authority/types';

/**
 * 本地 AI 补位策略（M2 口径）。
 *
 * C# `TakeoverAi` 目前是未实现骨架，本文件为其在纯静态版中的确定性补位实现：
 * 仅读取该席位自己的 ProjectedView 与公开配置表，不接触任何他方真值；
 * 决策按玩家编号与回合编号取模，保证同种子回放完全一致。
 */
export function chooseAiIntents(
  player: number,
  view: ProjectedView,
  config: GameConfig,
  mode: MatchMode,
): PlayerIntent[] {
  switch (view.phase) {
    case 'System':
      return chooseSystemIntents(player, view, config);
    case 'Communication':
      return chooseCommunicationIntents(player, view, config, mode);
    case 'SecretAction':
      return [chooseActionLock(player, view, config)];
    case 'RevealAndResolution':
      return [{ intent: 'skipPlayback' }];
    case 'ExamAndRanking':
      return [{ intent: 'dismissReport' }];
    case 'Aftermath': {
      const intents: PlayerIntent[] = [];
      if (view.role === 'Child') {
        intents.push({ intent: 'writeDiary', entryId: `AI-${NodeId[view.round]}` });
      }
      intents.push({ intent: 'proceedToNextNode' });
      return intents;
    }
    case 'VolunteerLockIn':
      return chooseVolunteerIntents(view);
    default:
      return [];
  }
}

function chooseSystemIntents(player: number, view: ProjectedView, config: GameConfig): PlayerIntent[] {
  const event = config.getNodeEvent(view.round);
  const options = event.options.filter((option) => option.role === roleOf(view));
  if (options.length === 0) {
    return [{ intent: 'acknowledge' }];
  }
  // 优先选择不会进一步伤害孩子心理指标的温和选项；没有时退回默认顺序。
  const safeOptions = options.filter((option) => isChildHarmless(option.deltas));
  const pool = safeOptions.length > 0 ? safeOptions : options;
  const index = Math.abs(view.round + player) % pool.length;
  const picked = pool[index];
  if (picked === undefined) {
    return [{ intent: 'acknowledge' }];
  }
  return [
    { intent: 'chooseEventOption', eventId: event.id, optionId: picked.id },
    { intent: 'acknowledge' },
  ];
}

function chooseCommunicationIntents(
  player: number,
  view: ProjectedView,
  config: GameConfig,
  mode: MatchMode,
): PlayerIntent[] {
  const role = roleOf(view);
  const candidates = config.scriptCards.filter(
    (card) =>
      card.applicableRoles.includes(role) &&
      card.channels.some((channel) => channelAllowed(role, channel, mode)) &&
      isChildHarmless(card.deltas) &&
      requirementsReadable(view, card.requirements) &&
      requirementsAllMatch(card.requirements, (code) => readSelf(view, code)),
  );
  if (candidates.length === 0) {
    return [{ intent: 'endCommunication' }];
  }
  const card = candidates[Math.abs(view.round + player) % candidates.length];
  if (card === undefined) {
    return [{ intent: 'endCommunication' }];
  }
  const channel = card.channels.find((candidate) => channelAllowed(role, candidate, mode));
  if (channel === undefined) {
    return [{ intent: 'endCommunication' }];
  }
  return [
    { intent: 'playScriptCard', cardId: card.id, channel, phraseParts: [card.line] },
    { intent: 'endCommunication' },
  ];
}

function chooseActionLock(_player: number, view: ProjectedView, config: GameConfig): PlayerIntent {
  const role = roleOf(view);
  const budget = actionBudget(view);
  const cards = config.actionCards
    .filter(
      (card) =>
        card.role === role &&
        card.id !== 'ACT-P03' &&
        isChildHarmless(card.deltas) &&
        requirementsReadable(view, card.requirements) &&
        requirementsAllMatch(card.requirements, (code) => readSelf(view, code)),
    )
    .sort((left, right) => left.id.localeCompare(right.id));

  const slots: ActionSlotEntry[] = [];
  let spent = 0;
  for (const card of cards) {
    if (slots.length >= 4) {
      break;
    }
    if (spent + card.apCost > budget) {
      continue;
    }
    slots.push(actionSlot(card.id, card.placement, card.apCost));
    spent += card.apCost;
  }
  return { intent: 'lockActions', slots };
}

export function chooseVolunteerIntents(view: ProjectedView): PlayerIntent[] {
  switch (view.role) {
    case 'Child': {
      const self = typeof view.selfState.SELF === 'number' ? view.selfState.SELF : 0;
      return [{ intent: 'submitVolunteerOption', optionSelf: self > 0 }];
    }
    case 'Parent': {
      const anx = typeof view.selfState.ANX_P === 'number' ? view.selfState.ANX_P : 0;
      return anx >= 70 ? [{ intent: 'forceLockVolunteer' }] : [];
    }
    default:
      return [{ intent: 'endorseVolunteer', respectStudent: view.selfState.IDEAL_T >= 50 }];
  }
}

function roleOf(view: ProjectedView): Role {
  if (view.role === 'Parent') {
    return Role.Parent;
  }
  if (view.role === 'Child') {
    return Role.Child;
  }
  return Role.Teacher;
}

function actionBudget(view: ProjectedView): number {
  if (view.role === 'Child') {
    return typeof view.selfState.MAX_AP === 'number' ? view.selfState.MAX_AP : 3;
  }
  if (view.role === 'Teacher') {
    return typeof view.selfState.ATTN_T === 'number' ? view.selfState.ATTN_T : 3;
  }
  return 3;
}

/** 只读取本视角可见指标；不可见指标按 0 处理（宁可保守弃牌，也不泄露真值）。 */
function readSelf(view: ProjectedView, code: StatCode): number {
  if (view.role === 'Parent') {
    switch (code) {
      case StatCode.FUND:
        return view.selfState.FUND_K;
      case StatCode.ANX_P:
        return view.selfState.ANX_P;
      case StatCode.EMP_P:
        return view.selfState.EMP_P;
      case StatCode.EXT_P:
        return view.selfState.EXT_P;
      default:
        return 0;
    }
  }
  if (view.role === 'Child') {
    switch (code) {
      case StatCode.SAN:
        return view.selfState.SAN;
      case StatCode.SELF:
        return view.selfState.SELF;
      case StatCode.STA:
        return view.selfState.STA;
      case StatCode.TRUST_P:
        return view.selfState.TRUST_P;
      case StatCode.TRUST_T:
        return view.selfState.TRUST_T;
      case StatCode.TRAUMA:
        return view.selfState.TRAUMA;
      default:
        return 0;
    }
  }
  switch (code) {
    case StatCode.KPI_T:
      return view.selfState.KPI_T;
    case StatCode.BURNOUT_T:
      return view.selfState.BURNOUT_T;
    case StatCode.IDEAL_T:
      return view.selfState.IDEAL_T;
    case StatCode.ATTN_T:
      return view.selfState.ATTN_T;
    default:
      return 0;
  }
}

/** 所有条件引用的指标都必须在本视角可见，否则不能用 0 冒充真值去试探。 */
function requirementsReadable(view: ProjectedView, groups: readonly RequirementGroup[]): boolean {
  for (const group of groups) {
    for (const condition of group.anyOf) {
      if (!canReadSelf(view, condition.code)) {
        return false;
      }
    }
  }
  return true;
}

function canReadSelf(view: ProjectedView, code: StatCode): boolean {
  if (view.role === 'Parent') {
    return code === StatCode.FUND || code === StatCode.ANX_P || code === StatCode.EMP_P || code === StatCode.EXT_P;
  }
  if (view.role === 'Child') {
    return (
      code === StatCode.SAN ||
      code === StatCode.SELF ||
      code === StatCode.STA ||
      code === StatCode.TRUST_P ||
      code === StatCode.TRUST_T ||
      code === StatCode.TRAUMA
    );
  }
  return code === StatCode.KPI_T || code === StatCode.BURNOUT_T || code === StatCode.IDEAL_T || code === StatCode.ATTN_T;
}

/** 判定一组数值变动是否会进一步伤害孩子的心理指标。 */
function isChildHarmless(deltas: readonly StatDelta[]): boolean {  for (const item of deltas) {
    if (item.code === StatCode.TRAUMA) {
      if (item.delta.greaterThan(0)) {
        return false;
      }
      continue;
    }
    const isChildDomain =
      item.code === StatCode.SAN ||
      item.code === StatCode.SELF ||
      item.code === StatCode.STA ||
      item.code === StatCode.TRUST_P ||
      item.code === StatCode.TRUST_T;
    if (isChildDomain && item.delta.lessThan(0)) {
      return false;
    }
  }
  return true;
}

function channelAllowed(role: Role, channel: Channel, mode: MatchMode): boolean {  const isParentOrTeacher = role === Role.Parent || role === Role.Teacher;
  const isParentOrChild = role === Role.Parent || role === Role.Child;
  switch (channel) {
    case Channel.TrackA:
      return true;
    case Channel.TrackB:
      return mode === MatchMode.Standard3 && isParentOrTeacher;
    case Channel.TrackC:
      return role === Role.Child;
    case Channel.TrackAHome:
      return mode === MatchMode.Extended5 && isParentOrChild;
    case Channel.TrackAExt:
    case Channel.TrackBDual:
      return mode === MatchMode.Extended5 && isParentOrTeacher;
    case Channel.TrackCPeer:
      return mode === MatchMode.Extended5 && role === Role.Child;
    default:
      return false;
  }
}
