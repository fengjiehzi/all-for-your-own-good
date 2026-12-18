import type Decimal from 'decimal.js';
import { Dec, truncateToInt } from '../numerics/decimalMath';
import { Role, StatCode, StatDomain, STATS } from '../contracts';
import type { GameConfig } from '../config/gameConfig';
import type { IGameRng } from '../rng/seededRng';
import type { AuthoritativeGameState } from '../state/authoritativeGameState';
import type { TurnLedger } from '../state/turnLedger';
import type { ChildTruth } from '../state/playerTruthState';
import { StatRouting } from '../turnflow/statRouting';
import { applyStatDelta } from '../state/statAccess';
import {
  ConflictId,
  type RevealEntry,
  type SecretPlan,
  type SketchResult,
  type StatDelta,
} from './types';
import { sanityAfterRound, selfAfterRound, staminaAfterRound } from '../numerics/statFormulas';

/** 按 P1→P4 顺位排出翻牌顺序；同顺位按玩家编号，保证同种子可复现。 */
export function orderReveals(plans: ReadonlyMap<number, SecretPlan>, config: GameConfig): RevealEntry[] {
  const entries: RevealEntry[] = [];
  for (const plan of plans.values()) {
    for (const entry of plan.entries) {
      entries.push({ player: plan.player, entry });
    }
  }
  return entries.sort((left, right) => {
    const priorityDiff = config.getActionCard(left.entry.cardId).priority - config.getActionCard(right.entry.cardId).priority;
    if (priorityDiff !== 0) {
      return priorityDiff;
    }
    if (left.player !== right.player) {
      return left.player - right.player;
    }
    return left.entry.cardId < right.entry.cardId ? -1 : left.entry.cardId > right.entry.cardId ? 1 : 0;
  });
}

/** 结算整回合的明置翻牌：事件、行动牌、冲突与孩子身心状态。 */
export function resolveTurn(state: AuthoritativeGameState, config: GameConfig, rng: IGameRng, ledger: TurnLedger): void {
  new TurnResolution(state, config, rng, ledger).run();
}

function delta(code: StatCode, value: number): StatDelta {
  return { code, delta: new Dec(value) };
}

class FamilyTurn {
  sketch?: SketchResult;
  studyAp = 0;
  restAp = 0;
  tutorK: Decimal = new Dec(0);
  rentK = 0;
  overtime = false;
  classAp = 0;
  focusAp = 0;
  lifeAp = 0;
  extraAca = 0;
  extraMod = 0;
  tutorFrustrated = false;
  readonly parentTags = new Set<string>();
  readonly childTags = new Set<string>();
  readonly direct: StatDelta[] = [];

  toInput() {
    return {
      studyAp: this.studyAp,
      restAp: this.restAp,
      tutorK: this.tutorK,
      classAp: this.classAp,
      focusAp: this.focusAp,
      lifeAp: this.lifeAp,
      extraAca: this.extraAca,
      extraMod: this.extraMod,
      tutorFrustrated: this.tutorFrustrated,
    };
  }
}

class TurnResolution {
  private readonly turns = new Map<number, FamilyTurn>();

  private readonly teacherDirect: StatDelta[] = [];

  private readonly teacherTags = new Set<string>();

  constructor(
    private readonly state: AuthoritativeGameState,
    private readonly config: GameConfig,
    private readonly rng: IGameRng,
    private readonly ledger: TurnLedger,
  ) {}

