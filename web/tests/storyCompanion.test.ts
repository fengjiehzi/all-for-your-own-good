import { describe, expect, it } from 'vitest';
import { GameConfig } from '../src/core/config/gameConfig';
import { Channel, NodeId, Role } from '../src/core/contracts';
import type { ChildView, ParentView, ProjectedView, TeacherView } from '../src/core/projection/projectedViews';
import { BiasLevel } from '../src/core/projection/filterEngine';
import { StoryCompanion } from '../src/drama/storyCompanion';
import { acknowledgeAll, createStarted, PARENT } from './helpers';

const config = GameConfig.loadDefault();
const companion = new StoryCompanion(config);

function base(round: NodeId, phase: string): {
  round: NodeId;
  phase: string;
  playerId: number;
  revision: number;
  phaseEndsInSeconds: number | null;
  biasLevel: BiasLevel;
  isReady: boolean;
  lockSignals: null;
  epilogueSettlement: null;
} {
  return {
    round,
    phase,
    playerId: 0,
    revision: 0,
    phaseEndsInSeconds: null,
    biasLevel: BiasLevel.Light,
    isReady: false,
    lockSignals: null,
    epilogueSettlement: null,
  };
}

function childView(round: NodeId, phase: string): ChildView {
  return {
    ...base(round, phase),
    role: 'Child',
    selfState: {
      SAN: 80,
      SELF: 55,
      STA: 80,
      MAX_AP: 2,
      TRUST_P: 60,
      TRUST_T: 50,
      TRAUMA: 0,
      visualStage: 0,
      distortionWeight: 0,
    },
  };
}

function parentView(round: NodeId, phase: string): ParentView {
  return {
    ...base(round, phase),
    role: 'Parent',
    selfState: { FUND_K: 40, ANX_P: 40, EMP_P: 35, EXT_P: 40, visualStage: 0, distortionWeight: 0 },
  };
}

function teacherView(round: NodeId, phase: string): TeacherView {
  return {
    ...base(round, phase),
    role: 'Teacher',
    selfState: { KPI_T: 55, BURNOUT_T: 35, IDEAL_T: 55, ATTN_T: 2, visualStage: 0, distortionWeight: 0 },
  };
}

describe('StoryCompanion 剧情托管', () => {
  it('阶段 1 按性格权重挑选本阵营事件分支并给出牌面台词', () => {
    const view: ProjectedView = parentView(NodeId.R1, 'System');
    const beats = companion.plan(Role.Parent, view);
    expect(beats).toHaveLength(2);
    const first = beats[0];
    expect(first?.intent.intent).toBe('chooseEventOption');
    const intent = first?.intent;
    if (intent?.intent === 'chooseEventOption') {
      const event = config.getNodeEvent(NodeId.R1);
      expect(intent.eventId).toBe(event.id);
      const option = event.options.find(
        (candidate) => candidate.role === Role.Parent && candidate.id === intent.optionId,
      );
      expect(option).toBeDefined();
      expect(first?.visibleLine).toBe(option?.label);
    }
    expect(beats[1]?.intent.intent).toBe('acknowledge');
    expect(beats[1]?.visibleLine).toBeNull();
  });

  it('相同视角两次生成的计划完全一致（确定性）', () => {
    const view = teacherView(NodeId.R7, 'System');
    expect(companion.plan(Role.Teacher, view)).toEqual(companion.plan(Role.Teacher, view));
  });

  it('阶段 2 只挑 TrackA、无前置条件的话术卡，并把原话作为合奏台词', () => {
    const beats = companion.plan(Role.Child, childView(NodeId.R2, 'Communication'));
    const speech = beats[0];
    expect(speech?.intent.intent).toBe('playScriptCard');
    if (speech?.intent.intent === 'playScriptCard') {
      const card = config.getScriptCard(speech.intent.cardId);
      expect(card.applicableRoles).toContain(Role.Child);
      expect(card.channels).toContain(Channel.TrackA);
      expect(card.requirements).toHaveLength(0);
      expect(speech.visibleLine).toBe(card.line);
      expect(speech.intent.channel).toBe(Channel.TrackA);
    }
    expect(beats[1]?.intent.intent).toBe('endCommunication');
  });

  it('阶段 3 在精力预算内挑一张非补习梯次行动牌', () => {
    const view = childView(NodeId.R3, 'SecretAction');
    const beats = companion.plan(Role.Child, view);
    const action = beats[0];
    expect(action?.intent.intent).toBe('lockActions');
    if (action?.intent.intent === 'lockActions') {
      const slot = action.intent.slots[0];
      expect(slot).toBeDefined();
      if (slot !== undefined) {
        const card = config.getActionCard(slot.cardId);
        expect(card.role).toBe(Role.Child);
        expect(card.tutorTierK).toBe(0);
        expect(card.apCost).toBeLessThanOrEqual(view.selfState.MAX_AP);
        expect(action.visibleLine).toBe(card.name);
      }
    }
    expect(beats[1]?.intent.intent).toBe('lockActions');
  });

  it('阶段 4–6 只提交推进意图，不产生额外演出台词', () => {
    expect(companion.plan(Role.Parent, parentView(NodeId.R5, 'RevealAndResolution'))[0]?.intent.intent).toBe('skipPlayback');
    expect(companion.plan(Role.Parent, parentView(NodeId.R5, 'ExamAndRanking'))[0]?.intent.intent).toBe('dismissReport');
    const aftermath = companion.plan(Role.Parent, parentView(NodeId.R5, 'Aftermath'));
    expect(aftermath[0]?.intent.intent).toBe('proceedToNextNode');
    expect(aftermath[0]?.visibleLine).toBeNull();
  });

  it('生成的托管指令能被权威端接受', () => {
    const authority = createStarted(20260202);
    acknowledgeAll(authority);
    const view = authority.projectFor(PARENT);
    const beats = companion.plan(Role.Parent, view);
    for (const beat of beats) {
      const result = authority.submit(PARENT, beat.intent);
      expect(result.isAccepted, result.reason ?? undefined).toBe(true);
    }
  });
});
