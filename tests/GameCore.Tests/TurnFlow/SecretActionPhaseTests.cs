using AFYG.GameCore.Actions;
using AFYG.GameCore.Authority;
using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.State;
using Xunit;

namespace AFYG.GameCore.Tests.TurnFlow;

/// <summary>阶段 3：AP 预算、补习档位、债务封锁、出牌前置与超时保守兜底（docs/01 §3.2、docs/05 §3、D-03）。</summary>
public sealed class SecretActionPhaseTests
{
    private static readonly PlayerId Parent = new(0);

    private static readonly PlayerId Child = new(1);

    private static readonly PlayerId Teacher = new(2);

    [Fact]
    public void A_plan_exceeding_the_action_points_is_rejected()
    {
        var authority = CreateSecretPhase();
        var nurture = new ActionSlotEntry("ACT-P04", CardPlacement.Open, ApCost: 1);

        Assert.False(authority.Submit(Parent, new LockActions([nurture, nurture, nurture, nurture])).IsAccepted);
        Assert.True(authority.Submit(Parent, new LockActions([nurture, nurture, nurture])).IsAccepted);
    }

    [Fact]
    public void An_exhausted_child_only_has_two_action_points()
    {
        var authority = CreateSecretPhase();
        authority.State.GetChild(FamilyId.A).Child!.Sta = 25;
        var study = new ActionSlotEntry("ACT-C01", CardPlacement.Open, ApCost: 2);
        var rest = new ActionSlotEntry("ACT-C10", CardPlacement.Open, ApCost: 1);

        Assert.False(authority.Submit(Child, new LockActions([study, rest])).IsAccepted);
        Assert.True(authority.Submit(Child, new LockActions([study])).IsAccepted);
    }

    [Fact]
    public void A_card_outside_the_role_or_with_the_wrong_placement_is_rejected()
    {
        var authority = CreateSecretPhase();

        Assert.False(authority.Submit(Parent, new LockActions([new ActionSlotEntry("ACT-C01", CardPlacement.Open, ApCost: 2)])).IsAccepted);
        Assert.False(authority.Submit(Parent, new LockActions([new ActionSlotEntry("ACT-P01", CardPlacement.Open, ApCost: 1)])).IsAccepted);
        Assert.False(authority.Submit(Parent, new LockActions([new ActionSlotEntry("ACT-P99", CardPlacement.Open, ApCost: 1)])).IsAccepted);
    }

    [Fact]
    public void The_tutor_tier_sets_its_own_action_point_cost()
    {
        Assert.True(CreateSecretPhase().Submit(Parent, new LockActions([new ActionSlotEntry("ACT-P03", CardPlacement.Open, ApCost: 1, TutorTierK: 3)])).IsAccepted);
        Assert.False(CreateSecretPhase().Submit(Parent, new LockActions([new ActionSlotEntry("ACT-P03", CardPlacement.Open, ApCost: 1, TutorTierK: 6)])).IsAccepted);
        Assert.True(CreateSecretPhase().Submit(Parent, new LockActions([new ActionSlotEntry("ACT-P03", CardPlacement.Open, ApCost: 2, TutorTierK: 6)])).IsAccepted);
        Assert.False(CreateSecretPhase().Submit(Parent, new LockActions([new ActionSlotEntry("ACT-P03", CardPlacement.Open, ApCost: 1, TutorTierK: 5)])).IsAccepted);
    }

    [Fact]
    public void A_debt_crisis_locks_money_spending_cards()
    {
        var authority = CreateSecretPhase();
        authority.State.GetPlayer(Parent).Parent!.FundK = -1m;

        Assert.False(authority.Submit(Parent, new LockActions([new ActionSlotEntry("ACT-P07", CardPlacement.Open, ApCost: 2)])).IsAccepted);
        Assert.True(authority.Submit(Parent, new LockActions([new ActionSlotEntry("ACT-P01", CardPlacement.Hidden, ApCost: 1)])).IsAccepted);
    }

    [Fact]
    public void Numb_obedience_requires_a_broken_san()
    {
        var authority = CreateSecretPhase();
        var numbObey = new ActionSlotEntry("ACT-C08", CardPlacement.Open, ApCost: 1);

        Assert.False(authority.Submit(Child, new LockActions([numbObey])).IsAccepted);

        authority.State.GetChild(FamilyId.A).Child!.San = 40;

        Assert.True(authority.Submit(Child, new LockActions([numbObey])).IsAccepted);
    }

    [Fact]
    public void Timeout_fills_conservative_defaults_for_unlocked_players()
    {
        var authority = CreateSecretPhase();

        authority.Advance(TimeSpan.FromSeconds(60));

        Assert.Equal(TurnPhase.RevealAndResolution, authority.State.Phase);
        Assert.Equal(["ACT-P04", "ACT-P04", "ACT-P04"], Plan(authority, Parent));
        Assert.Equal(["ACT-C01"], Plan(authority, Child));
        Assert.Equal(["ACT-T01", "ACT-T01", "ACT-T01"], Plan(authority, Teacher));
        Assert.All(authority.State.SecretPlans.Values, static plan => Assert.True(plan.IsLocked));
    }

    [Fact]
    public void Timeout_keeps_an_already_locked_plan()
    {
        var authority = CreateSecretPhase();

        Assert.True(authority.Submit(Teacher, new LockActions([new ActionSlotEntry("ACT-T12", CardPlacement.Open, ApCost: 1)])).IsAccepted);

        authority.Advance(TimeSpan.FromSeconds(60));

        Assert.Equal(["ACT-T12"], Plan(authority, Teacher));
    }

    private static IReadOnlyList<string> Plan(GameAuthority authority, PlayerId player) =>
        [.. authority.State.SecretPlans[player].Entries.Select(static entry => entry.CardId)];

    private static GameAuthority CreateSecretPhase()
    {
        var authority = new GameAuthority(MatchSetup.CreateStandard3(seed: 11), GameConfig.LoadDefault());
        authority.Start();

        foreach (var player in authority.Players)
        {
            Assert.True(authority.Submit(player, new Acknowledge()).IsAccepted);
        }

        foreach (var player in authority.Players)
        {
            Assert.True(authority.Submit(player, new Acknowledge()).IsAccepted);
        }

        foreach (var player in authority.Players)
        {
            Assert.True(authority.Submit(player, new EndCommunication()).IsAccepted);
        }

        Assert.Equal(TurnPhase.SecretAction, authority.State.Phase);
        return authority;
    }
}