  run(): void {
    const families = StatRouting.families(this.state);
    for (const family of families) {
      this.turns.set(family, new FamilyTurn());
      const child = this.state.findFamilyMember(family, Role.Child)?.child;
      if (child !== undefined) {
        this.ledger.childBaselines.set(family, {
          academic: { aca: child.academic.aca, rank: child.academic.rank, mod: child.academic.mod },
          san: child.san,
          self: child.self,
          sta: child.sta,
          trustP: child.trustP,
          trustT: child.trustT,
          trauma: child.trauma,
        });
      }
    }

    const teacherTruth = this.state.getTeacher().teacher!;
    this.ledger.teacherBaseline = {
      kpiT: teacherTruth.kpiT,
      burnoutT: teacherTruth.burnoutT,
      idealT: teacherTruth.idealT,
      attnT: teacherTruth.attnT,
    };

    this.applyEventChoices(families);
    this.aggregatePlans(families);
    this.resolveConflicts(families);
    this.settleEconomics(families);
    this.settlePhysicalAndMental(families);

    for (const item of this.teacherDirect) {
      applyStatDelta(this.state.getTeacher(), item);
    }

    for (const family of families) {
      const turn = this.turns.get(family)!;
      this.ledger.academics.set(family, turn.toInput());
    }
  }

  private applyEventChoices(families: readonly number[]): void {
    for (const eventId of [this.ledger.nodeEventId, this.ledger.randomEventId]) {
      if (eventId === null) {
        continue;
      }
      const definition = this.findEvent(eventId);
      for (const player of this.state.players.values()) {
        const optionId = this.ledger.getChoice(eventId, player.id);
        const option = definition.options.find(
          (candidate) => candidate.role === player.role && candidate.id === optionId,
        );
        if (option === undefined) {
          continue;
        }
        for (const item of option.deltas) {
          if (player.role === Role.Teacher) {
            if (STATS.get(item.code).domain === StatDomain.Teacher) {
              this.teacherDirect.push(item);
              continue;
            }
            for (const family of families) {
              this.collect(family, item);
            }
            continue;
          }
          if (this.turns.has(player.family)) {
            this.collect(player.family, item);
          }
        }
      }
    }
  }

  private aggregatePlans(families: readonly number[]): void {
    const teacherPlan = this.state.secretPlans.get(this.state.getTeacher().id);
    const teacherAggregate = new FamilyTurn();
    if (teacherPlan !== undefined) {
      for (const slot of teacherPlan.entries) {
        const card = this.config.getActionCard(slot.cardId);
        this.teacherTags.add(card.conflictTag ?? '');
        teacherAggregate.classAp += card.classAp;
        teacherAggregate.focusAp += card.focusAp;
        teacherAggregate.lifeAp += card.lifeAp;
        for (const item of card.deltas) {
          if (STATS.get(item.code).domain === StatDomain.Teacher) {
            this.teacherDirect.push(item);
            continue;
          }
          for (const family of families) {
            this.collect(family, item);
          }
        }
      }
    }

    for (const family of families) {
      const turn = this.turns.get(family)!;
      turn.classAp = teacherAggregate.classAp;
      turn.focusAp = teacherAggregate.focusAp;
      turn.lifeAp = teacherAggregate.lifeAp;

      const parent = this.state.findFamilyMember(family, Role.Parent);
      const parentPlan = parent !== null ? this.state.secretPlans.get(parent.id) : undefined;
      if (parentPlan !== undefined) {
        for (const slot of parentPlan.entries) {
          const card = this.config.getActionCard(slot.cardId);
          turn.parentTags.add(card.conflictTag ?? '');
          turn.rentK += card.rentK;
          turn.overtime = turn.overtime || card.overtime;
          if (card.id === 'ACT-P03') {
            const tier = slot.tutorTierK ?? card.tutorTierK;
            turn.tutorK = new Dec(Math.max(turn.tutorK.toNumber(), tier));
          }
          for (const item of card.deltas) {
            this.collect(family, item);
          }
        }
      }

      const child = this.state.findFamilyMember(family, Role.Child);
      const childPlan = child !== null ? this.state.secretPlans.get(child.id) : undefined;
      if (childPlan !== undefined) {
        for (const slot of childPlan.entries) {
          const card = this.config.getActionCard(slot.cardId);
          turn.childTags.add(card.conflictTag ?? '');
          if (card.id === 'ACT-C02' && turn.parentTags.has('P1_Probe')) {
            turn.sketch = slot.sketch;
            if (turn.sketch === 'unfinished') continue;
          }
          turn.studyAp += card.studyAp;
          turn.restAp += card.restAp;
          for (const item of card.deltas) {
            this.collect(family, item);
          }
        }
      }
    }
  }

