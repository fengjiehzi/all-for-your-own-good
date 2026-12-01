import { describe, expect, it } from 'vitest';
import { acknowledgeAll, CHILD, PARENT, TEACHER, createStarted, step } from './helpers';
import { GameAuthority } from '../src/core/authority/gameAuthority';
import { GameConfig } from '../src/core/config/gameConfig';
import { Dec } from '../src/core/numerics/decimalMath';
import {
  EndingId,
  EndingSpectrum,
  FAMILY_A,
  FAMILY_B,
  NodeId,
  PHASE_RULES,
  ParentWinTrack,
  Role,
  TIMELINE,
  TurnPhase,
  WinCombination,
} from '../src/core/contracts';
import type { EndingVerdict } from '../src/core/endings/endings';
import { createExtended5, createStandard3 } from '../src/core/state/matchSetup';
import { BiasLevel } from '../src/core/projection/filterEngine';
import { findBlackboxLeaks, findForbiddenFieldLeaks } from '../src/core/projection/projectionAudit';
import { availableActionPoints } from '../src/core/projection/stateProjection';
import type { ChildView, ProjectedView, TeacherView } from '../src/core/projection/projectedViews';
import { toWireView } from '../src/core/projection/projectedViews';
import { CardPlacement } from '../src/core/actions/types';

function createStartedMatch(): GameAuthority {
  const authority = new GameAuthority(createStandard3(1), GameConfig.loadDefault());
  authority.start();
  return authority;
}

function createMatchWithSampleTruth(): GameAuthority {
  const authority = createStartedMatch();
  const child = authority.state.getChild(FAMILY_A).child!;
  child.academic.aca = 528;
  child.san = 34;
  child.self = 42;
  child.sta = 24;
  child.trustP = 44;
  child.trustT = 48;
  child.trauma = 3;

  const parent = authority.state.getPlayer(PARENT).parent!;
  parent.fundK = new Dec(12);
  parent.anxP = 72;
  parent.empP = 35;
  parent.extP = 80;
  return authority;
}

function wire(view: ProjectedView): Record<string, unknown> {
  return JSON.parse(JSON.stringify(toWireView(view))) as Record<string, unknown>;
}

