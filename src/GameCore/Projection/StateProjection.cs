using AFYG.GameCore.Authority;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.State;

namespace AFYG.GameCore.Projection;

/// <summary>
/// 状态裁剪器（docs/08 §2.1 的 FilterEngine &amp; StateProjection）。
/// <c>ProjectFor</c> 是真值离开权威端的唯一出口：每个玩家只能拿到自己阵营的 <see cref="ProjectedView"/>。
/// 骨架阶段已实现「自身精确数值 + 滤镜等级 + 锁定信号」；
/// 各观察区（区间条、失真标签、花名册）在滤镜转译完成前保持为 null，宁可少给，也不给未裁剪的真值。
/// </summary>
public sealed class StateProjection(AuthoritativeGameState state, FilterEngine filter)
{
    /// <summary>为某个玩家生成裁剪视图。方法名对应 docs/08 的 ProjectForRole；5 人局下同一 Role 有两名玩家，所以按玩家裁剪。</summary>
    public ProjectedView ProjectFor(PlayerId player)
    {
        var truth = state.GetPlayer(player);
        var biasLevel = filter.Evaluate(truth);
        var visualStage = filter.EvaluateVisualStage(truth);
        var distortionWeight = filter.EvaluateDistortionWeight(truth);

        ProjectedView view = truth.Role switch {
            Role.Parent => new ParentView {
                SelfState = new ParentSelfState {
                    FundK = truth.Parent!.FundK,
                    AnxP = truth.Parent.AnxP,
                    EmpP = truth.Parent.EmpP,
                    ExtP = truth.Parent.ExtP,
                    VisualStage = visualStage,
                    DistortionWeight = distortionWeight,
                },
            },
            Role.Child => new ChildView {
                SelfState = new ChildSelfState {
                    San = truth.Child!.San,
                    Self = truth.Child.Self,
                    Sta = truth.Child.Sta,
                    MaxAp = AvailableActionPoints(truth.Child),
                    TrustP = truth.Child.TrustP,
                    TrustT = truth.Child.TrustT,
                    Trauma = truth.Child.Trauma,
                    VisualStage = visualStage,
                    DistortionWeight = distortionWeight,
                },
            },
            _ => new TeacherView {
                SelfState = new TeacherSelfState {
                    KpiT = truth.Teacher!.KpiT,
                    BurnoutT = truth.Teacher.BurnoutT,
                    IdealT = truth.Teacher.IdealT,
                    AttnT = truth.Teacher.AttnT,
                    VisualStage = visualStage,
                    DistortionWeight = distortionWeight,
                },
            },
        };

        return view with {
            Round = state.Node,
            Phase = DescribePhase(state),
            PlayerId = player.Value,
            Revision = state.Revision,
            PhaseEndsInSeconds = RemainingSeconds(state),
            BiasLevel = biasLevel,
            IsReady = state.ReadyPlayers.Contains(player),
            LockSignals = BuildLockSignals(state, player),
            EpilogueSettlement = state.Verdict,
        };
    }

    /// <summary>孩子本回合可用行动点：STA &lt; 30 时由 3 AP 降为 2 AP。</summary>
    public static int AvailableActionPoints(ChildTruth child) =>
        child.Sta < Rules.ActionPoints.ChildExhaustedBelow ? Rules.ActionPoints.ChildExhausted : Rules.ActionPoints.Base;

    private static string DescribePhase(AuthoritativeGameState state) => state switch {
        { Phase: { } phase } => phase.ToString(),
        { EpilogueStage: { } stage } => stage.ToWireString(),
        { Node: NodeId.R0 } => "Prologue_CardBuild",
        _ => "Idle",
    };

    private static double? RemainingSeconds(AuthoritativeGameState state) =>
        state.PhaseDeadline is { } deadline ? Math.Round((deadline - state.GameTime).TotalSeconds, 1) : null;

    private static IReadOnlyList<SecretLockSignal>? BuildLockSignals(AuthoritativeGameState state, PlayerId viewer) =>
        state.Phase == TurnPhase.SecretAction
            ? [.. state.Players.Values
                .Where(other => other.Id != viewer)
                .Select(other => new SecretLockSignal(
                    other.Role,
                    state.ReadyPlayers.Contains(other.Id),
                    PlayerId: other.Id.Value,
                    Family: state.Mode == MatchMode.Extended5 && other.Family != FamilyId.None ? other.Family.ToString() : null))]
            : null;
}

/// <summary>终章阶段的协议字符串。</summary>
public static class EpilogueStageExtensions
{
    /// <summary>
    /// 协议中只有两个状态名是策划案给定的：<c>Epilogue_Settlement</c> 与 <c>R13_Epilogue_Review</c>（docs/08 §2.1、§2.3）；
    /// 其余沿用枚举成员名。
    /// </summary>
    public static string ToWireString(this EpilogueStage stage) => stage switch {
        EpilogueStage.Settlement => "Epilogue_Settlement",
        EpilogueStage.TruthReview => "R13_Epilogue_Review",
        _ => stage.ToString(),
    };
}
