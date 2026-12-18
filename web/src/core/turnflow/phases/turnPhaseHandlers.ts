import type Decimal from 'decimal.js';
import { Dec } from '../../numerics/decimalMath';
import {
  Channel,
  NodeId,
  Role,
  RULES,
  StatCode,
  StatDomain,
  STATS,
  TurnPhase,
  kpiRedline,
} from '../../contracts';
import type { GameConfig, EventDefinition } from '../../config/gameConfig';
import { indicatorChanges, personalIndicators } from '../../state/turnLedger';
import { requirementsAllMatch } from '../../config/gameConfig';
import type {
  ActionCardDefinition,
  ScriptCardDefinition,
} from '../../config/gameConfig';
import { ChannelPolicy, RedPenDistortion } from '../../communication/communication';
import { CommunicationUsage } from '../../state/turnLedgerTypes';
import type { ChatMessage } from '../../communication/types';
import { DistortionGrade } from '../../communication/types';
import { applyStatDelta, readStat } from '../../state/statAccess';
import type { PlayerTruthState } from '../../state/playerTruthState';
import { StatRouting } from '../statRouting';
import { resolveTurn } from '../../actions/actionResolver';
import {
  actionSlot,
  CardPlacement,
  type ActionSlotEntry,
  type SecretPlan,
  type StatDelta,
} from '../../actions/types';
import { EventDeck } from '../../events/eventDeck';
import { ReferenceEngine } from '../../npc/referenceEngine';
import { FilterEngine } from '../../projection/filterEngine';
import {
  anxietyAfterRound,
  burnoutAfterRound,
  classGain,
  empathyAfterRound,
  examMod,
  externalPressureAfterRound,
  forgettingPenalty,
  fundAfterRound,
  idealAfterRound,
  kpiAfterRound,
  rank as computeRank,
  studyGain,
  teacherGain,
  tutorGain,
} from '../../numerics/statFormulas';
import { ok, reject, type IntentResult, type PlayerIntent } from '../../authority/types';
import type { ITurnPhaseHandler, TurnPhaseContext } from '../iTurnPhaseHandler';

function findEvent(config: GameConfig, eventId: string): EventDefinition {
  const found = [...config.nodeEvents, ...config.randomEvents].find((candidate) => candidate.id === eventId);
  if (found === undefined) {
    throw new Error(`未定义的事件：${eventId}`);
  }
  return found;
}

// ---------------- 阶段 1 · 通报与外部压迫 ----------------

export class SystemPhaseHandler implements ITurnPhaseHandler {
  readonly phase = TurnPhase.System;

  onEntered(context: TurnPhaseContext): void {
    const state = context.state;
    const ledger = state.currentTurn;
    if (ledger === null) {
      throw new Error('阶段 1 缺少回合账本。');
    }
    ledger.nodeEventId = EventDeck.getNodeEvent(state.node, context.config);
    ledger.randomEventId = EventDeck.drawRandomEvent(state, context.config, context.rng);

    for (const family of StatRouting.families(state)) {
      const parent = state.findFamilyMember(family, Role.Parent)?.parent;
      if (parent === undefined) {
        continue;
      }
      const inDebt = parent.fundK.lessThan(RULES.parent.fundDebtBelow);
      parent.fundK = fundAfterRound(parent, new Dec(0), new Dec(0), false, inDebt, state.node);
      parent.extP = externalPressureAfterRound(parent, false, state.node);

      for (const item of ReferenceEngine.applyPressure(state, context.config, family)) {
        StatRouting.apply(state, family, item);
      }
    }
    state.touch();
  }

  onIntent(player: number, intent: PlayerIntent, context: TurnPhaseContext): IntentResult {
    const state = context.state;
    const ledger = state.currentTurn;
    if (ledger === null) {
      return reject('当前回合账本不存在。');
    }
    const truth = state.findPlayer(player);
    if (truth === null) {
      return reject(`对局中不存在玩家 P${player}。`);
    }

    switch (intent.intent) {
      case 'chooseEventOption': {
        if (!isCurrentEvent(ledger.nodeEventId, ledger.randomEventId, intent.eventId)) {
          return reject(`事件 ${intent.eventId} 不属于本回合。`);
        }
        if (!hasOption(context.config, intent.eventId, truth.role, intent.optionId)) {
          return reject(`事件 ${intent.eventId} 没有 ${Role[truth.role]} 的 ${intent.optionId} 分支。`);
        }
        ledger.setChoice(intent.eventId, player, intent.optionId);
        return ok();
      }
      case 'acknowledge':
        fillDefaults(ledger, context.config, player);
        return ok();
      default:
        return reject(`${intent.intent} 不是阶段 1 的合法意图。`);
    }
  }

