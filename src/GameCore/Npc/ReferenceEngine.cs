using AFYG.GameCore.Actions;
using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.State;

namespace AFYG.GameCore.Npc;

/// <summary>
/// NPC 参照系焦虑引擎（docs/02 §4）。系统在 R0 自动构建 3 个互锁的压力参照系：
/// 同桌学霸「林思远」、亲戚标杆「表哥陈子轩」、班级红黑榜与微信家长群。
/// 骨架：尚未实现。
/// </summary>
public static class ReferenceEngine
{
    /// <summary>亲戚标杆「表哥陈子轩」的保送/985 基准分。</summary>
    public const int ChenZixuanBaselineAca = 655;

    /// <summary>亲戚标杆「表哥陈子轩」的清北冲刺线。</summary>
    public const int ChenZixuanTop2Aca = 690;

    /// <summary>同桌学霸「林思远」的逐回合基准见 <see cref="GameConfig.ClassDistribution"/>；其 MOD 恒为 +4。</summary>
    public const int LinSiyuanMod = 4;

    /// <summary>「表哥陈子轩」事件固定触发节点。</summary>
    public static readonly IReadOnlyList<NodeId> ChenZixuanNodes = [NodeId.R2, NodeId.R4, NodeId.R6, NodeId.R10, NodeId.R13];

    /// <summary>计算本回合参照系对指标的自动化施压（如 RANK &gt; 15 时家长 ANX_P +8~+12），返回逐项增量。</summary>
    public static IReadOnlyList<StatDelta> ApplyPressure(AuthoritativeGameState state, GameConfig config) => throw new NotImplementedException();
}
