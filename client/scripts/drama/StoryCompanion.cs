using AFYG.GameCore.Actions;
using AFYG.GameCore.Authority;
using AFYG.GameCore.Communication;
using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Projection;

namespace AFYG.Client.Drama;

/// <summary>剧情托管给出的一条演出指令：真实 Intent + 给玩家看的一句台词 / 牌名。</summary>
public sealed record CompanionBeat(PlayerIntent Intent, string? VisibleLine);

/// <summary>
/// 单人剧情模式的「另外两席」：按角色性格权重，从公开配置表里挑事件分支、话术卡与行动牌，
/// 再按阶段提交就绪。它不看任何真值，只读本席位的 <see cref="ProjectedView"/> 与配置表；
/// 所有指令仍由权威端校验，因此它既是演出，也是真实对局。
/// </summary>
public sealed class StoryCompanion
{
    private readonly GameConfig _config;

    /// <summary>创建剧情托管。</summary>
    public StoryCompanion(GameConfig config) => _config = config;

    /// <summary>生成该席位在当前阶段的完整演出计划（动作 + 就绪）。</summary>
    public IReadOnlyList<CompanionBeat> Plan(Role role, ProjectedView view)
    {
        ArgumentNullException.ThrowIfNull(view);

        return view.Phase switch {
            "System" => [EventChoice(role, view.Round), new CompanionBeat(new Acknowledge(), null)],
            "Communication" => [Speech(role), new CompanionBeat(new EndCommunication(), null)],
            "SecretAction" => [Action(role, view), new CompanionBeat(new LockActions([]), null)],
            "RevealAndResolution" => [new CompanionBeat(new SkipPlayback(), null)],
            "ExamAndRanking" => [new CompanionBeat(new DismissReport(), null)],
            "Aftermath" => [new CompanionBeat(new ProceedToNextNode(), null)],
            _ => [],
        };
    }

    private CompanionBeat EventChoice(Role role, NodeId round)
    {
        var nodeEvent = _config.GetNodeEvent(round);
        var option = nodeEvent.Options
            .Where(candidate => candidate.Role == role)
            .OrderByDescending(candidate => Utility(role, candidate.Deltas))
            .First();

        return new CompanionBeat(new ChooseEventOption(nodeEvent.Id, option.Id), option.Label);
    }

    private CompanionBeat Speech(Role role)
    {
        var card = _config.ScriptCards
            .Where(candidate => candidate.ApplicableRoles.Contains(role)
                && candidate.Channels.Contains(Channel.TrackA)
                && candidate.Requirements.Count == 0)
            .OrderByDescending(candidate => Utility(role, candidate.Deltas))
            .First();

        return new CompanionBeat(
            new PlayScriptCard(card.Id, Channel.TrackA, [card.Line]),
            card.Line);
    }

    private CompanionBeat Action(Role role, ProjectedView view)
    {
        var budget = ActionPoints(role, view);
        var card = _config.ActionCards
            .Where(candidate => candidate.Role == role
                && candidate.TutorTierK == 0
                && candidate.ApCost <= budget)
            .OrderByDescending(candidate => Utility(role, candidate.Deltas))
            .First();

        return new CompanionBeat(
            new LockActions([new ActionSlotEntry(card.Id, card.Placement, card.ApCost)]),
            card.Name);
    }

    private static int ActionPoints(Role role, ProjectedView view) => role switch {
        Role.Child => view is ChildView child ? child.SelfState.MaxAp : Rules.ActionPoints.Base,
        Role.Teacher => view is TeacherView teacher ? teacher.SelfState.AttnT : Rules.ActionPoints.Base,
        _ => Rules.ActionPoints.Base,
    };

    private static decimal Utility(Role role, IReadOnlyList<StatDelta> deltas) =>
        deltas.Sum(delta => delta.Delta * Weight(role, delta.Code));

    // 性格权重：孩子保自我与喘息，家长押学业与愧疚，老师权衡绩效与初心。
    private static decimal Weight(Role role, StatCode code) => role switch {
        Role.Child => code switch {
            StatCode.SELF => 1.2m,
            StatCode.SAN => 1.1m,
            StatCode.TRUST_P => 0.8m,
            StatCode.TRUST_T => 0.6m,
            StatCode.STA => 0.5m,
            StatCode.ACA => 0.4m,
            StatCode.MOD => 0.2m,
            StatCode.TRAUMA => -1.5m,
            _ => 0m,
        },
        Role.Parent => code switch {
            StatCode.ACA => 0.8m,
            StatCode.ANX_P => -1.2m,
            StatCode.EMP_P => 1.0m,
            StatCode.EXT_P => -0.5m,
            StatCode.FUND => 0.6m,
            StatCode.TRUST_P => 0.6m,
            StatCode.SAN => 0.3m,
            StatCode.MOD => 0.1m,
            _ => 0m,
        },
        _ => code switch {
            StatCode.KPI_T => 1.1m,
            StatCode.BURNOUT_T => -1.0m,
            StatCode.IDEAL_T => 1.0m,
            StatCode.ACA => 0.6m,
            StatCode.SAN => 0.3m,
            StatCode.TRUST_T => 0.4m,
            StatCode.ANX_P => -0.2m,
            StatCode.MOD => 0.1m,
            _ => 0m,
        },
    };
}