  onTimeout(context: TurnPhaseContext): void {
    this.fillDefaultsForAll(context);
  }

  onCompleted(context: TurnPhaseContext): void {
    this.fillDefaultsForAll(context);
  }

  private fillDefaultsForAll(context: TurnPhaseContext): void {
    const ledger = context.state.currentTurn;
    if (ledger === null) {
      return;
    }
    for (const player of context.state.players.values()) {
      fillDefaults(ledger, context.config, player.id);
    }
  }
}

function isCurrentEvent(nodeEventId: string | null, randomEventId: string | null, eventId: string): boolean {
  return nodeEventId === eventId || randomEventId === eventId;
}

function hasOption(config: GameConfig, eventId: string, role: Role, optionId: string): boolean {
  return findEvent(config, eventId).options.some((option) => option.role === role && option.id === optionId);
}

function fillDefaults(ledger: { nodeEventId: string | null; randomEventId: string | null; getChoice(id: string, player: number): string | null; setChoice(id: string, player: number, option: string): void }, config: GameConfig, player: number): void {
  for (const eventId of [ledger.nodeEventId, ledger.randomEventId]) {
    if (eventId === null || ledger.getChoice(eventId, player) !== null) {
      continue;
    }
    ledger.setChoice(eventId, player, findEvent(config, eventId).defaultOptionId);
  }
}

// ---------------- 阶段 2 · 双轨沟通与试探 ----------------

const VALUED_CARD_LIMIT = 2;
const NON_VALUED_MESSAGE_LIMIT = 2;
const TOTAL_MESSAGE_LIMIT = 4;
const UNANSWERED_TRACK_B_PENALTY = 3;
const COOLDOWN_MS = 3000;

export class CommunicationPhaseHandler implements ITurnPhaseHandler {
  readonly phase = TurnPhase.Communication;

  private readonly filter = new FilterEngine();

  onEntered(): void {
    // 无需处理。
  }

  onIntent(player: number, intent: PlayerIntent, context: TurnPhaseContext): IntentResult {
    const state = context.state;
    const ledger = state.currentTurn;
    if (ledger === null) {
      return reject('当前回合账本不存在。');
    }
    const sender = state.findPlayer(player);
    if (sender === null) {
      return reject(`对局中不存在玩家 P${player}。`);
    }
    switch (intent.intent) {
      case 'endCommunication':
        return ok();
      case 'playScriptCard':
        return this.play(intent.cardId, intent.channel, intent.phraseParts, sender, context);
      default:
        return reject(`${intent.intent} 不是阶段 2 的合法意图。`);
    }
  }

  onTimeout(): void {
    // 无需兜底。
  }

  onCompleted(context: TurnPhaseContext): void {
    const state = context.state;
    const ledger = state.currentTurn;
    if (ledger === null) {
      return;
    }
    const teacher = state.getTeacher();
    for (const parent of state.players.values()) {
      if (parent.role !== Role.Parent) {
        continue;
      }
      const asked = ledger.messages.some((message) => message.sender === parent.id && message.channel === Channel.TrackB);
      const answered = ledger.messages.some(
        (message) =>
          message.sender === teacher.id && message.channel === Channel.TrackB && message.recipients.includes(parent.id),
      );
      if (asked && !answered) {
        applyStatDelta(parent, { code: StatCode.ANX_P, delta: new Dec(UNANSWERED_TRACK_B_PENALTY) });
      }
    }
  }

