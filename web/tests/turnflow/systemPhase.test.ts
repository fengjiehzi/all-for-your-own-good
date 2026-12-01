import { describe, expect, it } from 'vitest';
import { acknowledgeAll, childOf, createStarted, parentOf, step } from '../helpers';
import { GameConfig } from '../../src/core/config/gameConfig';
import { FAMILY_A, NodeId, PHASE_RULES } from '../../src/core/contracts';
import { ReferenceEngine } from '../../src/core/npc/referenceEngine';

describe('阶段 1 · 通报与外部压迫', () => {
  it('发放工资并扣除刚性开销', () => {
    const authority = createStarted(1);
    acknowledgeAll(authority);
    const parent = parentOf(authority);
    expect(parent.fundK.toNumber()).toBe(32);
    expect(parent.extP).toBe(57);
  });

  it('记录固定节点事件并抽取 1 张随机事件', () => {
    const authority = createStarted(1);
    acknowledgeAll(authority);
    const ledger = authority.state.currentTurn!;
    expect(ledger.nodeEventId).toBe('R1');
    expect(ledger.randomEventId).not.toBeNull();
    expect(['EVT-04', 'EVT-15']).toContain(ledger.randomEventId);
  });

  it('选择事件分支不立即就绪，已阅才结束阶段', () => {
    const authority = createStarted(1);
    acknowledgeAll(authority);

    const ledger = authority.state.currentTurn!;
    expect(authority.submit(0, { intent: 'chooseEventOption', eventId: 'R1', optionId: 'B' }).isAccepted).toBe(true);
    expect(authority.projectFor(0).isReady).toBe(false);
    expect(ledger.getChoice('R1', 0)).toBe('B');

    expect(authority.submit(0, { intent: 'chooseEventOption', eventId: 'R1', optionId: 'C' }).isAccepted).toBe(false);
    expect(authority.submit(0, { intent: 'chooseEventOption', eventId: 'EVT-99', optionId: 'A' }).isAccepted).toBe(false);

    expect(authority.submit(0, { intent: 'acknowledge' }).isAccepted).toBe(true);
    expect(authority.projectFor(0).isReady).toBe(true);
  });

  it('超时补齐保守默认分支', () => {
    const authority = createStarted(1);
    acknowledgeAll(authority);
    step(authority);
    const ledger = authority.state.currentTurn!;
    expect(ledger.getChoice('R1', 1)).toBe('A');
    expect(ledger.getChoice('R1', 2)).toBe('A');
    if (ledger.randomEventId !== null) {
      expect(ledger.getChoice(ledger.randomEventId, 1)).toBe('A');
    }
  });

  it('表哥陈子轩节点在排名落后时抬高家长焦虑', () => {
    const authority = createStarted(1);
    acknowledgeAll(authority);
    step(authority, PHASE_RULES.phaseCount - 1);
    childOf(authority, FAMILY_A).academic.rank = 20;
    const before = parentOf(authority).anxP;
    step(authority, 1);
    expect(authority.state.node).toBe(NodeId.R2);
    expect(parentOf(authority).anxP).toBe(before + 8);
  });

  it('参照系施压报告陈子轩与分差刺痛', () => {
    const authority = createStarted(1);
    acknowledgeAll(authority);
    step(authority, PHASE_RULES.phaseCount);

    const child = childOf(authority, FAMILY_A);
    child.academic.rank = 20;
    child.academic.aca = 400;
    const deltas = ReferenceEngine.applyPressure(authority.state, GameConfig.loadDefault(), FAMILY_A);
    expect(deltas.some((delta) => delta.code === 10 && delta.delta.toNumber() === 8)).toBe(true);
    expect(deltas.some((delta) => delta.code === 3 && delta.delta.toNumber() === -3)).toBe(true);
  });
});