  private resolveConflicts(families: readonly number[]): void {
    for (const family of families) {
      const turn = this.turns.get(family)!;
      const parent = this.state.findFamilyMember(family, Role.Parent);
      const child = this.state.findFamilyMember(family, Role.Child)?.child;
      if (parent?.parent === undefined || child === undefined) {
        continue;
      }
      const parentTruth = parent.parent;
      const parentId = parent.id;

      if (turn.parentTags.has('P1_Probe') && turn.childTags.has('P2_Feign')) {
        this.resolveFeign(family, child, parentId, turn.sketch);
      }
      // 同一次进门只判一件事。旧日志没有 sketch，仍按当时的规则回放。
      const otherProbe = turn.parentTags.has('P1_Probe') && !turn.sketch;
      if (otherProbe && turn.childTags.has('P3_Study')) {
        this.collect(family, delta(StatCode.EMP_P, 6));
        this.collect(family, delta(StatCode.ANX_P, -4));
        if (!turn.parentTags.has('P4_Nurture')) {
          this.collect(family, delta(StatCode.STA, -5));
          turn.extraMod -= 3;
        }
        this.ledger.conflicts.push({ conflict: ConflictId.C_02, actor: parentId, cardId: 'ACT-P01', outcome: '撞上真刷题（误伤）' });
      }
      if (
        (otherProbe || turn.parentTags.has('P1_Purge')) &&
        (turn.childTags.has('P3_Hobby') || turn.childTags.has('P2_Diary'))
      ) {
        this.resolveSeizure(family, parentTruth, turn.parentTags.has('P1_Purge'), parentId);
      }
      if (otherProbe && turn.childTags.has('P4_Rest')) {
        this.resolveRestMisread(family, parentTruth, parentId);
      }
      if (turn.parentTags.has('P1_Confiscate') && turn.childTags.has('P2_BackupPhone')) {
        this.resolveBackupPhone(family, turn, parentId);
      }
      if (turn.parentTags.has('P1_Confiscate') && (turn.childTags.has('P2_Diary') || turn.childTags.has('P3_PeerAsk'))) {
        this.collect(family, delta(StatCode.SELF, -8));
        this.collect(family, delta(StatCode.TRUST_P, -12));
        this.collect(family, delta(StatCode.SAN, -6));
        this.collect(family, delta(StatCode.EMP_P, 4));
        this.ledger.conflicts.push({ conflict: ConflictId.C_06, actor: parentId, cardId: 'ACT-P02', outcome: '空挥没收（尊严受损）' });
      }
      if (turn.parentTags.has('P3_Tutor') && (turn.childTags.has('P3_NumbObey') || turn.childTags.has('P3_Silence'))) {
        turn.tutorFrustrated = true;
        this.collect(family, delta(StatCode.STA, -12));
        this.collect(family, delta(StatCode.SAN, -8));
        this.collect(family, delta(StatCode.ANX_P, 15));
        this.collect(family, delta(StatCode.EXT_P, 8));
        this.ledger.conflicts.push({ conflict: ConflictId.C_07, actor: parentId, cardId: 'ACT-P03', outcome: '消极拒收（提分折损）' });
      }
      if (turn.parentTags.has('P1_Alliance') && this.teacherTags.has('P1_Complain') && turn.childTags.has('P2_Stealth')) {
        this.resolveStealth(family, parentTruth, child, parentId);
      }
    }
  }

