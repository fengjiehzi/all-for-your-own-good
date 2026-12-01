import { describe, expect, it } from 'vitest';
import { acknowledgeAll, childOf, createStarted } from '../helpers';
import { GameAuthority } from '../../src/core/authority/gameAuthority';
import { FAMILY_A, FAMILY_B, TurnPhase } from '../../src/core/contracts';
import { CardPlacement, actionSlot, type ActionSlotEntry } from '../../src/core/actions/types';
import { createExtended5 } from '../../src/core/state/matchSetup';

function createExamPhase(parentSlots: ActionSlotEntry[], childSlots: ActionSlotEntry[], teacherSlots: ActionSlotEntry[]): GameAuthority {
  const authority = createStarted(11);
  acknowledgeAll(authority);
  acknowledgeAll(authority);
  for (const player of authority.players) {
    expect(authority.submit(player, { intent: 'endCommunication' }).isAccepted).toBe(true);
  }
  expect(authority.submit(0, { intent: 'lockActions', slots: parentSlots }).isAccepted).toBe(true);
  expect(authority.submit(1, { intent: 'lockActions', slots: childSlots }).isAccepted).toBe(true);
  expect(authority.submit(2, { intent: 'lockActions', slots: teacherSlots }).isAccepted).toBe(true);
  authority.advance(15_000);
  expect(authority.state.phase).toBe(TurnPhase.ExamAndRanking);
  return authority;
}

describe('阶段 5 · 学业/大考结算', () => {
  it('结算 ACA / MOD / RANK 并落盘成绩单', () => {
    const authority = createExamPhase(
      [actionSlot('ACT-P11', CardPlacement.Open, 1)],
      [actionSlot('ACT-C01', CardPlacement.Open, 2)],
      [actionSlot('ACT-T01', CardPlacement.Open, 1)],
    );
    const ledger = authority.state.currentTurn!;
    const report = ledger.examReports.get(FAMILY_A)!;
    const child = childOf(authority, FAMILY_A);
    const baselineAca = ledger.childBaselines.get(FAMILY_A)!.academic.aca;
    expect(report.aca).toBe(baselineAca + report.acaDelta);
    expect(report.rank).toBeGreaterThanOrEqual(1);
    expect(report.rank).toBeLessThanOrEqual(50);
    expect(report.mod).toBeGreaterThanOrEqual(-50);
    expect(report.mod).toBeLessThanOrEqual(30);
    expect(child.academic.aca).toBe(report.aca);
    expect(child.academic.rank).toBe(report.rank);
  });

  it('停摆家庭排名记 50，另一家庭继续', () => {
    const authority = new GameAuthority(createExtended5(11));
    authority.start();
    acknowledgeAll(authority);
    acknowledgeAll(authority);
    for (const player of authority.players) {
      expect(authority.submit(player, { intent: 'endCommunication' }).isAccepted).toBe(true);
    }

    childOf(authority, FAMILY_A).san = 0;

    const nurture = actionSlot('ACT-P11', CardPlacement.Open, 1);
    const study = actionSlot('ACT-C01', CardPlacement.Open, 2);
    const upkeep = actionSlot('ACT-T01', CardPlacement.Open, 1);
    expect(authority.submit(0, { intent: 'lockActions', slots: [nurture] }).isAccepted).toBe(true);
    expect(authority.submit(1, { intent: 'lockActions', slots: [study] }).isAccepted).toBe(true);
    expect(authority.submit(2, { intent: 'lockActions', slots: [nurture] }).isAccepted).toBe(true);
    expect(authority.submit(3, { intent: 'lockActions', slots: [study] }).isAccepted).toBe(true);
    expect(authority.submit(4, { intent: 'lockActions', slots: [upkeep] }).isAccepted).toBe(true);

    authority.advance(15_000);
    expect(authority.state.phase).toBe(TurnPhase.ExamAndRanking);

    const collapsed = authority.state.currentTurn!.examReports.get(FAMILY_A)!;
    expect(collapsed.acaDelta).toBe(0);
    expect(collapsed.mod).toBe(0);
    expect(collapsed.rank).toBe(50);
    const other = authority.state.currentTurn!.examReports.get(FAMILY_B)!;
    expect(other.rank).toBeGreaterThanOrEqual(1);
    expect(other.rank).toBeLessThanOrEqual(50);
  });

  it('消极拒收的补习提分封顶 3', () => {
    const frustrated = createExamPhase(
      [actionSlot('ACT-P03', CardPlacement.Open, 2, 6)],
      [actionSlot('ACT-C09', CardPlacement.Open, 1)],
      [actionSlot('ACT-T01', CardPlacement.Open, 1)],
    );
    const noTutor = createExamPhase(
      [actionSlot('ACT-P11', CardPlacement.Open, 1)],
      [actionSlot('ACT-C09', CardPlacement.Open, 1)],
      [actionSlot('ACT-T01', CardPlacement.Open, 1)],
    );
    expect(frustrated.state.currentTurn!.academics.get(FAMILY_A)!.tutorFrustrated).toBe(true);
    expect(
      frustrated.state.currentTurn!.examReports.get(FAMILY_A)!.acaDelta - noTutor.state.currentTurn!.examReports.get(FAMILY_A)!.acaDelta,
    ).toBe(3);
  });
});
