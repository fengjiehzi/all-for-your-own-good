import { FAMILY_A, FAMILY_NONE, MatchMode, Role } from '../contracts';

/** 一名玩家的建卡信息。 */
export interface PlayerSetup {
  id: number;
  role: Role;
  family: number;
  archetypeId: string;
}

/** 对局建卡参数。 */
export interface MatchSetup {
  mode: MatchMode;
  seed: number;
  players: PlayerSetup[];
}

export function createStandard3(seed: number, parentArchetype = 'P-01', childArchetype = 'C-01', teacherArchetype = 'T-01'): MatchSetup {
  return {
    mode: MatchMode.Standard3,
    seed,
    players: [
      { id: 0, role: Role.Parent, family: FAMILY_A, archetypeId: parentArchetype },
      { id: 1, role: Role.Child, family: FAMILY_A, archetypeId: childArchetype },
      { id: 2, role: Role.Teacher, family: FAMILY_NONE, archetypeId: teacherArchetype },
    ],
  };
}

/** 5 人双家庭扩展局（预留）。 */
export function createExtended5(seed: number): MatchSetup {
  return {
    mode: MatchMode.Extended5,
    seed,
    players: [
      { id: 0, role: Role.Parent, family: FAMILY_A, archetypeId: 'P-01' },
      { id: 1, role: Role.Child, family: FAMILY_A, archetypeId: 'C-01' },
      { id: 2, role: Role.Parent, family: 2, archetypeId: 'P-02' },
      { id: 3, role: Role.Child, family: 2, archetypeId: 'C-02' },
      { id: 4, role: Role.Teacher, family: FAMILY_NONE, archetypeId: 'T-01' },
    ],
  };
}

/** 按契约校验建卡参数。 */
export function validateSetup(setup: MatchSetup): void {
  const expectedPlayers = setup.mode;
  if (setup.players.length !== expectedPlayers) {
    throw new Error(`${MatchMode[setup.mode]} 应有 ${expectedPlayers} 名玩家，实际 ${setup.players.length} 名。`);
  }
  if (new Set(setup.players.map((player) => player.id)).size !== setup.players.length) {
    throw new Error('玩家编号不能重复。');
  }
  const teachers = setup.players.filter((player) => player.role === Role.Teacher);
  if (teachers.length !== 1 || teachers.some((player) => player.family !== FAMILY_NONE)) {
    throw new Error('有且只有 1 名老师，且老师不属于任何家庭。');
  }
  const families = [...new Set(setup.players.filter((player) => player.family !== FAMILY_NONE).map((player) => player.family))];
  const expectedFamilies = (expectedPlayers - 1) / 2;
  if (families.length !== expectedFamilies) {
    throw new Error(`${MatchMode[setup.mode]} 应有 ${expectedFamilies} 组家庭，实际 ${families.length} 组。`);
  }
  for (const family of families) {
    const members = setup.players.filter((player) => player.family === family);
    const parents = members.filter((player) => player.role === Role.Parent).length;
    const children = members.filter((player) => player.role === Role.Child).length;
    if (members.length !== 2 || parents !== 1 || children !== 1) {
      throw new Error(`家庭 ${family} 必须由 1 名家长和 1 名孩子组成。`);
    }
  }
}
