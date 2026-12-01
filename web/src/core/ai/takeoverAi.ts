import type { ActionSlotEntry } from '../actions/types';
import type { AuthoritativeGameState } from '../state/authoritativeGameState';

/**
 * 断线 AI 托管（docs/08 §3.3）。
 *
 * 与 src/GameCore/Ai/TakeoverAi.cs 保持一致：C# 侧目前是骨架实现（throw new NotImplementedException），
 * 本方法 1:1 迁移同样的占位行为，避免在 M1 阶段凭空发明一套与权威真源不一致的 AI 决策。
 * M2 实现 LocalMatchController 的 AI 补位时，再与策划案和 C# 骨架一起补齐真实 Utility AI。
 */
export class TakeoverAi {
  static chooseActions(_player: number, _state: AuthoritativeGameState): ActionSlotEntry[] {
    throw new Error('TakeoverAi.ChooseActions 尚未实现（对齐 src/GameCore/Ai/TakeoverAi.cs 骨架）。');
  }
}
