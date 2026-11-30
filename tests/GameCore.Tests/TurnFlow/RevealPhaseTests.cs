using AFYG.GameCore.Actions;
using AFYG.GameCore.Authority;
using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.State;
using Xunit;

namespace AFYG.GameCore.Tests.TurnFlow;

/// <summary>阶段 4：翻牌汇总、公式叠加与 C-01–C-08 冲突（docs/01 §4、docs/03 §3.3）。</summary>
public sealed class RevealPhaseTests
{
    private static readonly PlayerId Parent = new(0);

    private static readonly PlayerId Child = new(1);

    private static readonly PlayerId Teacher = new(2);

    [Fact]
    public void Plans_are_aggregated_into_the_turn_academic_input()
    {
        var authority = CreateRevealPhase(
            [new ActionSlotEntry("ACT-P11", CardPlacement.Open, ApCost: 1)],
            [new ActionSlotEntry("ACT-C01", CardPlacement.Open, ApCost: 2)],
            [new ActionSlotEntry("ACT-T01", CardPlacement.Open, ApCost: 1), new ActionSlotEntry("ACT-T12", CardPlacement.Open, ApCost: 1)]);

        var input = authority.State.CurrentTurn!.Academics[FamilyId.A];
        Assert.Equal(2, input.StudyAp);
        Assert.Equal(0, input.RestAp);
        Assert.Equal(0m, input.TutorK);
        Assert.Equal(1, input.ClassAp);
        Assert.Equal(1, input.LifeAp);
        Assert.False(input.TutorFrustrated);
    }

    [Fact]
    public void A_probe_and_a_feigned_study_session_resolve_as_C01()
    {
        var authority = CreateRevealPhase(
            [new ActionSlotEntry("ACT-P01", CardPlacement.Hidden, ApCost: 1)],
            [new ActionSlotEntry("ACT-C02", CardPlacement.Hidden, ApCost: 1)],
            [new ActionSlotEntry("ACT-T01", CardPlacement.Open, ApCost: 1)]);

        var conflict = Assert.Single(authority.State.CurrentTurn!.Conflicts);
        Assert.Equal(ConflictId.C_01, conflict.Conflict);
        Assert.Equal("伪装成功", conflict.Outcome);
    }

    [Fact]
    public void A_probe_onto_real_studying_costs_extra_stamina()
    {
        var probed = CreateRevealPhase(
            [new ActionSlotEntry("ACT-P01", CardPlacement.Hidden, ApCost: 1)],
            [new ActionSlotEntry("ACT-C01", CardPlacement.Open, ApCost: 2)],
            [new ActionSlotEntry("ACT-T01", CardPlacement.Open, ApCost: 1)]);
        var peaceful = CreateRevealPhase(
            [new ActionSlotEntry("ACT-P11", CardPlacement.Open, ApCost: 1)],
            [new ActionSlotEntry("ACT-C01", CardPlacement.Open, ApCost: 2)],
            [new ActionSlotEntry("ACT-T01", CardPlacement.Open, ApCost: 1)]);

        Assert.Contains(probed.State.CurrentTurn!.Conflicts, static record => record.Conflict == ConflictId.C_02);
        Assert.Empty(peaceful.State.CurrentTurn!.Conflicts);
        Assert.Equal(-5, Stamina(probed) - Stamina(peaceful));
        Assert.Equal(-3, probed.State.CurrentTurn.Academics[FamilyId.A].ExtraMod - peaceful.State.CurrentTurn.Academics[FamilyId.A].ExtraMod);
    }

    [Fact]
    public void Confiscation_against_a_first_backup_phone_passes_through()
    {
        var authority = CreateRevealPhase(
            [new ActionSlotEntry("ACT-P02", CardPlacement.Hidden, ApCost: 1)],
            [new ActionSlotEntry("ACT-C03", CardPlacement.Hidden, ApCost: 1)],
            [new ActionSlotEntry("ACT-T01", CardPlacement.Open, ApCost: 1)]);

        var conflict = Assert.Single(authority.State.CurrentTurn!.Conflicts);
        Assert.Equal(ConflictId.C_05, conflict.Conflict);
        Assert.Equal("瞒天过海", conflict.Outcome);
        Assert.Equal(1, authority.State.BackupPhoneUses(FamilyId.A));
    }

    [Fact]
    public void An_empathetic_parent_halves_the_seizure_damage()
    {
        var authority = CreateRevealPhase(
            [new ActionSlotEntry("ACT-P05", CardPlacement.Hidden, ApCost: 1)],
            [new ActionSlotEntry("ACT-C11", CardPlacement.Hidden, ApCost: 2)],
            [new ActionSlotEntry("ACT-T01", CardPlacement.Open, ApCost: 1)],
            prepare: static state => state.GetPlayer(Parent).Parent!.EmpP = 60);

        var conflict = Assert.Single(authority.State.CurrentTurn!.Conflicts);
        Assert.Equal(ConflictId.C_03, conflict.Conflict);
        Assert.Equal("手停在半空（伤害减半）", conflict.Outcome);
    }

    private static int Stamina(GameAuthority authority) => authority.State.GetChild(FamilyId.A).Child!.Sta;

    private static GameAuthority CreateRevealPhase(
        IReadOnlyList<ActionSlotEntry> parentSlots,
        IReadOnlyList<ActionSlotEntry> childSlots,
        IReadOnlyList<ActionSlotEntry> teacherSlots,
        Action<AuthoritativeGameState>? prepare = null)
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

        prepare?.Invoke(authority.State);

        Assert.True(authority.Submit(Parent, new LockActions(parentSlots)).IsAccepted);
        Assert.True(authority.Submit(Child, new LockActions(childSlots)).IsAccepted);
        Assert.True(authority.Submit(Teacher, new LockActions(teacherSlots)).IsAccepted);

        Assert.Equal(TurnPhase.RevealAndResolution, authority.State.Phase);
        return authority;
    }
}