  private play(cardId: string, channel: Channel, phraseParts: string[], sender: PlayerTruthState, context: TurnPhaseContext): IntentResult {
    const state = context.state;
    const ledger = state.currentTurn!;
    if (state.readyPlayerIds.has(sender.id)) {
      return reject('已点「结束沟通」，本阶段不能再发言。');
    }
    const definition = context.config.scriptCards.find((card) => card.id === cardId);
    if (definition === undefined) {
      return reject(`未定义的话术卡：${cardId}。`);
    }
    if (!definition.applicableRoles.includes(sender.role)) {
      return reject(`话术卡 ${definition.id} 不适用于 ${Role[sender.role]}。`);
    }
    if (!definition.channels.includes(channel)) {
      return reject(`话术卡 ${definition.id} 不能在${Channel[channel]}使用。`);
    }
    if (!ChannelPolicy.canSend(sender, channel, state.mode)) {
      return reject(`当前身份无权在${Channel[channel]}发言。`);
    }
    if (!requirementsAllMatch(definition.requirements, (code) => readStat(sender, code))) {
      return reject(`话术卡 ${definition.id} 的前置条件未满足。`);
    }
    const recipients = ChannelPolicy.getRecipients(sender, channel, state);
    if (recipients.length === 0) {
      return reject(`${Channel[channel]}当前没有收件人。`);
    }
    const usage = usageFor(ledger.communication, sender.id);
    const rejected = quotaRejection(usage, definition, state.gameTimeMs);
    if (rejected !== null) {
      return rejected;
    }

    const witnesses = [sender, ...recipients.map(id => state.getPlayer(id))];
    const before = witnesses.map(personalIndicators);
    applyScriptEffects(context, sender, recipients, definition);

    usage.totalMessages++;
    if (definition.isValued) {
      usage.valuedCards++;
    } else {
      usage.nonValuedMessages++;
    }
    usage.lastSentAtMs = state.gameTimeMs;

    const distortion = new Map<number, DistortionGrade>();
    for (const recipient of recipients) {
      distortion.set(
        recipient,
        RedPenDistortion.evaluate(sender, state.getPlayer(recipient), state, this.filter, false),
      );
    }
    const message: ChatMessage = {
      id: ledger.messages.length + 1,
      sender: sender.id,
      channel,
      recipients,
      scriptCardId: definition.id,
      phraseParts,
      distortion,
      changes: new Map(witnesses.map((person, i) => [person.id, indicatorChanges(before[i]!, person)])),
    };
    ledger.messages.push(message);
    return ok();
  }
}

function usageFor(map: Map<number, CommunicationUsage>, player: number): CommunicationUsage {
  let usage = map.get(player);
  if (usage === undefined) {
    usage = new CommunicationUsage();
    map.set(player, usage);
  }
  return usage;
}

function quotaRejection(usage: CommunicationUsage, card: ScriptCardDefinition, nowMs: number): IntentResult | null {
  if (usage.totalMessages >= TOTAL_MESSAGE_LIMIT) {
    return reject(`本阶段消息已达 ${TOTAL_MESSAGE_LIMIT} 条上限。`);
  }
  if (card.isValued && usage.valuedCards >= VALUED_CARD_LIMIT) {
    return reject(`带数值话术卡已达 ${VALUED_CARD_LIMIT} 张上限。`);
  }
  if (!card.isValued && usage.nonValuedMessages >= NON_VALUED_MESSAGE_LIMIT) {
    return reject(`无数值贴纸/短语已达 ${NON_VALUED_MESSAGE_LIMIT} 次上限。`);
  }
  if (usage.lastSentAtMs !== null && nowMs - usage.lastSentAtMs < COOLDOWN_MS) {
    return reject('发送冷却 3 秒未结束。');
  }
  return null;
}

function applyScriptEffects(
  context: TurnPhaseContext,
  sender: PlayerTruthState,
  recipients: readonly number[],
  card: ScriptCardDefinition,
): void {
  const state = context.state;
  let families: number[];
  if (sender.role === Role.Teacher) {
    families = [];
    for (const recipient of recipients) {
      const family = state.getPlayer(recipient).family;
      if (family !== 0 && !families.includes(family)) {
        families.push(family);
      }
    }
  } else {
    families = [sender.family];
  }

  for (const item of card.deltas) {
    if (STATS.get(item.code).domain === StatDomain.Teacher) {
      applyStatDelta(state.getTeacher(), item);
      continue;
    }
    for (const family of families) {
      if (item.code === StatCode.MOD) {
        state.currentTurn!.addExamBonus(family, 0, item.delta.toNumber());
      } else {
        StatRouting.apply(state, family, item);
      }
    }
  }
}

// ---------------- 阶段 3 · 暗置规划 ----------------

const TUTOR_CARD_ID = 'ACT-P03';
const PARENT_FALLBACK_CARD_ID = 'ACT-P04';
const CHILD_FALLBACK_CARD_ID = 'ACT-C01';
const CHILD_EXHAUSTED_FALLBACK_CARD_ID = 'ACT-C10';
const TEACHER_FALLBACK_CARD_ID = 'ACT-T01';

export class SecretActionPhaseHandler implements ITurnPhaseHandler {
  readonly phase = TurnPhase.SecretAction;

  onEntered(context: TurnPhaseContext): void {
    const { state } = context;
    for (const player of state.players.values()) {
      state.currentTurn?.before.set(player.id, personalIndicators(player));
    }
  }