describe('Projection 裁剪视图与零泄露审计', () => {
  it('家长视图只携带自身真值', () => {
    const authority = createMatchWithSampleTruth();
    const view = authority.projectFor(PARENT);
    expect(view.role).toBe('Parent');
    expect(view.round).toBe(NodeId.R0);
    expect(view.selfState).toMatchObject({ FUND_K: 12, ANX_P: 72, EMP_P: 35, EXT_P: 80, visualStage: 3 });
    expect(view.selfState).toMatchObject({ distortionWeight: 0.73 });
    expect(view.biasLevel).toBe(BiasLevel.Severe);

    const json = JSON.stringify(toWireView(view));
    expect(json).toContain('"FUND_K":12');
    expect(json).toContain('"ANX_P":72');
    expect(json).toContain('"EXT_P":80');
    expect(json).toContain('"distortionWeight":0.73');
    expect(json).not.toContain('sanExact');
    expect(json).not.toContain('secretItems');
    expect(findBlackboxLeaks(view)).toEqual([]);
    expect(findForbiddenFieldLeaks(view)).toEqual([]);
  });

  it('孩子视图展示自身真值且 STA < 30 时降为 2 AP', () => {
    const authority = createMatchWithSampleTruth();
    const view = authority.projectFor(CHILD);
    expect(view.role).toBe('Child');
    expect(view.selfState).toMatchObject({
      SAN: 34,
      SELF: 42,
      STA: 24,
      MAX_AP: 2,
      TRAUMA: 3,
      visualStage: 2,
      distortionWeight: 0.54,
    });
    expect(view.biasLevel).toBe(BiasLevel.Moderate);
    expect(view.role === 'Child' ? view.parentObserved : undefined).toBeUndefined();
    expect(findBlackboxLeaks(view)).toEqual([]);
    expect(findForbiddenFieldLeaks(view)).toEqual([]);
  });

  it('老师视图展示自身真值且没有家庭账本', () => {
    const authority = createMatchWithSampleTruth();
    const teacher = authority.state.getPlayer(TEACHER).teacher!;
    teacher.kpiT = 56;
    teacher.burnoutT = 64;
    teacher.idealT = 52;

    const view = authority.projectFor(TEACHER);
    expect(view.selfState).toMatchObject({ KPI_T: 56, BURNOUT_T: 64, IDEAL_T: 52, ATTN_T: 3, visualStage: 2 });
    expect(view.selfState).toMatchObject({ distortionWeight: 0.58 });
    expect(JSON.stringify(toWireView(view))).toContain('"KPI_T":56');
    expect(findBlackboxLeaks(view)).toEqual([]);
    expect(findForbiddenFieldLeaks(view)).toEqual([]);
  });

  it('锁定信号只携带座位身份与 isLocked', () => {
    const authority = createStartedMatch();
    acknowledgeAll(authority);
    step(authority);
    step(authority);

    const result = authority.submit(PARENT, {
      intent: 'lockActions',
      slots: [{ cardId: 'ACT-P01', placement: CardPlacement.Hidden, apCost: 1, tutorTierK: null }],
    });
    expect(result.isAccepted).toBe(true);

    const childView = authority.projectFor(CHILD);
    expect(authority.state.phase).toBe(TurnPhase.SecretAction);
    expect(childView.lockSignals).not.toBeNull();
    const signal = childView.lockSignals!.find((entry) => entry.role === Role.Parent)!;
    expect(signal.playerId).toBe(0);
    expect(signal.isLocked).toBe(true);

    const wireSignal = wire(childView).lockSignals as Array<Record<string, unknown>>;
    expect(wireSignal[0]).toEqual({ role: 'Parent', isLocked: true, playerId: 0 });
  });

  it('5 人局锁定信号带 playerId 与 family 且不泄露卡槽', () => {
    const authority = new GameAuthority(createExtended5(1));
    authority.start();
    acknowledgeAll(authority);
    step(authority);
    step(authority);

    const parentB = [...authority.state.players.values()].find((player) => player.role === Role.Parent && player.family === FAMILY_B)!.id;
    const teacher = [...authority.state.players.values()].find((player) => player.role === Role.Teacher)!.id;
    expect(
      authority.submit(parentB, {
        intent: 'lockActions',
        slots: [{ cardId: 'ACT-P01', placement: CardPlacement.Hidden, apCost: 1, tutorTierK: null }],
      }).isAccepted,
    ).toBe(true);

    const teacherView = authority.projectFor(teacher);
    const signal = teacherView.lockSignals!.find((entry) => entry.playerId === parentB)!;
    expect(signal.role).toBe(Role.Parent);
    expect(signal.isLocked).toBe(true);
    expect(signal.family).toBe('B');
    const json = JSON.stringify(toWireView(teacherView));
    expect(json).toContain('"family":"B"');
    expect(json).not.toContain('ACT-P01');
  });

  it('整局所有视角持续通过零泄露审计', () => {
    const authority = createStartedMatch();
    acknowledgeAll(authority);

    for (let index = 0; index < TIMELINE.roundCount * PHASE_RULES.phaseCount; index++) {
      step(authority);
      for (const player of authority.players) {
        const view = authority.projectFor(player);
        expect(findBlackboxLeaks(view)).toEqual([]);
        expect(findForbiddenFieldLeaks(view)).toEqual([]);
      }
    }
    expect(authority.state.node).toBe(NodeId.R13);
  });

  it('家长滤镜四级判定严格单端、无死区', () => {
    const rows: Array<[number, number, number, BiasLevel, number]> = [
      [40, 35, 40, BiasLevel.Light, 0],
      [45, 35, 40, BiasLevel.Light, 1],
      [40, 24, 40, BiasLevel.Light, 1],
      [40, 35, 60, BiasLevel.Light, 1],
      [45, 24, 40, BiasLevel.Moderate, 2],
      [60, 35, 40, BiasLevel.Moderate, 2],
      [70, 35, 80, BiasLevel.Severe, 3],
      [40, 15, 40, BiasLevel.Severe, 3],
      [80, 50, 40, BiasLevel.Severe, 3],
    ];
    for (const [anxP, empP, extP, expectedLevel, expectedStage] of rows) {
      const authority = createStartedMatch();
      const parent = authority.state.getPlayer(PARENT).parent!;
      parent.anxP = anxP;
      parent.empP = empP;
      parent.extP = extP;
      const view = authority.projectFor(PARENT);
      expect(view.biasLevel).toBe(expectedLevel);
      expect(view.selfState.visualStage).toBe(expectedStage);
    }
  });

  it('家长滤镜不因孩子 TRUST_P / SAN 产生侧信道', () => {
    const authority = createStartedMatch();
    const parent = authority.state.getPlayer(PARENT).parent!;
    parent.anxP = 30;
    parent.empP = 50;
    parent.extP = 30;

    const child = authority.state.getChild(FAMILY_A).child!;
    child.trustP = 0;
    child.san = 0;

    const view = authority.projectFor(PARENT);
    expect(view.biasLevel).toBe(BiasLevel.Light);
    expect(view.selfState.visualStage).toBe(0);
  });

  it('孩子滤镜四级判定', () => {
    const rows: Array<[number, number, number, number, BiasLevel, number]> = [
      [80, 60, 50, 0, BiasLevel.Light, 0],
      [64, 60, 50, 0, BiasLevel.Light, 1],
      [80, 54, 50, 0, BiasLevel.Light, 1],
      [80, 60, 44, 0, BiasLevel.Light, 1],
      [80, 60, 50, 2, BiasLevel.Light, 1],
      [49, 60, 60, 0, BiasLevel.Moderate, 2],
      [80, 44, 60, 0, BiasLevel.Moderate, 2],
      [80, 60, 39, 0, BiasLevel.Moderate, 2],
      [24, 60, 60, 0, BiasLevel.Severe, 3],
      [80, 29, 60, 0, BiasLevel.Severe, 3],
    ];
    for (const [san, trustP, trustT, trauma, expectedLevel, expectedStage] of rows) {
      const authority = createStartedMatch();
      const child = authority.state.getChild(FAMILY_A).child!;
      child.san = san;
      child.trustP = trustP;
      child.trustT = trustT;
      child.trauma = trauma;
      const view = authority.projectFor(CHILD);
      expect(view.biasLevel).toBe(expectedLevel);
      expect(view.selfState.visualStage).toBe(expectedStage);
    }
  });

  it('老师滤镜四级判定（IDEAL_T <= 25 直接重度）', () => {
    const rows: Array<[number, number, BiasLevel, number]> = [
      [35, 55, BiasLevel.Light, 0],
      [45, 55, BiasLevel.Light, 1],
      [35, 39, BiasLevel.Light, 1],
      [60, 55, BiasLevel.Moderate, 2],
      [80, 55, BiasLevel.Severe, 3],
      [10, 25, BiasLevel.Severe, 3],
      [10, 24, BiasLevel.Severe, 3],
    ];
    for (const [burnoutT, idealT, expectedLevel, expectedStage] of rows) {
      const authority = createStartedMatch();
      const teacher = authority.state.getPlayer(TEACHER).teacher!;
      teacher.burnoutT = burnoutT;
      teacher.idealT = idealT;
      const view = authority.projectFor(TEACHER);
      expect(view.biasLevel).toBe(expectedLevel);
      expect(view.selfState.visualStage).toBe(expectedStage);
    }
  });

  it('ProjectionAudit 能抓出大小写与协议别名变体', () => {
    const childLeakJson = '{"selfState":{"SAN":50},"leak":{"FUND_K":12,"extP":80,"kpiT":55}}';
    const childLeaks = findBlackboxLeaks(Role.Child, childLeakJson);
    expect(childLeaks).toContain(9);
    expect(childLeaks).toContain(12);
    expect(childLeaks).toContain(13);

    const parentLeakJson =
      '{"selfState":{"FUND_K":40},"childObserved":{"sanExact":34,"secretItems":["Nokia"],"ACA_Range":"515~540"},"teacher":{"burnoutT":70}}';
    expect(findBlackboxLeaks(Role.Parent, parentLeakJson)).toContain(14);
    const parentForbidden = findForbiddenFieldLeaks(Role.Parent, parentLeakJson);
    expect(parentForbidden).toContain('sanExact');
    expect(parentForbidden).toContain('secretItems');
    expect(parentForbidden).toContain('burnoutT');
    expect(parentForbidden).not.toContain('FUND_K');
    expect(parentForbidden).not.toContain('ACA_Range');

    const teacherLeakJson = '{"selfState":{"KPI_T":60},"leak":{"fundK":10,"selfExact":40,"traumaExact":3}}';
    const teacherLeaks = findBlackboxLeaks(Role.Teacher, teacherLeakJson);
    expect(teacherLeaks).toContain(9);
    expect(teacherLeaks).toContain(4);
    expect(teacherLeaks).toContain(8);
  });

  it('扩展视图字段按契约名序列化', () => {
    const childView = {
      role: 'Child',
      round: NodeId.R4,
      phase: 'Aftermath',
      playerId: 1,
      revision: 0,
      phaseEndsInSeconds: null,
      biasLevel: BiasLevel.Moderate,
      isReady: false,
      lockSignals: null,
      epilogueSettlement: null,
      selfState: {
        SAN: 34,
        SELF: 42,
        STA: 24,
        MAX_AP: 2,
        TRUST_P: 44,
        TRUST_T: 48,
        TRAUMA: 3,
        ACA_Range: '515~540',
        RANK: 18,
        ACA_FeelTag: '压轴题卡壳',
        visualStage: 2,
        distortionWeight: 0.54,
      },
      teacherObserved: { attentionFeelTag: '课堂点名两次' },
      topFiveBoard: [{ name: '林思远', RANK: 4, ACA_Range: '585~600' }],
    } satisfies ChildView;

    const childJson = JSON.stringify(toWireView(childView));
    expect(childJson).toContain('"ACA_Range":"515~540"');
    expect(childJson).toContain('"RANK":18');
    expect(childJson).toContain('"teacherObserved"');
    expect(childJson).toContain('"topFiveBoard"');
    expect(findForbiddenFieldLeaks(childView)).toEqual([]);

    const verdict: EndingVerdict = {
      round: NodeId.R13,
      phase: 'Epilogue_Settlement',
      scoreGaokao: 688,
      verdicts: { winChild: false, winParent: true, parentWinTrack: ParentWinTrack.P1_PrestigeScore, winTeacher: true },
      winCombination: WinCombination.Comb6_ParentTeacher,
      endingSpectrum: EndingSpectrum.A,
      endingId: EndingId.END_6A,
      truthTimelineUnlocked: false,
    };
    const teacherView = {
      role: 'Teacher',
      round: NodeId.R13,
      phase: 'Epilogue_Settlement',
      playerId: 2,
      revision: 0,
      phaseEndsInSeconds: null,
      biasLevel: BiasLevel.Light,
      isReady: false,
      lockSignals: null,
      epilogueSettlement: verdict,
      selfState: { KPI_T: 60, BURNOUT_T: 30, IDEAL_T: 55, ATTN_T: 3, visualStage: 0, distortionWeight: 0.1 },
      classRoster: {
        linSiyuan: { ACA: 592, RANK: 4 },
        protagonist: { ACA: 528, RANK: 18, trend: -4, teacherFilterTag: '近期走神' },
      },
    } satisfies TeacherView;

    const teacherJson = JSON.stringify(toWireView(teacherView));
    expect(teacherJson).toContain('"trend":-4');
    expect(teacherJson).toContain('"epilogueSettlement"');
    expect(teacherJson).toContain('"truthTimelineUnlocked":false');
    expect(findForbiddenFieldLeaks(teacherView)).toEqual([]);
  });

  it('可用行动点在 STA=30 时由 3 降为 2', () => {
    expect(availableActionPoints({ academic: { aca: 0, rank: null, mod: 0 }, san: 0, self: 0, sta: 30, trustP: 0, trustT: 0, trauma: 0 })).toBe(3);
    expect(availableActionPoints({ academic: { aca: 0, rank: null, mod: 0 }, san: 0, self: 0, sta: 29, trustP: 0, trustT: 0, trauma: 0 })).toBe(2);
  });
});
