import { NodeId, Role } from '../core/contracts';
import type { ProjectedView } from '../core/projection/projectedViews';
import type { SceneChallengeId } from './sceneHotspots';

/** 2.5D 小城地图中一座可走入的建筑定义。 */
export interface CityBuildingDef {
  id: string;
  name: string;
  shortName: string;
  subtitle: string;
  sceneKey: string;
  /** 2.5D 地图逻辑坐标（1000 × 560 画布空间） */
  x: number;
  y: number;
  /** 建筑门口落脚点（2D 角色走到此处即触发进入室内） */
  doorX: number;
  doorY: number;
  /** 建筑主体占地尺寸（用于 2.5D 立体渲染与防穿墙避让） */
  width: number;
  depth: number;
  floors: number;
  style: 'school' | 'corridor' | 'exam' | 'home' | 'bedroom' | 'tutoring' | 'hospital';
  /** 与主线剧情 sceneKey 的映射集合 */
  matchesKeys: readonly string[];
  /** 孩子视角下该场所关联的场景挑战 */
  challenges: ReadonlyArray<{ id: SceneChallengeId; label: string }>;
}

/** 单个建筑在当前进度下的解锁状态。 */
export interface BuildingUnlockState {
  unlocked: boolean;
  /** 未解锁时显示的明确条件说明；已解锁时显示解锁原因 */
  reason: string;
}

/** 2.5D 重点高中片区与回家路的 7 座核心建筑。 */
export const CITY_BUILDINGS: readonly CityBuildingDef[] = [
  {
    id: 'classroom',
    name: '重点高中 · 教室',
    shortName: '教学楼',
    subtitle: '早晚自习 / 成绩栏 / 讲台花名册',
    sceneKey: 'classroom_day',
    x: 205,
    y: 165,
    doorX: 225,
    doorY: 235,
    width: 146,
    depth: 74,
    floors: 3,
    style: 'school',
    matchesKeys: ['classroom_day', 'classroom_dusk', 'classroom_night', 'school_gate_day_clear', 'school_gate_day_rain', 'school_gate_day_snow', 'rally_auditorium_day'],
    challenges: [{ id: 'classroom_catch_drift', label: '自习抓走神' }],
  },
  {
    id: 'corridor',
    name: '教学楼走廊 · 光荣榜',
    shortName: '红榜连廊',
    subtitle: '年级前五红榜 / 家长会走廊',
    sceneKey: 'school_corridor_day',
    x: 475,
    y: 150,
    doorX: 475,
    doorY: 225,
    width: 132,
    depth: 64,
    floors: 2,
    style: 'corridor',
    matchesKeys: ['school_corridor_day', 'school_corridor_dusk', 'school_corridor_night', 'teachers_office_day', 'teachers_office_night'],
    challenges: [{ id: 'exam_answer_sheet', label: '错题涂卡热身' }],
  },
  {
    id: 'exam',
    name: '标准化考场楼',
    shortName: '考场楼',
    subtitle: '月考 / 模考 / 机读答题卡',
    sceneKey: 'exam_classroom_day',
    x: 760,
    y: 168,
    doorX: 740,
    doorY: 240,
    width: 138,
    depth: 72,
    floors: 3,
    style: 'exam',
    matchesKeys: ['exam_classroom_day', 'admissions_desk_day'],
    challenges: [{ id: 'exam_answer_sheet', label: '限时填答题卡' }],
  },
  {
    id: 'livingroom',
    name: '家 · 客厅餐桌',
    shortName: '老小区·客厅',
    subtitle: '老电视 / 全家福 / 茶几账本',
    sceneKey: 'livingroom_table_night',
    x: 200,
    y: 418,
    doorX: 230,
    doorY: 365,
    width: 134,
    depth: 70,
    floors: 2,
    style: 'home',
    matchesKeys: ['livingroom_table_night', 'livingroom_table_day', 'livingroom_sofa_night', 'family_banquet_night', 'neighborhood_carlane_night_clear', 'neighborhood_carlane_night_rain'],
    challenges: [],
  },
  {
    id: 'bedroom',
    name: '家 · 孩子卧室',
    shortName: '二楼卧室',
    subtitle: '书桌错题本 / 抽屉速写本 / 房门缝',
    sceneKey: 'child_bedroom_desk_night',
    x: 440,
    y: 422,
    doorX: 440,
    doorY: 365,
    width: 128,
    depth: 68,
    floors: 2,
    style: 'bedroom',
    matchesKeys: ['child_bedroom_desk_night', 'child_bedroom_desk_day', 'child_bedroom_door_night'],
    challenges: [
      { id: 'bedroom_study_focus', label: '熬夜刷题' },
    ],
  },
  {
    id: 'tutoring',
    name: '校外补习机构',
    shortName: '提分补习楼',
    subtitle: '押题冲刺班 / 宣传架价目表',
    sceneKey: 'tutoring_corridor_night',
    x: 695,
    y: 415,
    doorX: 675,
    doorY: 360,
    width: 134,
    depth: 68,
    floors: 2,
    style: 'tutoring',
    matchesKeys: ['tutoring_corridor_night'],
    challenges: [{ id: 'bedroom_study_focus', label: '押题卷加练' }],
  },
  {
    id: 'hospital',
    name: '市医院急诊楼',
    shortName: '医院急诊',
    subtitle: '熬夜体检单 / 过劳警示与喘息',
    sceneKey: 'hospital_corridor_night',
    x: 880,
    y: 355,
    doorX: 830,
    doorY: 325,
    width: 118,
    depth: 66,
    floors: 3,
    style: 'hospital',
    matchesKeys: ['hospital_corridor_night'],
    challenges: [],
  },
];

