import { describe, expect, it } from 'vitest';
import { GameConfig } from '../src/core/config/gameConfig';
import { NodeId, Role, TIMELINE, TurnPhase } from '../src/core/contracts';
import type { ChildView, ParentView, ProjectedView, TeacherView } from '../src/core/projection/projectedViews';
import { BiasLevel } from '../src/core/projection/filterEngine';
import { DramaDirector } from '../src/drama/dramaDirector';
import { propIdFor } from '../src/art/artCatalog';
import { tryGetCountdownDuration } from '../src/ui/countdownPolicy';
import { acknowledgeAll, createStarted, CHILD } from './helpers';

const config = GameConfig.loadDefault();
const director = new DramaDirector(config);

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
    playerId: 1,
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
      MAX_AP: 3,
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
    selfState: {
      FUND_K: 40,
      ANX_P: 40,
      EMP_P: 35,
      EXT_P: 40,
      visualStage: 0,
      distortionWeight: 0,
    },
  };
}

function teacherView(round: NodeId, phase: string): TeacherView {
  return {
    ...base(round, phase),
    role: 'Teacher',
    selfState: {
      KPI_T: 55,
      BURNOUT_T: 35,
      IDEAL_T: 55,
      ATTN_T: 3,
      visualStage: 0,
      distortionWeight: 0,
    },
  };
}

const PHASES: readonly { name: string; phase: TurnPhase }[] = [
  { name: 'System', phase: TurnPhase.System },
  { name: 'Communication', phase: TurnPhase.Communication },
  { name: 'SecretAction', phase: TurnPhase.SecretAction },
  { name: 'RevealAndResolution', phase: TurnPhase.RevealAndResolution },
  { name: 'ExamAndRanking', phase: TurnPhase.ExamAndRanking },
  { name: 'Aftermath', phase: TurnPhase.Aftermath },
];

