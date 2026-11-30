using AFYG.GameCore.Actions;
using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.State;

namespace AFYG.GameCore.Npc;

/// <summary>
/// NPC 参照系焦虑引擎（docs/02 §4）：同桌学霸「林思远」、亲戚标杆「表哥陈子轩」、班级红黑榜与家长群。
/// 基础排名焦虑由 <see cref="Numerics.StatFormulas.AnxietyAfterRound"/> 结算，这里只补节点性对照刺激与分差刺痛。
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

    /// <summary>分差超过该值时，孩子额外承受自我怀疑。</summary>
    public const int GapSanThreshold = 80;

    /// <summary>计算本回合参照系对指标的自动化施压，返回逐项增量。</summary>
    /// <param name="state">权威状态。</param>
    /// <param name="config">配置表。</param>
    /// <param name="family">目标家庭；为空时取第一个家庭。</param>
    public static IReadOnlyList<StatDelta> ApplyPressure(AuthoritativeGameState state, GameConfig config, FamilyId? family = null)
    {
        ArgumentNullException.ThrowIfNull(state);
        ArgumentNullException.ThrowIfNull(config);

        var target = family ?? TurnFlow.StatRouting.Families(state).FirstOrDefault();
        var child = state.FindFamilyMember(target, Role.Child);
        if (child?.Child is not { } truth)
        {
            return [];
        }

        var deltas = new List<StatDelta>();
        var rank = truth.Academic.Rank ?? 0;

        if (ChenZixuanNodes.Contains(state.Node) && rank > Rules.WinConditions.RankAnxTriggerAbove)
        {
            deltas.Add(new StatDelta(StatCode.ANX_P, 8));
        }

        if (config.GetDistribution(state.Node).LinSiyuanAca - truth.Academic.Aca > GapSanThreshold)
        {
            deltas.Add(new StatDelta(StatCode.SAN, -3));
        }

        return deltas;
    }
}