/**
 * 按当前剧情节点、阶段、角色状态与当前主线现场，计算指定建筑是否已解锁。
 * 保证玩家不能一开局就看到全部场景开放，而是随高中三年剧情和危机状态逐步解锁。
 */
export function evaluateBuildingUnlock(
  building: CityBuildingDef,
  view: ProjectedView,
  storySceneKey: string,
  previouslyUnlocked?: ReadonlySet<string>,
): BuildingUnlockState {
  if (view.role === 'Teacher' && ['bedroom', 'livingroom'].includes(building.id)) {
    return { unlocked: false, reason: '这是学生家里的私人空间' };
  }
  if (view.role === 'Parent' && building.id === 'bedroom') {
    return { unlocked: false, reason: '孩子的私人物品由他自己保管' };
  }
  // 当前主线戏就在这栋楼里，或本局之前已经解锁过（避免状态回暖后刚开的楼又锁回去）
  if (building.matchesKeys.includes(storySceneKey) || previouslyUnlocked?.has(building.id) === true) {
    return { unlocked: true, reason: '当前剧情已开放' };
  }

  const round = view.round;
  const phase = view.phase;

  switch (building.id) {
    case 'classroom':
      return { unlocked: true, reason: '高一入学起开放' };

    case 'livingroom':
      return { unlocked: true, reason: '日常居家场所' };

    case 'bedroom': {
      // R1 进入夜晚暗置规划（阶段 3）或 R2 起，回到深夜书桌后永久解锁卧室
      const reachedNight =
        round >= NodeId.R2 ||
        phase === 'SecretAction' ||
        phase === 'RevealAndResolution' ||
        phase === 'ExamAndRanking' ||
        phase === 'Aftermath';
      return reachedNight
        ? { unlocked: true, reason: '晚自习归家后已开放' }
        : { unlocked: false, reason: '入夜后开放' };
    }

    case 'exam': {
      // 首次进入阶段 5 大考结算，或进入 R2 起开放标准化考场楼
      const unlocked = round >= NodeId.R2 || phase === 'ExamAndRanking' || phase === 'Aftermath';
      return unlocked
        ? { unlocked: true, reason: '首次大考开考后已开放' }
        : { unlocked: false, reason: '迎来第一次期中大考（阶段 5）后解锁' };
    }

    case 'corridor': {
      // 到达 R2 期末或高一下选科（R3）张贴红榜后开放光荣榜走廊
      const unlocked = round >= NodeId.R2;
      return unlocked
        ? { unlocked: true, reason: '首次期中红榜张贴后已开放' }
        : { unlocked: false, reason: '进入 R2（高一上期末）张贴红榜后解锁' };
    }

    case 'tutoring': {
      // R4 第一次家长会风暴（被塞暑期衔接班传单）起开放校外补习楼
      const unlocked = round >= NodeId.R4;
      return unlocked
        ? { unlocked: true, reason: '家长会提出衔接班后已开放' }
        : { unlocked: false, reason: '经历 R4（第一次家长会风暴）后解锁' };
    }

    case 'hospital': {
      // 类似《中国式网游》熬夜生病才去医院：孩子精力 < 45 或防线 < 50，或进入高三高压期 R9 解锁
      const childCrisis =
        view.role === 'Child' && (view.selfState.STA < 45 || view.selfState.SAN < 50);
      const parentCrisis = view.role === 'Parent' && view.selfState.EXT_P >= 75;
      const teacherCrisis = view.role === 'Teacher' && view.selfState.BURNOUT_T >= 75;
      const unlocked = round >= NodeId.R9 || childCrisis || parentCrisis || teacherCrisis;
      return unlocked
        ? { unlocked: true, reason: '身心过载预警或高三期已开放' }
        : { unlocked: false, reason: '精力 < 45 / 防线 < 50 或进入高三（R9）时解锁' };
    }

    default:
      return { unlocked: true, reason: '已开放' };
  }
}

/** 汇总所有 7 座建筑的解锁状态映射。 */
export function evaluateAllBuildings(
  view: ProjectedView,
  storySceneKey: string,
  previouslyUnlocked?: ReadonlySet<string>,
): Map<string, BuildingUnlockState> {
  const result = new Map<string, BuildingUnlockState>();
  for (const building of CITY_BUILDINGS) {
    result.set(building.id, evaluateBuildingUnlock(building, view, storySceneKey, previouslyUnlocked));
  }
  return result;
}

/** 根据任意 sceneKey 反查其归属的建筑（用于确定角色走出房间后站在哪栋楼门口）。 */
export function findBuildingForScene(sceneKey: string): CityBuildingDef {
  return (
    CITY_BUILDINGS.find((b) => b.matchesKeys.includes(sceneKey)) ??
    CITY_BUILDINGS[0]!
  );
}

/** 计算当前已解锁且可进行挑战的建筑数量（供右上地图角标提示）。 */
export function countAvailableChallengeBuildings(
  view: ProjectedView,
  viewRole: Role,
  storySceneKey: string,
  completedChallenges: ReadonlySet<string>,
  previouslyUnlocked?: ReadonlySet<string>,
): number {
  if (viewRole !== Role.Child) {
    return 0;
  }
  const states = evaluateAllBuildings(view, storySceneKey, previouslyUnlocked);
  let count = 0;
  for (const b of CITY_BUILDINGS) {
    if (states.get(b.id)?.unlocked !== true) {
      continue;
    }
    if (b.challenges.some((c) => !completedChallenges.has(c.id))) {
      count += 1;
    }
  }
  return count;
}
