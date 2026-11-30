using AFYG.GameCore.Actions;
using AFYG.GameCore.Authority;
using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.State;
using Xunit;

namespace AFYG.GameCore.Tests.Endings;

/// <summary>R13 终章：12 结局判定、志愿锁死博弈与代际回响卡（docs/06 §1–§2、§6）。</summary>
public sealed class EndingsTests
{
    private static readonly PlayerId Parent = new(0);

    private static readonly PlayerId Child = new(1);

    private static readonly PlayerId Teacher = new(2);

    [Fact]
    public void A_saved_match_reaches_the_all_win_ending_and_unlocks_the_truth_review()
    {
        var authority = RunToR12Aftermath();
        ConfigureAllWin(authority);

        authority.Advance(TimeSpan.FromHours(1));
        Assert.Equal(NodeId.R13, authority.State.Node);
        Assert.Equal(EpilogueStage.ScoreReveal, authority.State.EpilogueStage);

        // 放榜 + 志愿 60s 后进入结算；此时结局已定型但真相时间轴仍未解锁。
        authority.Advance(TimeSpan.FromSeconds(75));
        Assert.Equal(EpilogueStage.Settlement, authority.State.EpilogueStage);
        Assert.Equal(EndingId.END_1, authority.State.EndingId);
        Assert.Null(authority.TryGetTruthTimeline());

        authority.Advance(TimeSpan.FromSeconds(5));
        Assert.Equal(EpilogueStage.TruthReview, authority.State.EpilogueStage);
        Assert.NotNull(authority.TryGetTruthTimeline());

        authority.Advance(TimeSpan.FromHours(1));
        Assert.Equal(EpilogueStage.Echo, authority.State.EpilogueStage);

        var verdict = authority.State.Verdict!;
        Assert.True(verdict.Verdicts.WinChild);
        Assert.True(verdict.Verdicts.WinParent);
        Assert.True(verdict.Verdicts.WinTeacher);
        Assert.Equal(ParentWinTrack.P2_FamilyAwakening, verdict.Verdicts.ParentWinTrack);
        Assert.Equal(WinCombination.Comb1_AllWin, verdict.WinCombination);
        Assert.Equal(EndingSpectrum.S, verdict.EndingSpectrum);
        Assert.Equal(["ECHO-K03", "ECHO-P03", "ECHO-T03"], authority.State.EchoCardIds);
        Assert.NotNull(authority.ProjectFor(Child).EpilogueSettlement);
    }

    [Fact]
    public void A_successful_force_lock_blocks_the_family_awakening_track_and_penalises_the_child()
    {
        var authority = RunToR12Aftermath();
        ConfigureAllWin(authority);
        authority.State.GetChild(FamilyId.A).Child!.TrustT = 70;

        authority.Advance(TimeSpan.FromHours(1));
        authority.Advance(TimeSpan.FromSeconds(11));
        Assert.Equal(EpilogueStage.VolunteerLockIn, authority.State.EpilogueStage);

        var child = authority.State.GetChild(FamilyId.A).Child!;
        child.Trauma = 1;
        child.TrustP = 70;
        child.Self = 70;
        child.San = 60;

        var teacher = authority.State.GetTeacher().Teacher!;
        teacher.IdealT = 40;
        Assert.False(authority.Submit(Teacher, new EndorseVolunteer(RespectStudent: true)).IsAccepted);
        Assert.True(authority.Submit(Teacher, new EndorseVolunteer(RespectStudent: false)).IsAccepted);
        Assert.Equal(74, teacher.KpiT);

        Assert.True(authority.Submit(Child, new SubmitVolunteerOption(OptionSelf: true)).IsAccepted);
        Assert.True(authority.Submit(Parent, new ForceLockVolunteer()).IsAccepted);

        Assert.Equal(3, child.Trauma);
        Assert.Equal(40, child.TrustP);
        Assert.Equal(50, child.Self);
        Assert.Equal(45, child.San);

        authority.Advance(TimeSpan.FromHours(1));

        Assert.Equal(EpilogueStage.Echo, authority.State.EpilogueStage);
        Assert.True(authority.State.Volunteer!.ParentForceLocked);
        Assert.False(authority.State.Volunteer.OptionSelfSubmitted);
        Assert.Equal(ParentWinTrack.None, authority.State.Verdict!.Verdicts.ParentWinTrack);
        Assert.Equal(EndingId.END_5B, authority.State.EndingId);
    }

    [Fact]
    public void Early_collapse_enters_the_silent_room_ending_without_a_volunteer_duel()
    {
        var authority = new GameAuthority(MatchSetup.CreateStandard3(seed: 3), GameConfig.LoadDefault());
        authority.Start();
        foreach (var player in authority.Players)
        {
            Assert.True(authority.Submit(player, new Acknowledge()).IsAccepted);
        }

        Step(authority); // System -> Communication
        Step(authority); // Communication -> SecretAction
        Step(authority); // SecretAction -> RevealAndResolution

        authority.State.GetChild(FamilyId.A).Child!.San = 0;
        Step(authority); // Reveal 结束：SAN = 0 熔断直通 R13

        Assert.Equal(NodeId.R13, authority.State.Node);
        Assert.True(authority.State.EarlyCollapse);
        Assert.Equal(0, authority.State.ScoreGaokao);

        authority.Advance(TimeSpan.FromSeconds(11));
        Assert.Equal(EpilogueStage.VolunteerLockIn, authority.State.EpilogueStage);
        Assert.False(authority.Submit(Child, new SubmitVolunteerOption(OptionSelf: true)).IsAccepted);

        authority.Advance(TimeSpan.FromHours(1));

        Assert.Equal(EpilogueStage.Echo, authority.State.EpilogueStage);
        Assert.Equal(EndingId.END_2A, authority.State.EndingId);
        Assert.True(authority.State.Volunteer!.EarlyCollapse);
        Assert.Equal(EndingSpectrum.C, authority.State.Verdict!.EndingSpectrum);
        Assert.Equal("ECHO-K02", authority.State.EchoCardIds[0]);
        Assert.Equal("ECHO-P01", authority.State.EchoCardIds[1]);
        Assert.Equal("ECHO-T02", authority.State.EchoCardIds[2]);
    }

