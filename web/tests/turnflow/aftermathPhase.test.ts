import { describe, expect, it } from 'vitest';
import { acknowledgeAll, childOf, createStarted, step, teacherOf } from '../helpers';
import type { GameAuthority } from '../../src/core/authority/gameAuthority';
import { FAMILY_A, NodeId, RULES, TurnPhase, kpiRedline } from '../../src/core/contracts';
import { CardPlacement, actionSlot, type ActionSlotEntry } from '../../src/core/actions/types';
import { Dec } from '../../src/core/numerics/decimalMath';
import {
  anxietyAfterRound,
  burnoutAfterRound,
  empathyAfterRound,
  idealAfterRound,
  kpiAfterRound,
} from '../../src/core/numerics/statFormulas';
import type { ParentTruth, TeacherTruth } from '../../src/core/state/playerTruthState';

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
  step(authority);
  expect(authority.state.phase).toBe(TurnPhase.ExamAndRanking);
  return authority;
}

function copyParent(parent: ParentTruth): ParentTruth {
  return {
    fundK: new Dec(parent.fundK),
    salaryPerRoundK: new Dec(parent.salaryPerRoundK),
    anxP: parent.anxP,
    empP: parent.empP,
    extP: parent.extP,
  };
}

function copyTeacher(teacher: TeacherTruth): TeacherTruth {
  return { kpiT: teacher.kpiT, burnoutT: teacher.burnoutT, idealT: teacher.idealT, attnT: teacher.attnT };
}

describe('阶段 6 · 余韵与认知滤镜更新', () => {
  it('结算家长情绪与老师绩效/心态', () => {
    const authority = createExamPhase(
      [actionSlot('ACT-P11', CardPlacement.Open, 1)],
      [actionSlot('ACT-C01', CardPlacement.Open, 2)],
      [actionSlot('ACT-T01', CardPlacement.Open, 1)],
    );

    const ledger = authority.state.currentTurn!;
    const parent = authority.state.getPlayer(0).parent!;
    const parentBaseline = copyParent(parent);
    const teacherBaseline = ledger.teacherBaseline!;
    const teacherBefore = copyTeacher(teacherOf(authority));
    const report = ledger.examReports.get(FAMILY_A)!;
    const input = ledger.academics.get(FAMILY_A)!;

    step(authority);
    expect(authority.state.phase).toBe(TurnPhase.Aftermath);

    const expectedExt = parentBaseline.extP + (parentBaseline.fundK.lessThan(RULES.parent.fundDebtBelow) ? 12 : 0);
    const expectedAnx = anxietyAfterRound(
      { ...copyParent(parentBaseline), extP: expectedExt },
      report.rank,
      new Dec(0),
      new Dec(0),
    );
    const expectedEmp = empathyAfterRound(parentBaseline, new Dec(0));

    expect(parent.extP).toBe(expectedExt);
    expect(parent.anxP).toBe(expectedAnx);
    expect(parent.empP).toBe(expectedEmp);

    const anchor = { ...teacherBefore, burnoutT: teacherBaseline.burnoutT };
    const expectedKpi = kpiAfterRound(anchor, input.classAp, report.rank, false);
    let expectedBurnout = burnoutAfterRound(teacherBefore, input.lifeAp, new Dec(0));
    if (expectedKpi < kpiRedline(authority.state.node)) {
      expectedBurnout = Math.min(100, Math.max(0, expectedBurnout + 10));
    }

    const teacher = teacherOf(authority);
    expect(teacher.kpiT).toBe(expectedKpi);
    expect(teacher.burnoutT).toBe(expectedBurnout);
    expect(teacher.idealT).toBe(idealAfterRound(anchor, new Dec(0)));
  });

  it('孩子每回合只能写 1 条加密日记', () => {
    const authority = createExamPhase(
      [actionSlot('ACT-P11', CardPlacement.Open, 1)],
      [actionSlot('ACT-C01', CardPlacement.Open, 2)],
      [actionSlot('ACT-T01', CardPlacement.Open, 1)],
    );
    step(authority);
    expect(authority.state.phase).toBe(TurnPhase.Aftermath);
    expect(authority.state.diaryEntries).toEqual([]);

    expect(authority.submit(1, { intent: 'writeDiary', entryId: 'diary-r1' }).isAccepted).toBe(true);
    const entry = authority.state.diaryEntries[0]!;
    expect(entry.node).toBe(NodeId.R1);
    expect(entry.player).toBe(1);
    expect(entry.entryId).toBe('diary-r1');

    expect(authority.submit(1, { intent: 'writeDiary', entryId: 'diary-r1-second' }).isAccepted).toBe(false);
    expect(authority.submit(0, { intent: 'writeDiary', entryId: 'diary-parent' }).isAccepted).toBe(false);
    expect(authority.submit(2, { intent: 'writeDiary', entryId: 'diary-teacher' }).isAccepted).toBe(false);
    expect(authority.state.diaryEntries.length).toBe(1);
  });

  it('连续两回合 KPI 低于红线追加 10 点倦怠', () => {
    const authority = createStarted(7);
    acknowledgeAll(authority);

    const teacher = teacherOf(authority);
    teacher.kpiT = 0;
    teacher.burnoutT = 10;
    teacher.idealT = 50;

    const first = playRoundToAftermath(authority);
    expect(teacher.kpiT).toBeLessThan(kpiRedline(authority.state.node));
    expect(authority.state.kpiBelowRedlineTurnsValue).toBe(1);
    expect(teacher.burnoutT).toBe(Math.min(100, first.burnout + 4));

    const second = playRoundToAftermath(authority);
    expect(teacher.kpiT).toBeLessThan(kpiRedline(authority.state.node));
    expect(authority.state.kpiBelowRedlineTurnsValue).toBe(0);
    expect(teacher.burnoutT).toBe(Math.min(100, second.burnout + 4 + 10));
  });
});

function playRoundToAftermath(authority: GameAuthority): { kpi: number; burnout: number } {
  acknowledgeAll(authority);
  for (const player of authority.players) {
    expect(authority.submit(player, { intent: 'endCommunication' }).isAccepted).toBe(true);
  }
  for (const player of authority.players) {
    expect(authority.submit(player, { intent: 'lockActions', slots: [] }).isAccepted).toBe(true);
  }
  step(authority);
  const teacher = teacherOf(authority);
  const before = { kpi: teacher.kpiT, burnout: teacher.burnoutT };
  step(authority);
  expect(authority.state.phase).toBe(TurnPhase.Aftermath);
  step(authority);
  return before;
}
