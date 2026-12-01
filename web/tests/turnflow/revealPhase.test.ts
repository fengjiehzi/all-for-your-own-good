import { describe, expect, it } from 'vitest';
import { acknowledgeAll, childOf, createStarted } from '../helpers';
import type { GameAuthority } from '../../src/core/authority/gameAuthority';
import { FAMILY_A, TurnPhase } from '../../src/core/contracts';
import { CardPlacement, ConflictId, actionSlot, type ActionSlotEntry } from '../../src/core/actions/types';

function createRevealPhase(
  parentSlots: ActionSlotEntry[],
  childSlots: ActionSlotEntry[],
  teacherSlots: ActionSlotEntry[],
  prepare?: (authority: GameAuthority) => void,
): GameAuthority {
  const authority = createStarted(11);
  acknowledgeAll(authority);
  acknowledgeAll(authority);
  for (const player of authority.players) {
    expect(authority.submit(player, { intent: 'endCommunication' }).isAccepted).toBe(true);
  }
  prepare?.(authority);
  expect(authority.submit(0, { intent: 'lockActions', slots: parentSlots }).isAccepted).toBe(true);
  expect(authority.submit(1, { intent: 'lockActions', slots: childSlots }).isAccepted).toBe(true);
  expect(authority.submit(2, { intent: 'lockActions', slots: teacherSlots }).isAccepted).toBe(true);
  expect(authority.state.phase).toBe(TurnPhase.RevealAndResolution);
  return authority;
}

function stamina(authority: GameAuthority): number {
  return childOf(authority, FAMILY_A).sta;
}

describe('阶段 4 · 明置翻牌与冲突结算', () => {
  it('方案汇总为回合学业参数', () => {
    const authority = createRevealPhase(
      [actionSlot('ACT-P11', CardPlacement.Open, 1)],
      [actionSlot('ACT-C01', CardPlacement.Open, 2)],
      [actionSlot('ACT-T01', CardPlacement.Open, 1), actionSlot('ACT-T12', CardPlacement.Open, 1)],
    );
    const input = authority.state.currentTurn!.academics.get(FAMILY_A)!;
    expect(input.studyAp).toBe(2);
    expect(input.restAp).toBe(0);
    expect(input.tutorK.toNumber()).toBe(0);
    expect(input.classAp).toBe(1);
    expect(input.lifeAp).toBe(1);
    expect(input.tutorFrustrated).toBe(false);
  });

  it('突击查房 × 假装刷题判定为 C-01', () => {
    const authority = createRevealPhase(
      [actionSlot('ACT-P01', CardPlacement.Hidden, 1)],
      [actionSlot('ACT-C02', CardPlacement.Hidden, 1)],
      [actionSlot('ACT-T01', CardPlacement.Open, 1)],
    );
    const conflicts = authority.state.currentTurn!.conflicts;
    expect(conflicts.length).toBe(1);
    expect(conflicts[0]!.conflict).toBe(ConflictId.C_01);
    expect(conflicts[0]!.outcome).toBe('伪装成功');
  });

  it('突击查房撞上真刷题额外扣体力', () => {
    const probed = createRevealPhase(
      [actionSlot('ACT-P01', CardPlacement.Hidden, 1)],
      [actionSlot('ACT-C01', CardPlacement.Open, 2)],
      [actionSlot('ACT-T01', CardPlacement.Open, 1)],
    );
    const peaceful = createRevealPhase(
      [actionSlot('ACT-P11', CardPlacement.Open, 1)],
      [actionSlot('ACT-C01', CardPlacement.Open, 2)],
      [actionSlot('ACT-T01', CardPlacement.Open, 1)],
    );
    expect(probed.state.currentTurn!.conflicts.some((record) => record.conflict === ConflictId.C_02)).toBe(true);
    expect(peaceful.state.currentTurn!.conflicts.length).toBe(0);
    expect(stamina(probed) - stamina(peaceful)).toBe(-5);
    expect(
      probed.state.currentTurn!.academics.get(FAMILY_A)!.extraMod - peaceful.state.currentTurn!.academics.get(FAMILY_A)!.extraMod,
    ).toBe(-3);
  });

  it('没收手机撞上首次备用机判定为 C-05 瞒天过海', () => {
    const authority = createRevealPhase(
      [actionSlot('ACT-P02', CardPlacement.Hidden, 1)],
      [actionSlot('ACT-C03', CardPlacement.Hidden, 1)],
      [actionSlot('ACT-T01', CardPlacement.Open, 1)],
    );
    const conflicts = authority.state.currentTurn!.conflicts;
    expect(conflicts.length).toBe(1);
    expect(conflicts[0]!.conflict).toBe(ConflictId.C_05);
    expect(conflicts[0]!.outcome).toBe('瞒天过海');
    expect(authority.state.backupPhoneUsesValue(FAMILY_A)).toBe(1);
  });

  it('高共情家长把没收伤害减半', () => {
    const authority = createRevealPhase(
      [actionSlot('ACT-P05', CardPlacement.Hidden, 1)],
      [actionSlot('ACT-C11', CardPlacement.Hidden, 2)],
      [actionSlot('ACT-T01', CardPlacement.Open, 1)],
      (created) => {
        created.state.getPlayer(0).parent!.empP = 60;
      },
    );
    const conflicts = authority.state.currentTurn!.conflicts;
    expect(conflicts.length).toBe(1);
    expect(conflicts[0]!.conflict).toBe(ConflictId.C_03);
    expect(conflicts[0]!.outcome).toBe('手停在半空（伤害减半）');
  });
});
