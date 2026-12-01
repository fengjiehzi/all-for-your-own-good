import { describe, expect, it } from 'vitest';
import { acknowledgeAll, childOf, parentOf, step, teacherOf } from './helpers';
import { GameAuthority } from '../src/core/authority/gameAuthority';
import { GameConfig } from '../src/core/config/gameConfig';
import { EndingId, EndingSpectrum, EpilogueStage, FAMILY_A, NodeId, ParentWinTrack, Role, TurnPhase, WinCombination } from '../src/core/contracts';
import { createExtended5, createStandard3 } from '../src/core/state/matchSetup';
import { CardPlacement } from '../src/core/actions/types';
import { Dec } from '../src/core/numerics/decimalMath';

const PARENT = 0;
const CHILD = 1;
const TEACHER = 2;

function configureAllWin(authority: GameAuthority): void {
  const child = childOf(authority);
  child.san = 70;
  child.self = 70;
  child.sta = 80;
  child.trustP = 70;
  child.trustT = 70;
  child.trauma = 1;
  child.academic.aca = 620;

  const parent = parentOf(authority);
  parent.fundK = new Dec(20);
  parent.anxP = 40;
  parent.empP = 70;
  parent.extP = 40;

  const teacher = teacherOf(authority);
  teacher.kpiT = 70;
  teacher.burnoutT = 30;
  teacher.idealT = 60;
}

function runToR12Aftermath(): GameAuthority {
  const authority = new GameAuthority(createStandard3(5), GameConfig.loadDefault());
  authority.start();
  acknowledgeAll(authority);

  for (let guard = 0; guard < 200; guard++) {
    if (authority.state.node === NodeId.R12 && authority.state.phase === TurnPhase.Aftermath) {
      return authority;
    }
    step(authority);
    step(authority);
    expect(authority.state.phase).toBe(TurnPhase.SecretAction);

    expect(authority.submit(PARENT, { intent: 'lockActions', slots: [] }).isAccepted).toBe(true);
    expect(
      authority.submit(CHILD, {
        intent: 'lockActions',
        slots: [
          { cardId: 'ACT-C10', placement: CardPlacement.Open, apCost: 1, tutorTierK: null },
          { cardId: 'ACT-C10', placement: CardPlacement.Open, apCost: 1, tutorTierK: null },
          { cardId: 'ACT-C10', placement: CardPlacement.Open, apCost: 1, tutorTierK: null },
        ],
      }).isAccepted,
    ).toBe(true);
    expect(
      authority.submit(TEACHER, {
        intent: 'lockActions',
        slots: [
          { cardId: 'ACT-T01', placement: CardPlacement.Open, apCost: 1, tutorTierK: null },
          { cardId: 'ACT-T01', placement: CardPlacement.Open, apCost: 1, tutorTierK: null },
          { cardId: 'ACT-T01', placement: CardPlacement.Open, apCost: 1, tutorTierK: null },
        ],
      }).isAccepted,
    ).toBe(true);

    step(authority);
    step(authority);
    if (authority.state.node === NodeId.R12) {
      return authority;
    }
    step(authority);
  }
  throw new Error('未能跑到 R12 余韵。');
}