  onIntent(player: number, intent: PlayerIntent, context: TurnPhaseContext): IntentResult {
    if (intent.intent !== 'lockActions') {
      return reject(`${intent.intent} 不是阶段 3 的合法意图。`);
    }
    const state = context.state;
    if (state.currentTurn === null) {
      return reject('当前回合账本不存在。');
    }
    const truth = state.findPlayer(player);
    if (truth === null) {
      return reject(`对局中不存在玩家 P${player}。`);
    }

    const budget = availableAp(truth);
    let spent = 0;
    for (const slot of intent.slots) {
      const card = context.config.actionCards.find((candidate) => candidate.id === slot.cardId);
      if (card === undefined) {
        return reject(`未定义的行动牌：${slot.cardId}。`);
      }
      if (card.role !== truth.role) {
        return reject(`行动牌 ${card.id} 不属于 ${Role[truth.role]}。`);
      }
      if (slot.placement !== card.placement) {
        return reject(`行动牌 ${card.id} 的置牌方式应为 ${CardPlacement[card.placement]}。`);
      }
      const cost = tryResolveApCost(card, slot, state.node);
      if (cost.reason !== null) {
        return reject(cost.reason);
      }
      if (slot.apCost !== cost.apCost) {
        return reject(`行动牌 ${card.id} 应消耗 ${cost.apCost} AP，申报 ${slot.apCost} AP。`);
      }
      if (!requirementsAllMatch(card.requirements, (code) => readStat(truth, code))) {
        return reject(`行动牌 ${card.id} 的前置条件未满足。`);
      }
      if (truth.parent !== undefined && isDebtLocked(truth, card)) {
        return reject(`家庭资金 ${truth.parent.fundK.toString()}K 已陷入债务危机，无法再打耗钱牌 ${card.id}。`);
      }
      spent += cost.apCost;
      if (spent > budget) {
        return reject(`本回合可用 ${budget} AP，方案已超出。`);
      }
    }

    const plan: SecretPlan = { player, entries: intent.slots, isLocked: true };
    state.setSecretPlan(plan);
    return ok();
  }

  onTimeout(context: TurnPhaseContext): void {
    const state = context.state;
    if (state.currentTurn === null) {
      return;
    }
    for (const truth of state.players.values()) {
      if (state.isPlayerFrozen(truth.id) || state.secretPlans.has(truth.id)) {
        continue;
      }
      state.setSecretPlan({ player: truth.id, entries: fillFallback(truth, context.config), isLocked: true });
    }
  }

  onCompleted(): void {
    // 无需处理。
  }
}

function availableAp(player: PlayerTruthState): number {
  if (player.role === Role.Child && player.child !== undefined && player.child.sta < RULES.actionPoints.childExhaustedBelow) {
    return RULES.actionPoints.childExhausted;
  }
  if (player.role === Role.Teacher) {
    return player.teacher?.attnT ?? RULES.actionPoints.base;
  }
  return RULES.actionPoints.base;
}

function tryResolveApCost(card: ActionCardDefinition, slot: ActionSlotEntry, node: NodeId): { apCost: number; reason: string | null } {
  if (card.id !== TUTOR_CARD_ID) {
    return { apCost: card.apCost, reason: null };
  }
  const tier = slot.tutorTierK;
  if (tier !== 3 && tier !== 6 && tier !== 10) {
    return { apCost: card.apCost, reason: `${card.id} 需要 3K / 6K / 10K 补习档位。` };
  }
  if (tier === 10 && node < NodeId.R5) {
    return { apCost: card.apCost, reason: '10K 档从高二（R5）起开放。' };
  }
  return { apCost: tier === 3 ? 1 : 2, reason: null };
}

function isDebtLocked(truth: PlayerTruthState, card: ActionCardDefinition): boolean {
  return (
    truth.parent !== undefined &&
    truth.parent.fundK.lessThan(RULES.parent.fundDebtBelow) &&
    card.deltas.some((item) => item.code === StatCode.FUND && item.delta.lessThan(0))
  );
}

