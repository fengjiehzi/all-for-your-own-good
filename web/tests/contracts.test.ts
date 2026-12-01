import { describe, expect, it } from 'vitest';
import {
  Act,
  ALL_NODES,
  CHANNELS,
  Channel,
  ENDING_CATALOG,
  EndingId,
  EndingSpectrum,
  NodeId,
  PHASE_RULES,
  Role,
  RULES,
  STATS,
  StatCode,
  StatDomain,
  TIMELINE,
  TurnPhase,
  VISION_MATRIX,
  Visibility,
  WinCombination,
  runsTurnPhases,
} from '../src/core/contracts';

describe('Contracts 契约表', () => {
  it('时间轴 14 节点、12 个标准回合', () => {
    expect(TIMELINE.nodeCount).toBe(ALL_NODES.length);
    expect(TIMELINE.roundCount).toBe(TIMELINE.rounds.length);
    expect(TIMELINE.rounds[0]).toBe(NodeId.R1);
    expect(TIMELINE.rounds[TIMELINE.rounds.length - 1]).toBe(NodeId.R12);
    expect(runsTurnPhases(NodeId.R0)).toBe(false);
    expect(runsTurnPhases(NodeId.R13)).toBe(false);
    for (const node of TIMELINE.rounds) {
      expect(runsTurnPhases(node)).toBe(true);
    }
  });

  it('节点名称与幕次符合契约', () => {
    expect(TIMELINE.standardName(NodeId.R0)).toBe('序幕·原生烙印建卡');
    expect(TIMELINE.standardName(NodeId.R3)).toBe('高一下分科/选科');
    expect(TIMELINE.standardName(NodeId.R4)).toBe('高一下期末（第一次家长会风暴）');
    expect(TIMELINE.standardName(NodeId.R10)).toBe('高三一模');
    expect(TIMELINE.standardName(NodeId.R13)).toBe('终章·高考放榜与志愿博弈');

    expect(TIMELINE.act(NodeId.R0)).toBe(Act.Prologue);
    expect(TIMELINE.act(NodeId.R1)).toBe(Act.SeniorOne);
    expect(TIMELINE.act(NodeId.R4)).toBe(Act.SeniorOne);
    expect(TIMELINE.act(NodeId.R8)).toBe(Act.SeniorTwo);
    expect(TIMELINE.act(NodeId.R12)).toBe(Act.SeniorThree);
    expect(TIMELINE.act(NodeId.R13)).toBe(Act.Epilogue);
  });

  it('6 个阶段顺序与名称', () => {
    expect(PHASE_RULES.all.length).toBe(6);
    PHASE_RULES.all.forEach((rule, index) => {
      expect(rule.phase).toBe((index + 1) as TurnPhase);
    });
    expect(PHASE_RULES.get(TurnPhase.System).englishName).toBe('System Phase');
    expect(PHASE_RULES.get(TurnPhase.Aftermath).englishName).toBe('Aftermath Phase');
  });

  it('阶段超时基线 D-01', () => {
    const expected: Array<[TurnPhase, number]> = [
      [TurnPhase.System, 20],
      [TurnPhase.Communication, 90],
      [TurnPhase.SecretAction, 60],
      [TurnPhase.RevealAndResolution, 15],
      [TurnPhase.ExamAndRanking, 20],
      [TurnPhase.Aftermath, 20],
    ];
    for (const [phase, seconds] of expected) {
      expect(PHASE_RULES.getTimeoutSeconds(NodeId.R1, phase)).toBe(seconds);
    }
  });

  it('R3/R7/R10 阶段 1 延长到 30s，R4 沟通延长到 120s', () => {
    for (const node of [NodeId.R3, NodeId.R7, NodeId.R10]) {
      expect(PHASE_RULES.getTimeoutSeconds(node, TurnPhase.System)).toBe(30);
    }
    expect(PHASE_RULES.getTimeoutSeconds(NodeId.R2, TurnPhase.System)).toBe(20);
    expect(PHASE_RULES.getTimeoutSeconds(NodeId.R4, TurnPhase.Communication)).toBe(120);
  });

  it('17 项指标：16 核心 + ATTN_T', () => {
    expect(STATS.coreAttributeCount).toBe(16);
    expect(STATS.totalCount).toBe(17);
    expect(STATS.all.length).toBe(17);
    expect(STATS.get(StatCode.ACA).domain).toBe(StatDomain.Common);
    expect(STATS.get(StatCode.TRAUMA).domain).toBe(StatDomain.Child);
    expect(STATS.get(StatCode.EXT_P).domain).toBe(StatDomain.Parent);
    expect(STATS.get(StatCode.ATTN_T).domain).toBe(StatDomain.Teacher);
  });

  it('指标定义符合契约', () => {
    const rows: Array<[StatCode, string, number, number, number]> = [
      [StatCode.ACA, '学业实力', 460, 0, 750],
      [StatCode.MOD, '考试发挥修正', 0, -50, 30],
      [StatCode.SAN, '心理防线', 80, 0, 100],
      [StatCode.SELF, '自我认同', 55, 0, 100],
      [StatCode.STA, '精力值', 80, 0, 100],
      [StatCode.TRUST_P, '亲子信任', 60, 0, 100],
      [StatCode.TRUST_T, '师生信任', 50, 0, 100],
      [StatCode.TRAUMA, '创伤烙印', 0, 0, 10],
      [StatCode.ANX_P, '社会体面/攀比焦虑', 40, 0, 100],
      [StatCode.EMP_P, '愧疚与共情', 35, 0, 100],
      [StatCode.EXT_P, '外部生存压力', 40, 0, 100],
      [StatCode.KPI_T, '教学绩效', 55, 0, 100],
      [StatCode.BURNOUT_T, '职业倦怠/外部压迫', 35, 0, 100],
      [StatCode.IDEAL_T, '教育初心', 55, 0, 100],
      [StatCode.ATTN_T, '关注配额', 3, 0, 3],
    ];
    for (const [code, name, initial, min, max] of rows) {
      const definition = STATS.get(code);
      expect(definition.chineseName).toBe(name);
      expect(definition.initialValue?.toNumber()).toBe(initial);
      expect(definition.min?.toNumber()).toBe(min);
      expect(definition.max?.toNumber()).toBe(max);
    }
  });

  it('RANK 派生、FUND 无严格上下限', () => {
    expect(STATS.get(StatCode.RANK).initialValue).toBeNull();
    expect(STATS.get(StatCode.FUND).initialValue?.toNumber()).toBe(40);
    expect(STATS.get(StatCode.FUND).min).toBeNull();
    expect(STATS.get(StatCode.FUND).max).toBeNull();
    expect(STATS.ofDomain(StatDomain.Common)[0]).toBe(StatCode.ACA);
    expect(STATS.clamp(StatCode.ACA, 999).toNumber()).toBe(750);
    expect(STATS.clamp(StatCode.MOD, 45).toNumber()).toBe(30);
  });

  it('分数线 560 / 635 / 685', () => {
    expect(RULES.scoreLines.firstTier).toBe(560);
    expect(RULES.scoreLines.c985).toBe(635);
    expect(RULES.scoreLines.top2).toBe(685);
  });

  it('12 结局覆盖 8 种阵营胜负归属', () => {
    expect(ENDING_CATALOG.endingCount).toBe(12);
    expect(ENDING_CATALOG.all.length).toBe(12);
    expect(new Set(ENDING_CATALOG.all.map((ending) => ending.winCombination)).size).toBe(8);
    expect(ENDING_CATALOG.get(EndingId.END_1).winCombination).toBe(WinCombination.Comb1_AllWin);
    expect(ENDING_CATALOG.get(EndingId.END_2C).winCombination).toBe(WinCombination.Comb2_AllLose);
    expect(ENDING_CATALOG.get(EndingId.END_5B).winCombination).toBe(WinCombination.Comb5_TeacherOnly);
    expect(ENDING_CATALOG.get(EndingId.END_6B).winCombination).toBe(WinCombination.Comb6_ParentTeacher);
    expect(ENDING_CATALOG.get(EndingId.END_8).spectrum).toBe(EndingSpectrum.S);
    expect(ENDING_CATALOG.get(EndingId.END_6A).spectrum).toBe(EndingSpectrum.A);
    expect(ENDING_CATALOG.get(EndingId.END_2B).spectrum).toBe(EndingSpectrum.C);
    expect(ENDING_CATALOG.get(EndingId.END_1).title).toBe('不完美的和解');
    expect(ENDING_CATALOG.get(EndingId.END_8).title).toBe('破窗');
  });

  it('三方独立胜负 → 1–8 组合', () => {
    const rows: Array<[boolean, boolean, boolean, WinCombination]> = [
      [true, true, true, WinCombination.Comb1_AllWin],
      [false, false, false, WinCombination.Comb2_AllLose],
      [true, false, false, WinCombination.Comb3_ChildOnly],
      [false, true, false, WinCombination.Comb4_ParentOnly],
      [false, false, true, WinCombination.Comb5_TeacherOnly],
      [false, true, true, WinCombination.Comb6_ParentTeacher],
      [true, true, false, WinCombination.Comb7_ChildParent],
      [true, false, true, WinCombination.Comb8_ChildTeacher],
    ];
    for (const [child, parent, teacher, expected] of rows) {
      expect(ENDING_CATALOG.toWinCombination(child, parent, teacher)).toBe(expected);
    }
  });

  it('轨道标准 3 条 / 扩展 4 条', () => {
    expect(CHANNELS.standard.length).toBe(3);
    expect(CHANNELS.extended.length).toBe(4);
    expect(CHANNELS.extended).toContain(Channel.TrackAHome);
    expect(CHANNELS.chineseName(Channel.TrackB)).toBe('家校微信私聊');
    expect(CHANNELS.chineseName(Channel.TrackAHome)).toBe('独立家庭客厅公屏');
  });

  it('视野矩阵：各阵营自身指标透明', () => {
    for (const stat of STATS.ofDomain(StatDomain.Parent)) {
      expect(VISION_MATRIX.get(stat, Role.Parent)).toBe(Visibility.Transparent);
    }
    for (const stat of STATS.ofDomain(StatDomain.Teacher)) {
      expect(VISION_MATRIX.get(stat, Role.Teacher)).toBe(Visibility.Transparent);
    }
    for (const stat of STATS.ofDomain(StatDomain.Child)) {
      expect(VISION_MATRIX.get(stat, Role.Child)).toBe(Visibility.Transparent);
    }
    expect(VISION_MATRIX.get(StatCode.FUND, Role.Child)).toBe(Visibility.Blackbox);
    expect(VISION_MATRIX.get(StatCode.SELF, Role.Parent)).toBe(Visibility.Blackbox);
    expect(VISION_MATRIX.get(StatCode.TRAUMA, Role.Teacher)).toBe(Visibility.Blackbox);
    expect(VISION_MATRIX.get(StatCode.SAN, Role.Parent)).toBe(Visibility.BlurredTagged);
    expect(VISION_MATRIX.get(StatCode.RANK, Role.Parent)).toBe(Visibility.Delayed);
    expect(VISION_MATRIX.get(StatCode.MOD, Role.Parent)).toBe(Visibility.Blackbox);
  });
});
