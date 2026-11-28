using AFYG.GameCore.Actions;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.State;

namespace AFYG.GameCore.Ai;

/// <summary>
/// 断线 AI 托管（docs/08 §3.3）。不采用纯随机出牌，而是按当前核心指标的 Goal-Oriented Utility AI：
/// <list type="bullet">
/// <item><description>家长：FUND &lt; 10K 时抑制高消费补习牌；ANX_P ≥ 70 时优先高控制牌，EMP_P ≥ 55 时保留缓和沟通牌。</description></item>
/// <item><description>孩子：STA &lt; 30 或 SAN &lt; 30 时主动休息回血防止 SAN = 0 崩盘；高 TRUST_P 响应家长建议，低 TRUST_P 暗箱自保。</description></item>
/// <item><description>老师：硬性锁定 1 AP 给全班大盘；主角跌出重点线且 IDEAL_T ≥ 50 时倾斜 1 AP 辅导或私聊安抚。</description></item>
/// </list>
/// 骨架：尚未实现。实现时同样只接受裁剪前的权威状态，且随机必须来自权威种子随机源。
/// </summary>
public static class TakeoverAi
{
    /// <summary>为被接管的玩家生成本回合的阶段 3 暗置方案。</summary>
    public static IReadOnlyList<ActionSlotEntry> ChooseActions(PlayerId player, AuthoritativeGameState state) => throw new NotImplementedException();
}