function fillFallback(truth: PlayerTruthState, config: GameConfig): ActionSlotEntry[] {
  const cardId =
    truth.role === Role.Parent
      ? PARENT_FALLBACK_CARD_ID
      : truth.role === Role.Teacher
        ? TEACHER_FALLBACK_CARD_ID
        : truth.child !== undefined && truth.child.sta < RULES.actionPoints.childExhaustedBelow
          ? CHILD_EXHAUSTED_FALLBACK_CARD_ID
          : CHILD_FALLBACK_CARD_ID;

  const card = config.getActionCard(cardId);
  const budget = availableAp(truth);
  const slots: ActionSlotEntry[] = [];
  for (let spent = 0; spent + card.apCost <= budget; spent += card.apCost) {
    slots.push(actionSlot(card.id, card.placement, card.apCost));
  }
  return slots;
}

// ---------------- 阶段 4 · 明置翻牌与冲突结算 ----------------

export class RevealPhaseHandler implements ITurnPhaseHandler {
  readonly phase = TurnPhase.RevealAndResolution;

  onEntered(context: TurnPhaseContext): void {
    const state = context.state;
    const ledger = state.currentTurn;
    if (ledger === null) {
      return;
    }
    for (const family of StatRouting.families(state)) {
      state.decayAlertLevel(family);
    }
    resolveTurn(state, context.config, context.rng, ledger);
  }

  onIntent(): IntentResult {
    return ok();
  }

  onTimeout(): void {
    // 无需兜底。
  }

  onCompleted(): void {
    // 无需处理。
  }
}

// ---------------- 阶段 5 · 学业/大考结算 ----------------

export class ExamPhaseHandler implements ITurnPhaseHandler {
  readonly phase = TurnPhase.ExamAndRanking;

  onEntered(context: TurnPhaseContext): void {
    const state = context.state;
    const ledger = state.currentTurn;
    if (ledger === null) {
      return;
    }
    const distribution = context.config.getDistribution(state.node);
    const teacherTruth = state.getTeacher().teacher!;
    const teacherBaseline = ledger.teacherBaseline ?? {
      kpiT: teacherTruth.kpiT,
      burnoutT: teacherTruth.burnoutT,
      idealT: teacherTruth.idealT,
      attnT: teacherTruth.attnT,
    };

    for (const family of StatRouting.families(state)) {
      const child = state.findFamilyMember(family, Role.Child)?.child;
      if (child === undefined) {
        continue;
      }
      const baseline = ledger.childBaselines.get(family) ?? {
        academic: { aca: child.academic.aca, rank: child.academic.rank, mod: child.academic.mod },
        san: child.san,
        self: child.self,
        sta: child.sta,
        trustP: child.trustP,
        trustT: child.trustT,
        trauma: child.trauma,
      };
      const input = ledger.academics.get(family) ?? {
        studyAp: 0,
        restAp: 0,
        tutorK: new Dec(0),
        classAp: 0,
        focusAp: 0,
        lifeAp: 0,
        extraAca: 0,
        extraMod: 0,
        tutorFrustrated: false,
      };

      const collapsed = child.san === RULES.child.sanCollapse;
      const bonus = ledger.examBonuses.get(family);
      const aca = collapsed ? baseline.academic.aca : settleAca(state.node, baseline,
        { ...input, extraAca: input.extraAca + (bonus?.aca ?? 0) }, teacherBaseline);
      const mod = collapsed ? 0 : Math.min(30, Math.max(-50, examMod(child, context.rng) + input.extraMod + (bonus?.mod ?? 0)));
      const rank = collapsed || aca === 0 ? 50 : computeRank(aca, mod, distribution);

      child.academic.aca = aca;
      child.academic.mod = mod;
      child.academic.rank = rank;

      ledger.examReports.set(family, {
        aca,
        acaDelta: aca - baseline.academic.aca,
        mod,
        rank,
        linSiyuanAca: distribution.linSiyuanAca,
        linSiyuanRank: distribution.linSiyuanRank,
      });
    }
  }

  onIntent(): IntentResult {
    return ok();
  }

  onTimeout(): void {
    // 无需兜底。
  }

  onCompleted(): void {
    // 无需处理。
  }
}

function settleAca(
  node: NodeId,
  baseline: import('../../state/playerTruthState').ChildTruth,
  input: import('../../state/turnLedgerTypes').TurnAcademicInput,
  teacherBaseline: { kpiT: number; burnoutT: number; idealT: number; attnT: number },
): number {
  const study = studyGain(input.studyAp, baseline);
  let tutor = tutorGain(input.tutorK, baseline);
  if (input.tutorFrustrated) {
    tutor = Math.min(3, tutor);
  }
  const teacherGainValue = teacherGain(input.focusAp, baseline, teacherBaseline);
  const value =
    baseline.academic.aca +
    study +
    tutor +
    teacherGainValue +
    classGain(input.classAp) -
    forgettingPenalty(node) +
    input.extraAca;
  return Math.min(750, Math.max(0, value));
}

