import { NodeId, PHASE_RULES } from '../core/contracts';
import type { ProjectedView } from '../core/projection/projectedViews';

/** R13 志愿填报锁死博弈时长（docs/06 §1、docs/08 §2.1）。 */
const VOLUNTEER_LOCK_IN_SECONDS = 60;

/**
 * 场景化倒计时策略（1:1 迁移 CountdownPolicy.cs）：
 * 只列出「必须限时做出选择」的关键剧情场景，其余普通场景一律不启用倒计时。
 */
export function tryGetCountdownDuration(view: ProjectedView): number | null {
  if (view.round === NodeId.R4 && view.phase === 'Communication') {
    return PHASE_RULES.r4CommunicationSeconds;
  }
  if (PHASE_RULES.isSystemBranchNode(view.round) && view.phase === 'System') {
    return PHASE_RULES.systemBranchNodeSeconds;
  }
  if (view.round === NodeId.R13 && view.phase === 'VolunteerLockIn') {
    return VOLUNTEER_LOCK_IN_SECONDS;
  }
  return null;
}
