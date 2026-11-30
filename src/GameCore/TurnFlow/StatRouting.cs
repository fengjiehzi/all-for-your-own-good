using AFYG.GameCore.Actions;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.State;

namespace AFYG.GameCore.TurnFlow;

/// <summary>把一条增减项按指标归属域路由到家庭内的对应角色。</summary>
public static class StatRouting
{
    /// <summary>把增减项应用到指定家庭；老师侧的增减项作用于全局老师。</summary>
    public static void Apply(AuthoritativeGameState state, FamilyId family, StatDelta delta)
    {
        ArgumentNullException.ThrowIfNull(state);

        switch (Stats.Get(delta.Code).Domain)
        {
            // Common 域（ACA / RANK / MOD）挂在孩子身上，随家庭的孩子结算。
            case StatDomain.Child or StatDomain.Common:
                if (state.FindFamilyMember(family, Role.Child) is { } child)
                {
                    StatAccess.Apply(child, delta);
                }

                break;

            case StatDomain.Parent:
                if (state.FindFamilyMember(family, Role.Parent) is { } parent)
                {
                    StatAccess.Apply(parent, delta);
                }

                break;

            default:
                StatAccess.Apply(state.GetTeacher(), delta);
                break;
        }
    }

    /// <summary>把增减项应用到全部家庭（老师对全班的行动）。</summary>
    public static void ApplyToAllFamilies(AuthoritativeGameState state, StatDelta delta)
    {
        ArgumentNullException.ThrowIfNull(state);

        foreach (var family in Families(state))
        {
            Apply(state, family, delta);
        }
    }

    /// <summary>对局中的全部家庭。</summary>
    public static IReadOnlyList<FamilyId> Families(AuthoritativeGameState state)
    {
        ArgumentNullException.ThrowIfNull(state);
        return [.. state.Players.Values
            .Where(static player => player.Family != FamilyId.None)
            .Select(static player => player.Family)
            .Distinct()];
    }
}