// ---------------- 阶段 6 · 余韵与认知滤镜更新 ----------------

const DEBT_SHOCK_EXT = 12;
const KPI_WARNING_BURNOUT = 10;

export class AftermathPhaseHandler implements ITurnPhaseHandler {
  readonly phase = TurnPhase.Aftermath;

  onEntered(context: TurnPhaseContext): void {
    const state = context.state;
    const ledger = state.currentTurn;
    if (ledger === null) {
      return;
    }
    const teacherTruth = state.getTeacher().teacher!;
    const teacherBaseline = ledger.teacherBaseline ?? {
      kpiT: teacherTruth.kpiT,
      burnoutT: teacherTruth.burnoutT,
      idealT: teacherTruth.idealT,
      attnT: teacherTruth.attnT,
    };
    let classAp = 0;
    let lifeAp = 0;
    let worstRank = 0;

    for (const family of StatRouting.families(state)) {
      const parent = state.findFamilyMember(family, Role.Parent)?.parent;
      if (parent === undefined) {
        continue;
      }
      const input = ledger.academics.get(family);
      if (input !== undefined) {
        classAp = Math.max(classAp, input.classAp);
        lifeAp = Math.max(lifeAp, input.lifeAp);
      }
      const rank = ledger.examReports.get(family)?.rank ?? 50;
      worstRank = Math.max(worstRank, rank);

      const empathy = empathyAfterRound(parent, new Dec(0));
      if (parent.fundK.lessThan(RULES.parent.fundDebtBelow)) {
        parent.extP = Math.min(100, Math.max(0, parent.extP + DEBT_SHOCK_EXT));
      }
      parent.anxP = anxietyAfterRound(parent, rank, new Dec(0), new Dec(0));
      parent.empP = empathy;
    }

    settleTeacher(state, teacherBaseline, classAp, lifeAp, worstRank);
    state.touch();
  }

  onIntent(player: number, intent: PlayerIntent, context: TurnPhaseContext): IntentResult {
    const state = context.state;
    const truth = state.findPlayer(player);
    if (truth === null) {
      return reject(`对局中不存在玩家 P${player}。`);
    }
    if (intent.intent === 'proceedToNextNode') {
      return ok();
    }
    if (intent.intent === 'writeDiary') {
      if (truth.role !== Role.Child) {
        return reject('只有孩子可以写加密日记。');
      }
      if (intent.entryId.trim().length === 0) {
        return reject('日记碎片编号不能为空。');
      }
      if (state.hasDiaryEntry(state.node, player)) {
        return reject('本回合已写过加密日记，每回合只能写 1 条。');
      }
      state.recordDiary(player, intent.entryId);
      return ok();
    }
    return reject(`${intent.intent} 不是阶段 6 的合法意图。`);
  }

  onTimeout(): void {
    // 无需兜底。
  }

  onCompleted(): void {
    // 无需处理。
  }
}

function settleTeacher(
  state: import('../../state/authoritativeGameState').AuthoritativeGameState,
  baseline: { kpiT: number; burnoutT: number; idealT: number; attnT: number },
  classAp: number,
  lifeAp: number,
  worstRank: number,
): void {
  const teacher = state.getTeacher().teacher!;
  const anchor = {
    kpiT: teacher.kpiT,
    burnoutT: baseline.burnoutT,
    idealT: teacher.idealT,
    attnT: teacher.attnT,
  };
  const collapsed = state.hasChildAtCollapse;
  const kpi = kpiAfterRound(anchor, classAp, worstRank, collapsed);
  let burnout = burnoutAfterRound(teacher, lifeAp, new Dec(0));
  if (state.registerKpiRedlineCheck(kpi < kpiRedline(state.node))) {
    burnout = Math.min(100, Math.max(0, burnout + KPI_WARNING_BURNOUT));
  }
  teacher.kpiT = kpi;
  teacher.burnoutT = burnout;
  teacher.idealT = idealAfterRound(anchor, new Dec(0));
}

// ---------------- 默认装配 ----------------

export class TurnPhaseHandlers {
  static createDefault(): ITurnPhaseHandler[] {
    return [
      new SystemPhaseHandler(),
      new CommunicationPhaseHandler(),
      new SecretActionPhaseHandler(),
      new RevealPhaseHandler(),
      new ExamPhaseHandler(),
      new AftermathPhaseHandler(),
    ];
  }
}