    [Fact]
    public void Extended5_runs_all_twelve_rounds_and_finishes_the_epilogue()
    {
        var authority = new GameAuthority(MatchSetup.CreateExtended5(seed: 9), GameConfig.LoadDefault());
        authority.Start();
        foreach (var player in authority.Players)
        {
            Assert.True(authority.Submit(player, new Acknowledge()).IsAccepted);
        }

        for (var step = 0; step < 200 && authority.State.Node != NodeId.R13; step++)
        {
            Step(authority); // System -> Communication
            Step(authority); // Communication -> SecretAction

            foreach (var player in authority.State.Players.Values)
            {
                var slots = player.Role switch {
                    Role.Child => new List<ActionSlotEntry> { new("ACT-C10", CardPlacement.Open, 1), new("ACT-C10", CardPlacement.Open, 1), new("ACT-C10", CardPlacement.Open, 1) },
                    Role.Teacher => new List<ActionSlotEntry> { new("ACT-T01", CardPlacement.Open, 1), new("ACT-T01", CardPlacement.Open, 1), new("ACT-T01", CardPlacement.Open, 1) },
                    _ => [],
                };
                var result = authority.Submit(player.Id, new LockActions(slots));
                Assert.True(result.IsAccepted, result.Reason);
            }

            Step(authority); // Reveal -> Exam
            Step(authority); // Exam -> Aftermath
            if (authority.State.Node != NodeId.R13)
            {
                Step(authority); // Aftermath -> 下一回合 System
            }
        }

        Assert.Equal(NodeId.R13, authority.State.Node);
        Assert.False(authority.State.EarlyCollapse);

        authority.Advance(TimeSpan.FromHours(1));
        Assert.Equal(EpilogueStage.Echo, authority.State.EpilogueStage);
        Assert.NotNull(authority.State.EndingId);
        Assert.Equal(3, authority.State.EchoCardIds.Count);
    }

    private static void ConfigureAllWin(GameAuthority authority)
    {
        var child = authority.State.GetChild(FamilyId.A).Child!;
        child.San = 70;
        child.Self = 70;
        child.Sta = 80;
        child.TrustP = 70;
        child.TrustT = 70;
        child.Trauma = 1;
        child.Academic.Aca = 620;

        var parent = authority.State.Players.Values.Single(static player => player.Role == Role.Parent).Parent!;
        parent.FundK = 20m;
        parent.AnxP = 40;
        parent.EmpP = 70;
        parent.ExtP = 40;

        var teacher = authority.State.GetTeacher().Teacher!;
        teacher.KpiT = 70;
        teacher.BurnoutT = 30;
        teacher.IdealT = 60;
    }

    /// <summary>用「孩子全程 3 张喘息 + 家长倾听 + 老师维持大盘」跑满 12 回合，停在 R12 余韵阶段。</summary>
    private static GameAuthority RunToR12Aftermath()
    {
        var authority = new GameAuthority(MatchSetup.CreateStandard3(seed: 5), GameConfig.LoadDefault());
        authority.Start();
        foreach (var player in authority.Players)
        {
            Assert.True(authority.Submit(player, new Acknowledge()).IsAccepted);
        }

        while (true)
        {
            if (authority.State.Node == NodeId.R12 && authority.State.Phase == TurnPhase.Aftermath)
            {
                return authority;
            }

            Step(authority); // System -> Communication
            Step(authority); // Communication -> SecretAction
            Assert.Equal(TurnPhase.SecretAction, authority.State.Phase);

            var parentLock = authority.Submit(Parent, new LockActions([]));
            Assert.True(parentLock.IsAccepted, parentLock.Reason);
            Assert.True(authority.Submit(Child, new LockActions([
                new ActionSlotEntry("ACT-C10", CardPlacement.Open, ApCost: 1),
                new ActionSlotEntry("ACT-C10", CardPlacement.Open, ApCost: 1),
                new ActionSlotEntry("ACT-C10", CardPlacement.Open, ApCost: 1),
            ])).IsAccepted);
            Assert.True(authority.Submit(Teacher, new LockActions([
                new ActionSlotEntry("ACT-T01", CardPlacement.Open, ApCost: 1),
                new ActionSlotEntry("ACT-T01", CardPlacement.Open, ApCost: 1),
                new ActionSlotEntry("ACT-T01", CardPlacement.Open, ApCost: 1),
            ])).IsAccepted);

            Step(authority); // Reveal -> Exam
            Step(authority); // Exam -> Aftermath

            if (authority.State.Node == NodeId.R12)
            {
                return authority;
            }

            Step(authority); // Aftermath -> 下一回合 System
        }
    }

    private static void Step(GameAuthority authority) => authority.Advance(TimeSpan.FromHours(1));
}
