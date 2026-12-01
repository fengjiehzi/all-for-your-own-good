import { describe, expect, it } from 'vitest';
import { acknowledgeAll, childOf, createStarted } from '../helpers';
import type { GameAuthority } from '../../src/core/authority/gameAuthority';
import { FAMILY_A, TurnPhase } from '../../src/core/contracts';
import { CardPlacement, actionSlot } from '../../src/core/actions/types';
import { Dec } from '../../src/core/numerics/decimalMath';

function createSecretPhase(): GameAuthority {
  const authority = createStarted(11);
  acknowledgeAll(authority);
  acknowledgeAll(authority);
  for (const player of authority.players) {
    expect(authority.submit(player, { intent: 'endCommunication' }).isAccepted).toBe(true);
  }
  expect(authority.state.phase).toBe(TurnPhase.SecretAction);
  return authority;
}

function plan(authority: GameAuthority, player: number): string[] {
  return authority.state.secretPlans.get(player)!.entries.map((entry) => entry.cardId);
}

describe('阶段 3 · 暗置规划', () => {
  it('超出行动点的方案被拒', () => {
    const authority = createSecretPhase();
    const nurture = actionSlot('ACT-P04', CardPlacement.Open, 1);
    expect(authority.submit(0, { intent: 'lockActions', slots: [nurture, nurture, nurture, nurture] }).isAccepted).toBe(false);
    expect(authority.submit(0, { intent: 'lockActions', slots: [nurture, nurture, nurture] }).isAccepted).toBe(true);
  });

  it('疲惫孩子只有 2 AP', () => {
    const authority = createSecretPhase();
    childOf(authority, FAMILY_A).sta = 25;
    const study = actionSlot('ACT-C01', CardPlacement.Open, 2);
    const rest = actionSlot('ACT-C10', CardPlacement.Open, 1);
    expect(authority.submit(1, { intent: 'lockActions', slots: [study, rest] }).isAccepted).toBe(false);
    expect(authority.submit(1, { intent: 'lockActions', slots: [study] }).isAccepted).toBe(true);
  });

  it('越权角色或错误置牌方式被拒', () => {
    const authority = createSecretPhase();
    expect(authority.submit(0, { intent: 'lockActions', slots: [actionSlot('ACT-C01', CardPlacement.Open, 2)] }).isAccepted).toBe(false);
    expect(authority.submit(0, { intent: 'lockActions', slots: [actionSlot('ACT-P01', CardPlacement.Open, 1)] }).isAccepted).toBe(false);
    expect(authority.submit(0, { intent: 'lockActions', slots: [actionSlot('ACT-P99', CardPlacement.Open, 1)] }).isAccepted).toBe(false);
  });

  it('补习档位决定自身 AP 消耗', () => {
    expect(
      createSecretPhase().submit(0, { intent: 'lockActions', slots: [actionSlot('ACT-P03', CardPlacement.Open, 1, 3)] }).isAccepted,
    ).toBe(true);
    expect(
      createSecretPhase().submit(0, { intent: 'lockActions', slots: [actionSlot('ACT-P03', CardPlacement.Open, 1, 6)] }).isAccepted,
    ).toBe(false);
    expect(
      createSecretPhase().submit(0, { intent: 'lockActions', slots: [actionSlot('ACT-P03', CardPlacement.Open, 2, 6)] }).isAccepted,
    ).toBe(true);
    expect(
      createSecretPhase().submit(0, { intent: 'lockActions', slots: [actionSlot('ACT-P03', CardPlacement.Open, 1, 5)] }).isAccepted,
    ).toBe(false);
  });

  it('债务危机封锁耗钱牌', () => {
    const authority = createSecretPhase();
    authority.state.getPlayer(0).parent!.fundK = new Dec(-1);
    expect(authority.submit(0, { intent: 'lockActions', slots: [actionSlot('ACT-P07', CardPlacement.Open, 2)] }).isAccepted).toBe(false);
    expect(authority.submit(0, { intent: 'lockActions', slots: [actionSlot('ACT-P01', CardPlacement.Hidden, 1)] }).isAccepted).toBe(true);
  });

  it('麻木顺从需要 SAN 已被击穿', () => {
    const authority = createSecretPhase();
    const numbObey = actionSlot('ACT-C08', CardPlacement.Open, 1);
    expect(authority.submit(1, { intent: 'lockActions', slots: [numbObey] }).isAccepted).toBe(false);
    childOf(authority, FAMILY_A).san = 40;
    expect(authority.submit(1, { intent: 'lockActions', slots: [numbObey] }).isAccepted).toBe(true);
  });

  it('超时为未锁定玩家补保守默认牌', () => {
    const authority = createSecretPhase();
    authority.advance(60_000);
    expect(authority.state.phase).toBe(TurnPhase.RevealAndResolution);
    expect(plan(authority, 0)).toEqual(['ACT-P04', 'ACT-P04', 'ACT-P04']);
    expect(plan(authority, 1)).toEqual(['ACT-C01']);
    expect(plan(authority, 2)).toEqual(['ACT-T01', 'ACT-T01', 'ACT-T01']);
    for (const secretPlan of authority.state.secretPlans.values()) {
      expect(secretPlan.isLocked).toBe(true);
    }
  });

  it('超时保留已锁定方案', () => {
    const authority = createSecretPhase();
    expect(authority.submit(2, { intent: 'lockActions', slots: [actionSlot('ACT-T12', CardPlacement.Open, 1)] }).isAccepted).toBe(true);
    authority.advance(60_000);
    expect(plan(authority, 2)).toEqual(['ACT-T12']);
  });
});