describe('Endings R13 终章与 12 结局', () => {
  it('全赢路线抵达《不完美的和解》并解锁真相复盘', () => {
    const authority = runToR12Aftermath();
    configureAllWin(authority);

    authority.advance(3_600_000);
    expect(authority.state.node).toBe(NodeId.R13);
    expect(authority.state.epilogueStage).toBe(EpilogueStage.ScoreReveal);

    authority.advance(75_000);
    expect(authority.state.epilogueStage).toBe(EpilogueStage.Settlement);
    expect(authority.state.endingId).toBe(EndingId.END_1);
    expect(authority.tryGetTruthTimeline()).toBeNull();

    authority.advance(5_000);
    expect(authority.state.epilogueStage).toBe(EpilogueStage.TruthReview);
    expect(authority.tryGetTruthTimeline()).not.toBeNull();

    authority.advance(3_600_000);
    expect(authority.state.epilogueStage).toBe(EpilogueStage.Echo);

    const verdict = authority.state.verdict!;
    expect(verdict.verdicts.winChild).toBe(true);
    expect(verdict.verdicts.winParent).toBe(true);
    expect(verdict.verdicts.winTeacher).toBe(true);
    expect(verdict.verdicts.parentWinTrack).toBe(ParentWinTrack.P2_FamilyAwakening);
    expect(verdict.winCombination).toBe(WinCombination.Comb1_AllWin);
    expect(verdict.endingSpectrum).toBe(EndingSpectrum.S);
    expect(authority.state.echoCardIds).toEqual(['ECHO-K03', 'ECHO-P03', 'ECHO-T03']);
    expect(authority.projectFor(CHILD).epilogueSettlement).not.toBeNull();
  });

  it('强改锁死阻断家庭觉醒轨道并惩罚孩子', () => {
    const authority = runToR12Aftermath();
    configureAllWin(authority);
    childOf(authority).trustT = 70;

    authority.advance(3_600_000);
    authority.advance(11_000);
    expect(authority.state.epilogueStage).toBe(EpilogueStage.VolunteerLockIn);

    const child = childOf(authority);
    child.trauma = 1;
    child.trustP = 70;
    child.self = 70;
    child.san = 60;

    const teacher = teacherOf(authority);
    teacher.idealT = 40;
    expect(authority.submit(TEACHER, { intent: 'endorseVolunteer', respectStudent: true }).isAccepted).toBe(false);
    expect(authority.submit(TEACHER, { intent: 'endorseVolunteer', respectStudent: false }).isAccepted).toBe(true);
    expect(teacher.kpiT).toBe(74);

    expect(authority.submit(CHILD, { intent: 'submitVolunteerOption', optionSelf: true }).isAccepted).toBe(true);
    expect(authority.submit(PARENT, { intent: 'forceLockVolunteer' }).isAccepted).toBe(true);

    expect(child.trauma).toBe(3);
    expect(child.trustP).toBe(40);
    expect(child.self).toBe(50);
    expect(child.san).toBe(45);

    authority.advance(3_600_000);
    expect(authority.state.epilogueStage).toBe(EpilogueStage.Echo);
    expect(authority.state.volunteer!.parentForceLocked).toBe(true);
    expect(authority.state.volunteer!.optionSelfSubmitted).toBe(false);
    expect(authority.state.verdict!.verdicts.parentWinTrack).toBe(ParentWinTrack.None);
    expect(authority.state.endingId).toBe(EndingId.END_5B);
  });

  it('SAN = 0 提前熔断直通《失语的房间》且跳过志愿博弈', () => {
    const authority = new GameAuthority(createStandard3(3), GameConfig.loadDefault());
    authority.start();
    acknowledgeAll(authority);

    step(authority);
    step(authority);
    step(authority);

    childOf(authority).san = 0;
    step(authority);

    expect(authority.state.node).toBe(NodeId.R13);
    expect(authority.state.earlyCollapse).toBe(true);
    expect(authority.state.scoreGaokao).toBe(0);

    authority.advance(11_000);
    expect(authority.state.epilogueStage).toBe(EpilogueStage.VolunteerLockIn);
    expect(authority.submit(CHILD, { intent: 'submitVolunteerOption', optionSelf: true }).isAccepted).toBe(false);

    authority.advance(3_600_000);
    expect(authority.state.epilogueStage).toBe(EpilogueStage.Echo);
    expect(authority.state.endingId).toBe(EndingId.END_2A);
    expect(authority.state.volunteer!.earlyCollapse).toBe(true);
    expect(authority.state.verdict!.endingSpectrum).toBe(EndingSpectrum.C);
    expect(authority.state.echoCardIds).toEqual(['ECHO-K02', 'ECHO-P01', 'ECHO-T02']);
  });

  it('5 人局跑满 12 回合并完成终章', () => {
    const authority = new GameAuthority(createExtended5(9), GameConfig.loadDefault());
    authority.start();
    acknowledgeAll(authority);

    for (let index = 0; index < 200 && authority.state.node !== NodeId.R13; index++) {
      step(authority);
      step(authority);

      for (const player of authority.state.players.values()) {
        const slots =
          player.role === Role.Child
            ? [
                { cardId: 'ACT-C10', placement: CardPlacement.Open, apCost: 1, tutorTierK: null },
                { cardId: 'ACT-C10', placement: CardPlacement.Open, apCost: 1, tutorTierK: null },
                { cardId: 'ACT-C10', placement: CardPlacement.Open, apCost: 1, tutorTierK: null },
              ]
            : player.role === Role.Teacher
              ? [
                  { cardId: 'ACT-T01', placement: CardPlacement.Open, apCost: 1, tutorTierK: null },
                  { cardId: 'ACT-T01', placement: CardPlacement.Open, apCost: 1, tutorTierK: null },
                  { cardId: 'ACT-T01', placement: CardPlacement.Open, apCost: 1, tutorTierK: null },
                ]
              : [];
        const result = authority.submit(player.id, { intent: 'lockActions', slots });
        expect(result.isAccepted, result.reason ?? undefined).toBe(true);
      }

      step(authority);
      step(authority);
      if (Number(authority.state.node) !== NodeId.R13) {
        step(authority);
      }
    }

    expect(authority.state.node).toBe(NodeId.R13);
    expect(authority.state.earlyCollapse).toBe(false);

    authority.advance(3_600_000);
    expect(authority.state.epilogueStage).toBe(EpilogueStage.Echo);
    expect(authority.state.endingId).not.toBeNull();
    expect(authority.state.echoCardIds.length).toBe(3);
  });
});
