import { describe, expect, it } from 'vitest';
import { acknowledgeAll, createStarted, step } from '../helpers';
import { GameAuthority } from '../../src/core/authority/gameAuthority';
import { EpilogueStage, FAMILY_A, NodeId, PHASE_RULES, Role, TIMELINE, TurnPhase } from '../../src/core/contracts';
import { CardPlacement, actionSlot } from '../../src/core/actions/types';
import { createExtended5, createStandard3 } from '../../src/core/state/matchSetup';
import { toWireView } from '../../src/core/projection/projectedViews';

const PARENT = 0;
const CHILD = 1;
const TEACHER = 2;

function createStartedMatch(): GameAuthority {
  return createStarted(1);
}

describe('TurnFlow 状态机流转与 R13 门禁', () => {
  it('R0 需要全员就绪才进入 R1', () => {
    const authority = createStartedMatch();
    expect(authority.state.node).toBe(NodeId.R0);
    expect(authority.state.phase).toBeNull();
    expect(authority.projectFor(PARENT).phase).toBe('Prologue_CardBuild');

    expect(authority.submit(PARENT, { intent: 'acknowledge' }).isAccepted).toBe(true);
    expect(authority.submit(CHILD, { intent: 'acknowledge' }).isAccepted).toBe(true);
    expect(authority.state.node).toBe(NodeId.R0);

    expect(authority.submit(TEACHER, { intent: 'acknowledge' }).isAccepted).toBe(true);
    expect(authority.state.node).toBe(NodeId.R1);
    expect(authority.state.phase).toBe(TurnPhase.System);
  });

  it('超时按契约顺序走完 6 阶段', () => {
    const authority = createStartedMatch();
    acknowledgeAll(authority);

    expect(authority.state.phase).toBe(TurnPhase.System);
    expect(authority.projectFor(PARENT).phaseEndsInSeconds).toBe(20);

    step(authority);
    expect(authority.state.phase).toBe(TurnPhase.Communication);
    step(authority);
    expect(authority.state.phase).toBe(TurnPhase.SecretAction);
    step(authority);
    expect(authority.state.phase).toBe(TurnPhase.RevealAndResolution);
    step(authority);
    expect(authority.state.phase).toBe(TurnPhase.ExamAndRanking);
    step(authority);
    expect(authority.state.phase).toBe(TurnPhase.Aftermath);
    step(authority);

    expect(authority.state.node).toBe(NodeId.R2);
    expect(authority.state.phase).toBe(TurnPhase.System);
  });

  it('全员就绪立即结束阶段', () => {
    const authority = createStartedMatch();
    acknowledgeAll(authority);
    authority.advance(1000);

    expect(authority.submit(PARENT, { intent: 'acknowledge' }).isAccepted).toBe(true);
    expect(authority.submit(CHILD, { intent: 'acknowledge' }).isAccepted).toBe(true);
    expect(authority.state.phase).toBe(TurnPhase.System);
    expect(authority.submit(TEACHER, { intent: 'acknowledge' }).isAccepted).toBe(true);

    expect(authority.state.phase).toBe(TurnPhase.Communication);
    expect(authority.state.gameTimeMs).toBe(1000);
  });

  it('跨阶段意图被拒', () => {
    const authority = createStartedMatch();
    acknowledgeAll(authority);

    const rejected = authority.submit(PARENT, { intent: 'lockActions', slots: [] });
    expect(rejected.isAccepted).toBe(false);
    expect((rejected.reason ?? '').length).toBeGreaterThan(0);
    expect(authority.state.phase).toBe(TurnPhase.System);
    expect(authority.submit(99, { intent: 'acknowledge' }).isAccepted).toBe(false);
  });

  it('同一阶段不能重复就绪', () => {
    const authority = createStartedMatch();
    acknowledgeAll(authority);
    expect(authority.submit(PARENT, { intent: 'acknowledge' }).isAccepted).toBe(true);
    expect(authority.submit(PARENT, { intent: 'acknowledge' }).isAccepted).toBe(false);
  });

  it('阶段 5 收起成绩单会推进到阶段 6', () => {
    const authority = createStartedMatch();
    acknowledgeAll(authority);
    step(authority);
    step(authority);
    step(authority);
    step(authority);
    expect(authority.state.phase).toBe(TurnPhase.ExamAndRanking);
    expect(authority.projectFor(PARENT).phaseEndsInSeconds).toBe(20);

    expect(authority.submit(PARENT, { intent: 'dismissReport' }).isAccepted).toBe(true);
    expect(authority.submit(PARENT, { intent: 'dismissReport' }).isAccepted).toBe(false);
    expect(authority.projectFor(PARENT).isReady).toBe(true);
    expect(authority.state.phase).toBe(TurnPhase.ExamAndRanking);

    expect(authority.submit(CHILD, { intent: 'dismissReport' }).isAccepted).toBe(true);
    expect(authority.state.phase).toBe(TurnPhase.ExamAndRanking);
    expect(authority.submit(TEACHER, { intent: 'dismissReport' }).isAccepted).toBe(true);
    expect(authority.state.phase).toBe(TurnPhase.Aftermath);
  });

  it('阶段 4 结束时 SAN = 0 熔断直通 R13', () => {
    const authority = createStartedMatch();
    acknowledgeAll(authority);
    step(authority);
    step(authority);

    authority.state.getChild(FAMILY_A).child!.san = 0;
    step(authority);

    expect(authority.state.node).toBe(NodeId.R1);
    expect(authority.state.phase).toBe(TurnPhase.RevealAndResolution);

    step(authority);
    expect(authority.state.node).toBe(NodeId.R13);
    expect(authority.state.earlyCollapse).toBe(true);
    expect(authority.state.isFamilyDropout(FAMILY_A)).toBe(true);
    expect(authority.state.epilogueStage).toBe(EpilogueStage.ScoreReveal);
    expect(authority.projectFor(CHILD).phase).toBe('ScoreReveal');
  });

  it('5 人局单生崩盘只冻结该家庭', () => {
    const authority = new GameAuthority(createExtended5(1));
    authority.start();
    acknowledgeAll(authority);
    step(authority);
    step(authority);
    step(authority);

    const childA = authority.state.getChild(FAMILY_A);
    const childB = authority.state.getChild(2);
    const parentA = [...authority.state.players.values()].find((player) => player.role === Role.Parent && player.family === FAMILY_A)!;
    const parentB = [...authority.state.players.values()].find((player) => player.role === Role.Parent && player.family === 2)!;
    const teacher = [...authority.state.players.values()].find((player) => player.role === Role.Teacher)!;

    childA.child!.san = 0;
    step(authority);

    expect(authority.state.node).toBe(NodeId.R1);
    expect(authority.state.phase).toBe(TurnPhase.ExamAndRanking);
    expect(authority.state.earlyCollapse).toBe(false);
    expect(authority.state.hasChildAtCollapse).toBe(true);
    expect(authority.state.allChildrenAtCollapse).toBe(false);
    expect(authority.state.isFamilyDropout(FAMILY_A)).toBe(true);
    expect(authority.state.isFamilyDropout(2)).toBe(false);

    expect(authority.submit(parentA.id, { intent: 'dismissReport' }).isAccepted).toBe(false);
    expect(authority.submit(childA.id, { intent: 'dismissReport' }).isAccepted).toBe(false);
    expect(authority.submit(parentB.id, { intent: 'dismissReport' }).isAccepted).toBe(true);
    expect(authority.submit(childB.id, { intent: 'dismissReport' }).isAccepted).toBe(true);
    expect(authority.state.phase).toBe(TurnPhase.ExamAndRanking);
    expect(authority.submit(teacher.id, { intent: 'dismissReport' }).isAccepted).toBe(true);
    expect(authority.state.phase).toBe(TurnPhase.Aftermath);
  });

  it('5 人局双生崩盘才全局提前切入 R13', () => {
    const authority = new GameAuthority(createExtended5(1));
    authority.start();
    acknowledgeAll(authority);
    step(authority);
    step(authority);
    step(authority);

    authority.state.getChild(FAMILY_A).child!.san = 0;
    step(authority);
    expect(authority.state.phase).toBe(TurnPhase.ExamAndRanking);

    step(authority);
    authority.state.getChild(2).child!.san = 0;
    step(authority);

    expect(authority.state.node).toBe(NodeId.R13);
    expect(authority.state.earlyCollapse).toBe(true);
    expect(authority.state.allChildrenAtCollapse).toBe(true);
    expect(authority.state.isFamilyDropout(FAMILY_A)).toBe(true);
    expect(authority.state.isFamilyDropout(2)).toBe(true);
    expect(authority.state.epilogueStage).toBe(EpilogueStage.ScoreReveal);
  });

  it('真相时间轴抵达 R13 后仍保持锁定', () => {
    const authority = createStartedMatch();
    acknowledgeAll(authority);

    for (let index = 0; index < TIMELINE.roundCount * PHASE_RULES.phaseCount && authority.state.node !== NodeId.R13; index++) {
      step(authority);
      expect(authority.tryGetTruthTimeline()).toBeNull();
    }
    expect(authority.state.node).toBe(NodeId.R13);
    expect(authority.state.isTruthTimelineUnlocked).toBe(false);
    expect(authority.tryGetTruthTimeline()).toBeNull();
  });

  it('真相快照独立于实时状态', () => {
    const authority = createStartedMatch();
    acknowledgeAll(authority);

    for (let index = 0; index < PHASE_RULES.phaseCount; index++) {
      step(authority);
    }

    expect(authority.state.truthTimeline.length).toBe(1);
    const snapshot = authority.state.truthTimeline[0]!;
    const liveChild = authority.state.getChild(FAMILY_A);
    const snapChild = snapshot.players.get(CHILD)!;
    expect(liveChild.child!.san).toBe(snapChild.child!.san);
    liveChild.child!.san = 1;
    expect(liveChild.child!.san).not.toBe(snapChild.child!.san);
  });

  it('R13 志愿意图只在志愿子阶段内合法', () => {
    const authority = createStartedMatch();
    acknowledgeAll(authority);
    for (let index = 0; index < TIMELINE.roundCount * PHASE_RULES.phaseCount && authority.state.node !== NodeId.R13; index++) {
      step(authority);
    }
    expect(authority.state.node).toBe(NodeId.R13);
    expect(authority.state.epilogueStage).toBe(EpilogueStage.ScoreReveal);
    expect(authority.submit(CHILD, { intent: 'submitVolunteerOption', optionSelf: true }).isAccepted).toBe(false);
    expect(authority.state.endingId).toBeNull();
    expect(authority.tryGetTruthTimeline()).toBeNull();
  });

  it('同种子同意图复现同一视图', () => {
    expect(runScriptedMatch(42)).toBe(runScriptedMatch(42));
  });

  it('Start 之前提交被拒', () => {
    const authority = new GameAuthority(createStandard3(1));
    expect(authority.submit(PARENT, { intent: 'acknowledge' }).isAccepted).toBe(false);
  });

  it('JumpTo 进入目标回合的阶段 1', () => {
    const authority = createStartedMatch();
    authority.jumpTo(NodeId.R4);
    expect(authority.state.node).toBe(NodeId.R4);
    expect(authority.state.phase).toBe(TurnPhase.System);
    expect(authority.state.readyPlayerIds.size).toBe(0);
    expect(authority.projectFor(CHILD).phaseEndsInSeconds).toBe(20);
  });

  it('JumpTo 拒绝非回合节点', () => {
    const authority = createStartedMatch();
    expect(() => authority.jumpTo(NodeId.R0)).toThrow();
    expect(() => authority.jumpTo(NodeId.R13)).toThrow();
  });
});

function runScriptedMatch(seed: number): string {
  const authority = new GameAuthority(createStandard3(seed));
  authority.start();
  acknowledgeAll(authority);
  step(authority);
  step(authority);
  void authority.submit(PARENT, {
    intent: 'lockActions',
    slots: [actionSlot('ACT-P01', CardPlacement.Hidden, 1)],
  });
  step(authority);
  return JSON.stringify(authority.players.map((player) => toWireView(authority.projectFor(player))));
}
