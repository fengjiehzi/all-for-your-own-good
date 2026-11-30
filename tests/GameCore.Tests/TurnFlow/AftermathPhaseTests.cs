using AFYG.GameCore.Actions;
using AFYG.GameCore.Authority;
using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Numerics;
using AFYG.GameCore.State;
using Xunit;

namespace AFYG.GameCore.Tests.TurnFlow;

/// <summary>阶段 6：情绪/绩效结算、KPI 红线与免费加密日记（docs/03 §3.4–§3.5、docs/01 §3.2）。</summary>
public sealed class AftermathPhaseTests
{
    private static readonly PlayerId Parent = new(0);

    private static readonly PlayerId Child = new(1);

    private static readonly PlayerId Teacher = new(2);

    [Fact]
    public void Aftermath_settles_parent_mood_and_teacher_states()
    {
        var authority = CreateExamPhase(
            [new ActionSlotEntry("ACT-P11", CardPlacement.Open, ApCost: 1)],
            [new ActionSlotEntry("ACT-C01", CardPlacement.Open, ApCost: 2)],
            [new ActionSlotEntry("ACT-T01", CardPlacement.Open, ApCost: 1)]);

        var ledger = authority.State.CurrentTurn!;
        var parent = authority.State.Players.Values.Single(static player => player.Role == Role.Parent);
        var parentBaseline = Copy(parent.Parent!);
        var teacherBaseline = ledger.TeacherBaseline!;
        var teacherBefore = Copy(authority.State.GetTeacher().Teacher!);
        var report = ledger.ExamReports[FamilyId.A];
        var input = ledger.Academics[FamilyId.A];

        Step(authority);

        Assert.Equal(TurnPhase.Aftermath, authority.State.Phase);

        var expectedExt = parentBaseline.ExtP + (parentBaseline.FundK < Rules.Parent.FundDebtBelow ? 12 : 0);
        var expectedAnx = StatFormulas.AnxietyAfterRound(
            Copy(parentBaseline) with { ExtP = expectedExt },
            report.Rank,
            socialDelta: 0m,
            reliefDelta: 0m);
        var expectedEmp = StatFormulas.EmpathyAfterRound(parentBaseline, actionDelta: 0m);

        Assert.Equal(expectedExt, parent.Parent!.ExtP);
        Assert.Equal(expectedAnx, parent.Parent.AnxP);
        Assert.Equal(expectedEmp, parent.Parent.EmpP);

        var anchor = teacherBefore with { BurnoutT = teacherBaseline.BurnoutT };
        var expectedKpi = StatFormulas.KpiAfterRound(anchor, input.ClassAp, report.Rank, protagonistCollapsed: false);
        var expectedBurnout = StatFormulas.BurnoutAfterRound(teacherBefore, input.LifeAp, eventDelta: 0m);
        if (expectedKpi < Rules.Teacher.KpiRedline(authority.State.Node))
        {
            expectedBurnout = Math.Clamp(expectedBurnout + 10, 0, 100);
        }

        var teacher = authority.State.GetTeacher().Teacher!;
        Assert.Equal(expectedKpi, teacher.KpiT);
        Assert.Equal(expectedBurnout, teacher.BurnoutT);
        Assert.Equal(StatFormulas.IdealAfterRound(anchor, actionDelta: 0m), teacher.IdealT);
    }

    [Fact]
    public void A_child_can_write_exactly_one_diary_entry_per_round()
    {
        var authority = CreateExamPhase(
            [new ActionSlotEntry("ACT-P11", CardPlacement.Open, ApCost: 1)],
            [new ActionSlotEntry("ACT-C01", CardPlacement.Open, ApCost: 2)],
            [new ActionSlotEntry("ACT-T01", CardPlacement.Open, ApCost: 1)]);

        Step(authority);

        Assert.Equal(TurnPhase.Aftermath, authority.State.Phase);
        Assert.Empty(authority.State.DiaryEntries);

        Assert.True(authority.Submit(Child, new WriteDiary("diary-r1")).IsAccepted);

        var entry = Assert.Single(authority.State.DiaryEntries);
        Assert.Equal(NodeId.R1, entry.Node);
        Assert.Equal(Child, entry.Player);
        Assert.Equal("diary-r1", entry.EntryId);

        Assert.False(authority.Submit(Child, new WriteDiary("diary-r1-second")).IsAccepted);
        Assert.False(authority.Submit(Parent, new WriteDiary("diary-parent")).IsAccepted);
        Assert.False(authority.Submit(Teacher, new WriteDiary("diary-teacher")).IsAccepted);
        Assert.Single(authority.State.DiaryEntries);
    }

    [Fact]
    public void Two_consecutive_rounds_below_the_kpi_redline_add_ten_burnout()
    {
        var authority = new GameAuthority(MatchSetup.CreateStandard3(seed: 7), GameConfig.LoadDefault());
        authority.Start();

        foreach (var player in authority.Players)
        {
            Assert.True(authority.Submit(player, new Acknowledge()).IsAccepted);
        }

        var teacher = authority.State.GetTeacher().Teacher!;
        teacher.KpiT = 0;
        teacher.BurnoutT = 10;
        teacher.IdealT = 50;

        var first = PlayRoundToAftermath(authority);

        Assert.True(teacher.KpiT < Rules.Teacher.KpiRedline(authority.State.Node));
        Assert.Equal(1, authority.State.KpiBelowRedlineTurns);
        Assert.Equal(Math.Min(100, first.Burnout + 4), teacher.BurnoutT);

        var second = PlayRoundToAftermath(authority);

        Assert.True(teacher.KpiT < Rules.Teacher.KpiRedline(authority.State.Node));
        Assert.Equal(0, authority.State.KpiBelowRedlineTurns);
        Assert.Equal(Math.Min(100, second.Burnout + 4 + 10), teacher.BurnoutT);
    }

    private static (int Kpi, int Burnout) PlayRoundToAftermath(GameAuthority authority)
    {
        foreach (var player in authority.Players)
        {
            Assert.True(authority.Submit(player, new Acknowledge()).IsAccepted);
        }

        foreach (var player in authority.Players)
        {
            Assert.True(authority.Submit(player, new EndCommunication()).IsAccepted);
        }

        foreach (var player in authority.Players)
        {
            Assert.True(authority.Submit(player, new LockActions([])).IsAccepted);
        }

        Step(authority); // RevealAndResolution -> ExamAndRanking
        var teacher = authority.State.GetTeacher().Teacher!;
        var before = (teacher.KpiT, teacher.BurnoutT);
        Step(authority); // ExamAndRanking -> Aftermath

        Assert.Equal(TurnPhase.Aftermath, authority.State.Phase);
        Step(authority); // 离开余韵，进入下一回合
        return before;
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

        Step(authority);

        Assert.Equal(TurnPhase.ExamAndRanking, authority.State.Phase);
        return authority;
    }

    private static ParentTruth Copy(ParentTruth parent) => new() {
        FundK = parent.FundK,
        SalaryPerRoundK = parent.SalaryPerRoundK,
        AnxP = parent.AnxP,
        EmpP = parent.EmpP,
        ExtP = parent.ExtP,
    };

    private static TeacherTruth Copy(TeacherTruth teacher) => new() {
        KpiT = teacher.KpiT,
        BurnoutT = teacher.BurnoutT,
        IdealT = teacher.IdealT,
        AttnT = teacher.AttnT,
    };

    private static void Step(GameAuthority authority) => authority.Advance(TimeSpan.FromHours(1));
}