  private resolveFeign(family: number, child: ChildTruth, parentId: number, sketch?: SketchResult): void {
    if (sketch === 'unfinished') {
      this.ledger.conflicts.push({ conflict: ConflictId.C_01, actor: parentId, cardId: 'ACT-P01', outcome: '收起画本' });
      return;
    }
    const success = !sketch || sketch === 'auto'
      ? (child.trustP >= 40 && this.state.getAlertLevel(family) === 0) || this.rng.nextDouble() >= 0.65
      : sketch === 'hidden';
    if (success) {
      this.collect(family, delta(StatCode.ANX_P, -5));
      this.collect(family, delta(StatCode.SAN, 2));
      this.ledger.conflicts.push({ conflict: ConflictId.C_01, actor: parentId, cardId: 'ACT-P01', outcome: '伪装成功' });
      return;
    }
    this.collect(family, delta(StatCode.SAN, -12));
    this.collect(family, delta(StatCode.SELF, -8));
    this.collect(family, delta(StatCode.TRUST_P, -15));
    this.collect(family, delta(StatCode.TRAUMA, 1));
    this.collect(family, delta(StatCode.ANX_P, 12));
    this.collect(family, delta(StatCode.EMP_P, -10));
    this.state.raiseAlertLevel(family);
    this.ledger.conflicts.push({ conflict: ConflictId.C_01, actor: parentId, cardId: 'ACT-P01', outcome: '当场识破' });
  }

  private resolveSeizure(family: number, parent: { empP: number }, purged: boolean, parentId: number): void {
    const half = parent.empP >= 60;
    const scale = half ? new Dec(0.5) : new Dec(1);
    this.collect(family, { code: StatCode.SAN, delta: new Dec(-16).times(scale) });
    this.collect(family, { code: StatCode.SELF, delta: new Dec(-15).times(scale) });
    this.collect(family, { code: StatCode.TRUST_P, delta: new Dec(-18).times(scale) });
    this.collect(family, { code: StatCode.ANX_P, delta: new Dec(14).times(scale) });
    if (!half) {
      this.collect(family, delta(StatCode.TRAUMA, purged ? 2 : 1));
    }
    this.ledger.conflicts.push({
      conflict: ConflictId.C_03,
      actor: parentId,
      cardId: purged ? 'ACT-P05' : 'ACT-P01',
      outcome: half ? '手停在半空（伤害减半）' : '当场没收',
    });
  }

  private resolveRestMisread(family: number, parent: { anxP: number; empP: number }, parentId: number): void {
    if (parent.anxP >= 60) {
      this.collect(family, delta(StatCode.SAN, -10));
      this.collect(family, delta(StatCode.TRUST_P, -10));
      this.collect(family, delta(StatCode.STA, -14));
      this.ledger.conflicts.push({ conflict: ConflictId.C_04, actor: parentId, cardId: 'ACT-P01', outcome: '误读偷懒（回血失效）' });
      return;
    }
    if (parent.empP >= 50) {
      this.collect(family, delta(StatCode.STA, 4));
      this.collect(family, delta(StatCode.TRUST_P, 8));
      this.collect(family, delta(StatCode.EMP_P, 5));
      this.ledger.conflicts.push({ conflict: ConflictId.C_04, actor: parentId, cardId: 'ACT-P01', outcome: '替孩子关灯（微光）' });
    }
  }

  private resolveBackupPhone(family: number, turn: FamilyTurn, parentId: number): void {
    const probe = turn.parentTags.has('P1_Probe');
    const exposed =
      this.state.backupPhoneUsesValue(family) > 0 || probe ? this.rng.nextDouble() < 0.5 : false;
    this.state.recordBackupPhoneUse(family);
    if (!exposed) {
      this.collect(family, delta(StatCode.ANX_P, -6));
      this.collect(family, delta(StatCode.STA, -8));
      turn.extraMod -= 4;
      this.ledger.conflicts.push({ conflict: ConflictId.C_05, actor: parentId, cardId: 'ACT-P02', outcome: '瞒天过海' });
      return;
    }
    this.collect(family, delta(StatCode.TRUST_P, -20));
    this.collect(family, delta(StatCode.SAN, -15));
    this.collect(family, delta(StatCode.TRAUMA, 1));
    this.state.setAlertLevel(family, 2);
    this.ledger.conflicts.push({ conflict: ConflictId.C_05, actor: parentId, cardId: 'ACT-P02', outcome: '双机暴露' });
  }

