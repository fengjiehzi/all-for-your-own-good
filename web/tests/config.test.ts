import { describe, expect, it } from 'vitest';
import { GameConfig } from '../src/core/config/gameConfig';
import { FAMILY_A, FAMILY_B, NodeId, Role, StatCode } from '../src/core/contracts';
import { AuthoritativeGameState } from '../src/core/state/authoritativeGameState';
import { createExtended5, createStandard3 } from '../src/core/state/matchSetup';

const EXPECTED_ARCHETYPE_IDS = ['P-01', 'P-02', 'P-03', 'C-01', 'C-02', 'C-03', 'T-01', 'T-02', 'T-03'];

describe('Config 配置表', () => {
  it('编入的 data/ 满足契约数量', () => {
    const config = GameConfig.loadDefault();
    expect(config.archetypes.length).toBe(GameConfig.archetypeCount);
    expect(config.classDistribution.length).toBe(GameConfig.classDistributionRowCount);
    expect(config.archetypes.map((archetype) => archetype.id)).toEqual(EXPECTED_ARCHETYPE_IDS);
    expect(config.archetypesFor(Role.Parent).length).toBe(3);
    expect(config.archetypesFor(Role.Child).length).toBe(3);
    expect(config.archetypesFor(Role.Teacher).length).toBe(3);
  });

  it('班级分布符合 docs/03', () => {
    const config = GameConfig.loadDefault();
    expect(config.classDistribution[0]!.node).toBe(NodeId.R0);
    expect(config.classDistribution[config.classDistribution.length - 1]!.node).toBe(NodeId.R12);
    expect(config.getDistribution(NodeId.R0).linSiyuanAca).toBe(535);
    expect(config.getDistribution(NodeId.R12).linSiyuanAca).toBe(686);
    expect(config.getDistribution(NodeId.R4).kpiRedline).toBe(45);
    expect(config.getDistribution(NodeId.R8).kpiRedline).toBe(55);
    expect(config.getDistribution(NodeId.R12).kpiRedline).toBe(65);
    expect(config.getDistribution(NodeId.R0).kpiRedline).toBeNull();
    expect(config.getDistribution(NodeId.R13).mean).toBe(600);
  });

  it('初始状态遵循原型与契约基准', () => {
    const config = GameConfig.loadDefault();
    const state = AuthoritativeGameState.createNew(createStandard3(7), config);

    const parent = state.getPlayer(0).parent!;
    const child = state.getChild(FAMILY_A).child!;
    const teacher = state.getPlayer(2).teacher!;

    expect(config.getArchetype('C-01').stats.get(StatCode.ACA)?.toNumber()).toBe(490);
    expect(parent.fundK.toNumber()).toBe(30);
    expect(parent.salaryPerRoundK.toNumber()).toBe(8);
    expect(child.academic.aca).toBe(490);
    expect(child.san).toBe(75);
    expect(child.self).toBe(45);
    expect(child.academic.rank).toBeNull();
    expect(teacher.kpiT).toBe(65);
    expect(teacher.attnT).toBe(3);
    expect(state.players.size).toBe(3);
  });

  it('5 人局建出双家庭 + 一名老师', () => {
    const state = AuthoritativeGameState.createNew(createExtended5(1), GameConfig.loadDefault());
    expect(state.players.size).toBe(5);
    expect(state.getFamily(FAMILY_A).length).toBe(2);
    expect(state.getFamily(FAMILY_B).length).toBe(2);
    expect([...state.players.values()].filter((player) => player.role === Role.Teacher).length).toBe(1);
  });

  it('阵营不匹配的原型被拒绝', () => {
    const setup = createStandard3(1, 'P-01', 'P-02');
    expect(() => AuthoritativeGameState.createNew(setup, GameConfig.loadDefault())).toThrow();
  });
});
