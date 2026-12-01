import type { ProjectedView } from '../../core/projection/projectedViews';
import { buildChildWorkbench } from './childWorkbench';
import { buildParentWorkbench } from './parentWorkbench';
import { buildTeacherWorkbench } from './teacherWorkbench';

/** 按当前视角选择对应的拟物工作台；只消费 ProjectedView 自身字段。 */
export function buildWorkbench(view: ProjectedView): HTMLElement {
  if (view.role === 'Parent') {
    return buildParentWorkbench(view);
  }
  if (view.role === 'Child') {
    return buildChildWorkbench(view);
  }
  return buildTeacherWorkbench(view);
}