  private resolveStealth(
    family: number,
    parent: { anxP: number; extP: number },
    child: ChildTruth,
    parentId: number,
  ): void {
    let probability = 0.55;
    if (child.self >= 60) {
      probability += 0.1;
    }
    probability -= 0.15 * this.state.getAlertLevel(family);
    if (parent.anxP >= 70) {
      probability -= 0.15;
    }
    if (this.turns.get(family)!.overtime || parent.extP >= 65) {
      probability += 0.15;
    }
    probability = Math.min(0.9, Math.max(0.15, probability));

    if (this.rng.nextDouble() < probability) {
      this.collect(family, delta(StatCode.TRUST_P, -10));
      this.collect(family, delta(StatCode.SAN, -6));
      this.ledger.conflicts.push({ conflict: ConflictId.C_08, actor: parentId, cardId: 'ACT-P06', outcome: '截获合谋' });
      return;
    }
    this.collect(family, delta(StatCode.TRUST_P, -15));
    this.collect(family, delta(StatCode.ANX_P, 12));
    this.collect(family, delta(StatCode.SAN, -10));
    this.state.raiseAlertLevel(family);
    this.ledger.conflicts.push({ conflict: ConflictId.C_08, actor: parentId, cardId: 'ACT-P06', outcome: '当场抓包' });
  }

  /** 补习费、陪读租金与加班收入在出牌后结算。 */
  private settleEconomics(families: readonly number[]): void {
    for (const family of families) {
      const parentPlayer = this.state.findFamilyMember(family, Role.Parent);
      if (parentPlayer?.parent === undefined) {
        continue;
      }
      const turn = this.turns.get(family)!;
      parentPlayer.parent.fundK = parentPlayer.parent.fundK.minus(turn.tutorK).minus(turn.rentK);
      if (turn.overtime) {
        parentPlayer.parent.fundK = parentPlayer.parent.fundK.plus(4);
        applyStatDelta(parentPlayer, delta(StatCode.EXT_P, -3));
      }
    }
  }

  /** 套 STA/SAN/SELF 公式（读取期初快照），再叠加公式之外的直接增量。 */
  private settlePhysicalAndMental(families: readonly number[]): void {
    for (const family of families) {
      const child = this.state.findFamilyMember(family, Role.Child)?.child;
      const baseline = this.ledger.childBaselines.get(family);
      if (child === undefined || baseline === undefined) {
        continue;
      }
      const turn = this.turns.get(family)!;
      child.sta = staminaAfterRound(turn.studyAp, turn.restAp, turn.tutorK, baseline, this.state.node);
      child.san = sanityAfterRound(baseline, turn.studyAp, turn.restAp, turn.tutorK, new Dec(0));
      child.self = selfAfterRound(baseline, turn.restAp, new Dec(0));
      for (const item of turn.direct) {
        StatRouting.apply(this.state, family, item);
      }
    }
  }

  /** 收拢一条增减项：老师域单独一次结算，ACA/MOD 暂存到阶段 5，其余留待公式之后叠加。 */
  private collect(family: number, item: StatDelta): void {
    if (STATS.get(item.code).domain === StatDomain.Teacher) {
      this.teacherDirect.push(item);
      return;
    }
    const turn = this.turns.get(family)!;
    if (item.code === StatCode.ACA) {
      turn.extraAca += truncateToInt(item.delta);
      return;
    }
    if (item.code === StatCode.MOD) {
      turn.extraMod += truncateToInt(item.delta);
      return;
    }
    turn.direct.push(item);
  }

  private findEvent(eventId: string) {
    const definition = [...this.config.nodeEvents, ...this.config.randomEvents].find((candidate) => candidate.id === eventId);
    if (definition === undefined) {
      throw new Error(`未定义的事件：${eventId}`);
    }
    return definition;
  }
}