describe('DramaDirector 情景剧导演', () => {
  it('R1 阶段 1 用节点事件生成 A/B 盲选，且不泄露内部公式 note', () => {
    const view = childView(NodeId.R1, 'System');
    const scene = director.directionFor(Role.Child, view);
    const event = config.getNodeEvent(NodeId.R1);
    const expected = event.options.filter((option) => option.role === Role.Child);

    expect(scene.sceneKey).toBe('school_gate_day_clear');
    expect(scene.eventArtId).toBe('R1');
    expect(scene.prop?.title).toBe(event.title);
    expect(scene.choices).toHaveLength(expected.length);
    expect(scene.choices.map((choice) => choice.label)).toEqual(expected.map((option) => option.label));
    for (const choice of scene.choices) {
      expect(choice.hint).toBe('结果稍后揭晓');
      expect(choice.intent.intent).toBe('chooseEventOption');
      if (choice.intent.intent === 'chooseEventOption') {
        expect(choice.intent.eventId).toBe(event.id);
      }
    }
    const serialized = JSON.stringify(scene);
    for (const option of expected) {
      if (option.note !== null) {
        expect(serialized.includes(option.note)).toBe(false);
      }
    }
  });

  it('R4 阶段 1 家长视角使用定制剧本与道具文案', () => {
    const scene = director.directionFor(Role.Parent, parentView(NodeId.R4, 'System'));
    expect(scene.prop?.title).toBe('家长会散场时塞进手里的单子');
    expect(scene.prop?.body).toContain('6,000 元');
    // 文案里写的是“强化双科班”，不命中 ArtCatalog 的“强化班”关键词，按原版行为回退到事件插画。
    expect(scene.propArtId).toBeNull();
    expect(scene.eventArtId).toBe('R4');
    expect(scene.sceneKey).toBe('school_corridor_dusk');
    expect(scene.actors.some((actor) => actor.actor === 'Parent')).toBe(true);
  });

  it('阶段 3 展示具体行动，保留实际费用且不暴露配置说明', () => {
    const scene = director.directionFor(Role.Child, childView(NodeId.R1, 'SecretAction'));
    expect(scene.choices.map(c => c.artId)).toEqual(['ACT-C01','ACT-C02','ACT-C05']);
    for (const choice of scene.choices) {
      expect(choice.intent.intent).toBe('lockActions');
      if (choice.intent.intent !== 'lockActions') continue;
      const card = config.getActionCard(choice.artId!);
      expect(choice.intent.slots[0]?.apCost).toBe(card.apCost);
      expect(choice.hint).not.toMatch(/AP|行动牌/);
      if (card.note) expect(choice.hint).not.toContain(card.note);
    }
  });

  it('选科时共情不足保留两句相关话术，达到门槛后才出现第三句', () => {
    const view = parentView(NodeId.R3, 'Communication');
    const choices = director.directionFor(Role.Parent, view).choices;
    expect(choices.map(choice => choice.artId)).toEqual(['CARD_GUILT_04', 'CARD_COMP_06']);
    const message = choices[1]!;
    expect(message.hint).toBe('家校私聊');
    expect(message.label).toContain('画画');
    expect(message.intent).toMatchObject({ intent: 'playScriptCard', phraseParts: [message.label] });
    view.selfState.EMP_P = 55;
    const unlocked = director.directionFor(Role.Parent, view).choices;
    expect(unlocked).toHaveLength(3);
    expect(unlocked[2]?.artId).toBe('CARD_ICE_BREAK_P');
  });

  it('六个阶段的推进意图与底层契约一致', () => {
    const round = NodeId.R2;
    expect(director.directionFor(Role.Child, childView(round, 'System')).readyIntent.intent).toBe('acknowledge');
    expect(director.directionFor(Role.Child, childView(round, 'Communication')).readyIntent.intent).toBe('endCommunication');
    expect(director.directionFor(Role.Child, childView(round, 'SecretAction')).readyIntent.intent).toBe('lockActions');
    expect(director.directionFor(Role.Child, childView(round, 'RevealAndResolution')).readyIntent.intent).toBe('skipPlayback');
    expect(director.directionFor(Role.Child, childView(round, 'ExamAndRanking')).readyIntent.intent).toBe('dismissReport');
    expect(director.directionFor(Role.Child, childView(round, 'Aftermath')).readyIntent.intent).toBe('proceedToNextNode');
  });

  it('R1–R12 × 6 阶段 × 3 视角都产出可演出的完整场景', () => {
    for (const round of [NodeId.R1, NodeId.R3, NodeId.R4, NodeId.R7, NodeId.R10, NodeId.R12]) {
      for (const { name } of PHASES) {
        for (const role of [Role.Child, Role.Parent, Role.Teacher]) {
          const view: ProjectedView = role === Role.Child
            ? childView(round, name)
            : role === Role.Parent
              ? parentView(round, name)
              : teacherView(round, name);
          const scene = director.directionFor(role, view);
          expect(scene.line.length).toBeGreaterThan(0);
          expect(scene.sceneTitle.length).toBeGreaterThan(0);
          expect(scene.sceneKey.length).toBeGreaterThan(0);
          expect(scene.actors.length).toBeGreaterThan(0);
          expect(scene.eventArtId).toBe(NodeId[round]);
        }
      }
    }
  });

  it('生成的事件盲选意图能被权威端接受', () => {
    const authority = createStarted(20260101);
    acknowledgeAll(authority);
    const view = authority.projectFor(CHILD);
    const scene = director.directionFor(Role.Child, view);
    const choice = scene.choices[0];
    expect(choice).toBeDefined();
    if (choice === undefined) {
      return;
    }
    const result = authority.submit(CHILD, choice.intent);
    expect(result.isAccepted).toBe(true);
  });

  it('道具关键词映射覆盖常见舞台道具', () => {
    expect(propIdFor('红笔花名册', '')).toBe('redpen_roster');
    expect(propIdFor('成绩单', '')).toBe('report_card');
    expect(propIdFor('暑期强化班缴费单', '')).toBe('tutoring_receipt');
    expect(propIdFor('餐桌上的账单', '房贷扣款日')).toBe('mortgage_notice');
    expect(propIdFor('带锁抽屉里的速写本', '')).toBe('sketchbook');
    expect(propIdFor('志愿表', '')).toBe('application_form');
    expect(propIdFor('某个不存在的东西', '')).toBeNull();
  });

  it('上下幕标准名与幕次可供标题栏使用', () => {
    expect(TIMELINE.standardName(NodeId.R1)).toBe('高一上期中');
    expect(TIMELINE.actName(TIMELINE.act(NodeId.R4))).toBe('第一幕·高一');
  });

  it('场景化倒计时只在世界观限时点出现', () => {
    expect(tryGetCountdownDuration(childView(NodeId.R4, 'Communication'))).toBe(120);
    expect(tryGetCountdownDuration(childView(NodeId.R3, 'System'))).toBe(30);
    expect(tryGetCountdownDuration(childView(NodeId.R7, 'System'))).toBe(30);
    expect(tryGetCountdownDuration(childView(NodeId.R10, 'System'))).toBe(30);
    expect(tryGetCountdownDuration(childView(NodeId.R13, 'VolunteerLockIn'))).toBe(60);
    expect(tryGetCountdownDuration(childView(NodeId.R1, 'System'))).toBeNull();
    expect(tryGetCountdownDuration(childView(NodeId.R13, 'ScoreReveal'))).toBeNull();
  });
});
