using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Rng;
using AFYG.GameCore.State;
using AFYG.GameCore.TurnFlow;

namespace AFYG.GameCore.Events;

/// <summary>
/// 事件牌堆（docs/05 §0）。
/// 固定节点事件（R1–R12）在第 1 阶段强制播报、第 4 阶段完成抉择结算；
/// 随机事件（EVT-01–EVT-24）由权威端按回合窗口与数值前提抽取 1 张注入第 1 阶段。
/// </summary>
public static class EventDeck
{
    /// <summary>为本回合抽 1 张满足窗口与前提的随机事件，返回事件编号；无可用事件时为 null。</summary>
    public static string? DrawRandomEvent(AuthoritativeGameState state, GameConfig config, IGameRng rng)
    {
        ArgumentNullException.ThrowIfNull(state);
        ArgumentNullException.ThrowIfNull(config);
        ArgumentNullException.ThrowIfNull(rng);

        var nodeEventId = GetNodeEvent(state.Node, config);
        var candidates = config.RandomEvents
            .Where(randomEvent => IsEligible(randomEvent, state, nodeEventId))
            .ToList();

        if (candidates.Count == 0)
        {
            return null;
        }

        var picked = candidates[rng.Next(0, candidates.Count)];
        state.RecordEventTrigger(picked.Id);
        return picked.Id;
    }

    /// <summary>取某节点的固定节点事件编号。</summary>
    public static string GetNodeEvent(NodeId node, GameConfig config)
    {
        ArgumentNullException.ThrowIfNull(config);
        return config.GetNodeEvent(node).Id;
    }

    /// <summary>判断某事件在本回合是否可被抽中。</summary>
    public static bool IsEligible(EventDefinition candidate, AuthoritativeGameState state, string? nodeEventId)
    {
        ArgumentNullException.ThrowIfNull(candidate);
        ArgumentNullException.ThrowIfNull(state);

        if (candidate.Node is not null)
        {
            return false;
        }

        if (candidate.OnlyNodes is { Count: > 0 } onlyNodes)
        {
            if (!onlyNodes.Contains(state.Node))
            {
                return false;
            }
        }
        else if (candidate.WindowFrom is { } from && candidate.WindowTo is { } to)
        {
            if (state.Node < from || state.Node > to)
            {
                return false;
            }
        }

        if (candidate.MaxTriggersPerMatch > 0 && state.EventTriggerCount(candidate.Id) >= candidate.MaxTriggersPerMatch)
        {
            return false;
        }

        if (nodeEventId is not null && candidate.MutuallyExclusiveWith.Contains(nodeEventId, StringComparer.Ordinal))
        {
            return false;
        }

        if (candidate.Requirements.Count == 0)
        {
            return true;
        }

        return StatRouting.Families(state)
            .Any(family => candidate.Requirements.All(group => group.AnyMatches(code => ReadForFamily(state, family, code))));
    }

    private static int ReadForFamily(AuthoritativeGameState state, FamilyId family, StatCode code) =>
        Stats.Get(code).Domain switch {
            // Common 域（ACA / RANK / MOD）挂在孩子身上，跟随家庭孩子读取。
            StatDomain.Child or StatDomain.Common => state.FindFamilyMember(family, Role.Child) is { } child ? StatAccess.Read(child, code) : 0,
            StatDomain.Parent => state.FindFamilyMember(family, Role.Parent) is { } parent ? StatAccess.Read(parent, code) : 0,
            _ => StatAccess.Read(state.GetTeacher(), code),
        };
}
