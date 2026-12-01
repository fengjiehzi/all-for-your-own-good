import { NodeId, Role } from '../core/contracts';
import type { ProjectedView } from '../core/projection/projectedViews';

/** 阵营中文名。 */
export function roleLabel(role: Role): string {
  switch (role) {
    case Role.Parent:
      return '家长';
    case Role.Child:
      return '孩子';
    default:
      return '班主任';
  }
}

/** 从视角还原阵营。 */
export function roleFromView(view: ProjectedView): Role {
  if (view.role === 'Parent') {
    return Role.Parent;
  }
  if (view.role === 'Child') {
    return Role.Child;
  }
  return Role.Teacher;
}

/** 阶段英文名 → 中文阶段名。 */
export function phaseLabel(phase: string): string {
  switch (phase) {
    case 'Prologue_CardBuild':
      return '建卡';
    case 'System':
      return '通报与外部压迫';
    case 'Communication':
      return '双轨沟通与试探';
    case 'SecretAction':
      return '暗置规划';
    case 'RevealAndResolution':
      return '明置翻牌与结算';
    case 'ExamAndRanking':
      return '学业与大考结算';
    case 'Aftermath':
      return '余韵与认知滤镜';
    case 'ScoreReveal':
      return '放榜';
    case 'VolunteerLockIn':
      return '志愿锁死博弈';
    case 'Epilogue_Settlement':
      return '终局结算';
    case 'R13_Epilogue_Review':
      return '真相复盘';
    case 'Echo':
      return '十年后回响';
    default:
      return phase;
  }
}

/** 阶段序号（1–6）；终章阶段返回 0。 */
export function phaseOrdinal(phase: string): number {
  switch (phase) {
    case 'System':
      return 1;
    case 'Communication':
      return 2;
    case 'SecretAction':
      return 3;
    case 'RevealAndResolution':
      return 4;
    case 'ExamAndRanking':
      return 5;
    case 'Aftermath':
      return 6;
    default:
      return 0;
  }
}

export function nodeLabel(node: NodeId): string {
  return NodeId[node];
}

/** 数值展示：整数直接显示，小数保留 1 位。 */
export function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}
