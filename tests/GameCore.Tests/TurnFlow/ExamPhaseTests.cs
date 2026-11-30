using AFYG.GameCore.Actions;
using AFYG.GameCore.Authority;
using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.State;
using Xunit;

namespace AFYG.GameCore.Tests.TurnFlow;

/// <summary>阶段 5：ACA / MOD / RANK 与成绩单（docs/03 §3.1–§3.2）。</summary>
public sealed class ExamPhaseTests
{
    private static readonly PlayerId Parent = new(0);

    private static readonly PlayerId Child = new(1);

    private static readonly PlayerId Teacher = new(2);

    [Fact]
    public void Exam_phase_settles_academic_strength_modifier_and_rank()
    {
        var authority = CreateExamPhase(
            [new ActionSlotEntry("ACT-P11", CardPlacement.Open, ApCost: 1)],
            [new ActionSlotEntry("ACT-C01", CardPlacement.Open, ApCost: 2)],
            [new ActionSlotEntry("ACT-T01", CardPlacement.Open, ApCost: 1)]);

        var report = authority.State.CurrentTurn!.ExamReports[FamilyId.A];
        var child = authority.State.GetChild(FamilyId.A).Child!;
        var baselineAca = authority.State.CurrentTurn.ChildBaselines[FamilyId.A].Academic.Aca;
        Assert.Equal(baselineAca + report.AcaDelta, report.Aca);
        Assert.InRange(report.Rank, 1, 50);
        Assert.InRange(report.Mod, -50, 30);
        Assert.Equal(child.Academic.Aca, report.Aca);
        Assert.Equal(child.Academic.Rank, report.Rank);
    }

    [Fact]
    public void A_collapsed_family_is_ranked_last_while_the_other_family_continues()
    {
        var authority = new GameAuthority(MatchSetup.CreateExtended5(seed: 11), GameConfig.LoadDefault());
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

        authority.State.GetChild(FamilyId.A).Child!.San = 0;

        var nurture = new ActionSlotEntry("ACT-P11", CardPlacement.Open, ApCost: 1);
        var study = new ActionSlotEntry("ACT-C01", CardPlacement.Open, ApCost: 2);
        var upkeep = new ActionSlotEntry("ACT-T01", CardPlacement.Open, ApCost: 1);
        Assert.True(authority.Submit(new PlayerId(0), new LockActions([nurture])).IsAccepted);
        Assert.True(authority.Submit(new PlayerId(1), new LockActions([study])).IsAccepted);
        Assert.True(authority.Submit(new PlayerId(2), new LockActions([nurture])).IsAccepted);
        Assert.True(authority.Submit(new PlayerId(3), new LockActions([study])).IsAccepted);
        Assert.True(authority.Submit(new PlayerId(4), new LockActions([upkeep])).IsAccepted);

        authority.Advance(TimeSpan.FromSeconds(15));

        Assert.Equal(TurnPhase.ExamAndRanking, authority.State.Phase);
        var collapsed = authority.State.CurrentTurn!.ExamReports[FamilyId.A];
        Assert.Equal(0, collapsed.AcaDelta);
        Assert.Equal(0, collapsed.Mod);
        Assert.Equal(50, collapsed.Rank);
        Assert.InRange(authority.State.CurrentTurn.ExamReports[FamilyId.B].Rank, 1, 50);
    }

    [Fact]
    public void A_frustrated_tutor_gain_is_capped_at_three()
    {
        var frustrated = CreateExamPhase(
            [new ActionSlotEntry("ACT-P03", CardPlacement.Open, ApCost: 2, TutorTierK: 6)],
            [new ActionSlotEntry("ACT-C09", CardPlacement.Open, ApCost: 1)],
            [new ActionSlotEntry("ACT-T01", CardPlacement.Open, ApCost: 1)]);
        var noTutor = CreateExamPhase(
            [new ActionSlotEntry("ACT-P11", CardPlacement.Open, ApCost: 1)],
            [new ActionSlotEntry("ACT-C09", CardPlacement.Open, ApCost: 1)],
            [new ActionSlotEntry("ACT-T01", CardPlacement.Open, ApCost: 1)]);

        Assert.True(frustrated.State.CurrentTurn!.Academics[FamilyId.A].TutorFrustrated);
        Assert.Equal(
            3,
            frustrated.State.CurrentTurn.ExamReports[FamilyId.A].AcaDelta - noTutor.State.CurrentTurn!.ExamReports[FamilyId.A].AcaDelta);
    }

    private static GameAuthority CreateExamPhase(
        IReadOnlyList<ActionSlotEntry> parentSlots,
        IReadOnlyList<ActionSlotEntry> childSlots,
        IReadOnlyList<ActionSlotEntry> teacherSlots)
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

        Assert.True(authority.Submit(Parent, new LockActions(parentSlots)).IsAccepted);
        Assert.True(authority.Submit(Child, new LockActions(childSlots)).IsAccepted);
        Assert.True(authority.Submit(Teacher, new LockActions(teacherSlots)).IsAccepted);

        authority.Advance(TimeSpan.FromSeconds(15));

        Assert.Equal(TurnPhase.ExamAndRanking, authority.State.Phase);
        return authority;
    }
}
