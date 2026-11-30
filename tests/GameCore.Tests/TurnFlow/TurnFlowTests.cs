using System.Text.Json;
using AFYG.GameCore.Actions;
using AFYG.GameCore.Authority;
using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.State;
using Xunit;

namespace AFYG.GameCore.Tests.TurnFlow;

/// <summary>状态机流转（docs/01 §3）与 R13 延迟解密门禁（docs/08 §2.1）。</summary>
public sealed class TurnFlowTests
{
    private static readonly PlayerId Parent = new(0);

    private static readonly PlayerId Child = new(1);

    private static readonly PlayerId Teacher = new(2);

    [Fact]
    public void R0_needs_every_player_before_R1_starts()
    {
        var authority = CreateStartedMatch();

        Assert.Equal(NodeId.R0, authority.State.Node);
        Assert.Null(authority.State.Phase);
        Assert.Equal("Prologue_CardBuild", authority.ProjectFor(Parent).Phase);

        Assert.True(authority.Submit(Parent, new Acknowledge()).IsAccepted);
        Assert.True(authority.Submit(Child, new Acknowledge()).IsAccepted);
        Assert.Equal(NodeId.R0, authority.State.Node);

        Assert.True(authority.Submit(Teacher, new Acknowledge()).IsAccepted);
        Assert.Equal(NodeId.R1, authority.State.Node);
        Assert.Equal(TurnPhase.System, authority.State.Phase);
    }

    [Fact]
    public void Timeouts_walk_through_all_six_phases_in_contract_order()
    {
        var authority = CreateStartedMatch();
        AcknowledgeAll(authority);

        Assert.Equal(TurnPhase.System, authority.State.Phase);
        Assert.Equal(20d, authority.ProjectFor(Parent).PhaseEndsInSeconds);

        Step(authority);
        Assert.Equal(TurnPhase.Communication, authority.State.Phase);
        Step(authority);
        Assert.Equal(TurnPhase.SecretAction, authority.State.Phase);
        Step(authority);
        Assert.Equal(TurnPhase.RevealAndResolution, authority.State.Phase);
        Step(authority);
        Assert.Equal(TurnPhase.ExamAndRanking, authority.State.Phase);
        Step(authority);
        Assert.Equal(TurnPhase.Aftermath, authority.State.Phase);
        Step(authority);

        Assert.Equal(NodeId.R2, authority.State.Node);
        Assert.Equal(TurnPhase.System, authority.State.Phase);
    }

    [Fact]
    public void All_players_ready_ends_the_phase_immediately()
    {
        var authority = CreateStartedMatch();
        AcknowledgeAll(authority);

        authority.Advance(TimeSpan.FromSeconds(1));

        Assert.True(authority.Submit(Parent, new Acknowledge()).IsAccepted);
        Assert.True(authority.Submit(Child, new Acknowledge()).IsAccepted);
        Assert.Equal(TurnPhase.System, authority.State.Phase);
        Assert.True(authority.Submit(Teacher, new Acknowledge()).IsAccepted);

        Assert.Equal(TurnPhase.Communication, authority.State.Phase);
        Assert.Equal(1, (int)authority.State.GameTime.TotalSeconds);
    }

    [Fact]
    public void An_intent_outside_its_phase_is_rejected()
    {
        var authority = CreateStartedMatch();
        AcknowledgeAll(authority);

        var rejected = authority.Submit(Parent, new LockActions([]));

        Assert.False(rejected.IsAccepted);
        Assert.False(string.IsNullOrEmpty(rejected.Reason));
        Assert.Equal(TurnPhase.System, authority.State.Phase);
        Assert.False(authority.Submit(new PlayerId(99), new Acknowledge()).IsAccepted);
    }

    [Fact]
    public void A_player_cannot_ready_twice_in_the_same_phase()
    {
        var authority = CreateStartedMatch();
        AcknowledgeAll(authority);

        Assert.True(authority.Submit(Parent, new Acknowledge()).IsAccepted);
        Assert.False(authority.Submit(Parent, new Acknowledge()).IsAccepted);
    }

    [Fact]
    public void DismissReport_in_exam_phase_marks_ready_and_advances_to_aftermath()
    {
        var authority = CreateStartedMatch();
        AcknowledgeAll(authority);
        Step(authority); // System -> Communication
        Step(authority); // Communication -> SecretAction
        Step(authority); // SecretAction -> RevealAndResolution
        Step(authority); // RevealAndResolution -> ExamAndRanking

        Assert.Equal(TurnPhase.ExamAndRanking, authority.State.Phase);
        Assert.Equal(20d, authority.ProjectFor(Parent).PhaseEndsInSeconds);

        Assert.True(authority.Submit(Parent, new DismissReport()).IsAccepted);
        Assert.False(authority.Submit(Parent, new DismissReport()).IsAccepted);
        Assert.True(authority.ProjectFor(Parent).IsReady);
        Assert.Equal(TurnPhase.ExamAndRanking, authority.State.Phase);

        Assert.True(authority.Submit(Child, new DismissReport()).IsAccepted);
        Assert.Equal(TurnPhase.ExamAndRanking, authority.State.Phase);

        Assert.True(authority.Submit(Teacher, new DismissReport()).IsAccepted);
        Assert.Equal(TurnPhase.Aftermath, authority.State.Phase);
    }

    [Fact]
    public void SAN_zero_at_the_end_of_phase_4_fuses_straight_into_R13()
    {
        var authority = CreateStartedMatch();
        AcknowledgeAll(authority);
        Step(authority);
        Step(authority);

        authority.State.GetChild(FamilyId.A).Child!.San = 0;
        Step(authority);

        // 阶段 3 结束时还不触发熔断，先进入阶段 4
        Assert.Equal(NodeId.R1, authority.State.Node);
        Assert.Equal(TurnPhase.RevealAndResolution, authority.State.Phase);

        Step(authority);

        Assert.Equal(NodeId.R13, authority.State.Node);
        Assert.True(authority.State.EarlyCollapse);
        Assert.True(authority.State.IsFamilyDropout(FamilyId.A));
        Assert.Equal(EpilogueStage.ScoreReveal, authority.State.EpilogueStage);
        Assert.Equal("ScoreReveal", authority.ProjectFor(Child).Phase);
    }

    [Fact]
    public void Extended5_single_child_SAN_zero_freezes_only_that_family_and_keeps_match_running()
    {
        var authority = new GameAuthority(MatchSetup.CreateExtended5(seed: 1), GameConfig.LoadDefault());
        authority.Start();
        AcknowledgeAll(authority);
        Step(authority); // System -> Communication
        Step(authority); // Communication -> SecretAction
        Step(authority); // SecretAction -> RevealAndResolution

        var childA = authority.State.GetChild(FamilyId.A);
        var parentA = authority.State.Players.Values.Single(static p => p.Role == Role.Parent && p.Family == FamilyId.A);
        var parentB = authority.State.Players.Values.Single(static p => p.Role == Role.Parent && p.Family == FamilyId.B);
        var childB = authority.State.GetChild(FamilyId.B);
        var teacher = authority.State.Players.Values.Single(static p => p.Role == Role.Teacher);

        childA.Child!.San = 0;
        Step(authority); // RevealAndResolution 结束：仅冻结家庭 A，不全局中止

        Assert.Equal(NodeId.R1, authority.State.Node);
        Assert.Equal(TurnPhase.ExamAndRanking, authority.State.Phase);
        Assert.False(authority.State.EarlyCollapse);
        Assert.True(authority.State.HasChildAtCollapse);
        Assert.False(authority.State.AllChildrenAtCollapse);
        Assert.True(authority.State.IsFamilyDropout(FamilyId.A));
        Assert.False(authority.State.IsFamilyDropout(FamilyId.B));

        // 家庭 A 成员已被冻结，提交意图被拒绝；其余 3 名活跃玩家全部就绪即可立即推进到阶段 6
        Assert.False(authority.Submit(parentA.Id, new DismissReport()).IsAccepted);
        Assert.False(authority.Submit(childA.Id, new DismissReport()).IsAccepted);
        Assert.True(authority.Submit(parentB.Id, new DismissReport()).IsAccepted);
        Assert.True(authority.Submit(childB.Id, new DismissReport()).IsAccepted);
        Assert.Equal(TurnPhase.ExamAndRanking, authority.State.Phase);
        Assert.True(authority.Submit(teacher.Id, new DismissReport()).IsAccepted);
        Assert.Equal(TurnPhase.Aftermath, authority.State.Phase);
    }

    [Fact]
    public void Extended5_both_children_SAN_zero_triggers_global_early_collapse_into_R13()
    {
        var authority = new GameAuthority(MatchSetup.CreateExtended5(seed: 1), GameConfig.LoadDefault());
        authority.Start();
        AcknowledgeAll(authority);
        Step(authority); // System -> Communication
        Step(authority); // Communication -> SecretAction
        Step(authority); // SecretAction -> RevealAndResolution

        authority.State.GetChild(FamilyId.A).Child!.San = 0;
        Step(authority); // RevealAndResolution 结束：冻结家庭 A
        Assert.Equal(TurnPhase.ExamAndRanking, authority.State.Phase);

        Step(authority); // ExamAndRanking -> Aftermath
        authority.State.GetChild(FamilyId.B).Child!.San = 0;
        Step(authority); // Aftermath 结束：双生均崩盘，全局提前切入 R13

        Assert.Equal(NodeId.R13, authority.State.Node);
        Assert.True(authority.State.EarlyCollapse);
        Assert.True(authority.State.AllChildrenAtCollapse);
        Assert.True(authority.State.IsFamilyDropout(FamilyId.A));
        Assert.True(authority.State.IsFamilyDropout(FamilyId.B));
        Assert.Equal(EpilogueStage.ScoreReveal, authority.State.EpilogueStage);
    }

    [Fact]
    public void Truth_timeline_stays_locked_even_after_reaching_R13()
    {
        var authority = CreateStartedMatch();
        AcknowledgeAll(authority);

        for (var step = 0; step < Timeline.RoundCount * PhaseRules.PhaseCount && authority.State.Node != NodeId.R13; step++)
        {
            Step(authority);
            Assert.Null(authority.TryGetTruthTimeline());
        }

        Assert.Equal(NodeId.R13, authority.State.Node);
        Assert.False(authority.State.IsTruthTimelineUnlocked);
        Assert.Null(authority.TryGetTruthTimeline());
    }

    [Fact]
    public void Truth_snapshots_are_independent_of_live_state()
    {
        var authority = CreateStartedMatch();
        AcknowledgeAll(authority);

        for (var step = 0; step < PhaseRules.PhaseCount; step++)
        {
            Step(authority);
        }

        var snapshot = Assert.Single(authority.State.TruthTimeline);
        var liveChild = authority.State.GetChild(FamilyId.A);
        var snapChild = snapshot.Players[Child];

        Assert.Equal(liveChild.Child!.San, snapChild.Child!.San);
        liveChild.Child.San = 1;
        Assert.NotEqual(liveChild.Child.San, snapChild.Child.San);
    }

    [Fact]
    public void R13_intents_are_rejected_outside_the_volunteer_stage()
    {
        var authority = CreateStartedMatch();
        AcknowledgeAll(authority);
        for (var step = 0; step < Timeline.RoundCount * PhaseRules.PhaseCount && authority.State.Node != NodeId.R13; step++)
        {
            Step(authority);
        }

        Assert.Equal(NodeId.R13, authority.State.Node);
        Assert.Equal(EpilogueStage.ScoreReveal, authority.State.EpilogueStage);

        var result = authority.Submit(Child, new SubmitVolunteerOption(OptionSelf: true));

        Assert.False(result.IsAccepted);
        Assert.Null(authority.State.EndingId);
        Assert.Null(authority.TryGetTruthTimeline());
    }

    [Fact]
    public void The_same_seed_and_intents_reproduce_the_same_views()
    {
        var first = RunScriptedMatch(seed: 42);
        var second = RunScriptedMatch(seed: 42);

        Assert.Equal(first, second);
    }

    [Fact]
    public void Submitting_before_Start_is_rejected()
    {
        var authority = new GameAuthority(MatchSetup.CreateStandard3(1));

        Assert.False(authority.Submit(Parent, new Acknowledge()).IsAccepted);
    }

    [Fact]
    public void JumpTo_enters_the_requested_round_at_system_phase()
    {
        var authority = CreateStartedMatch();

        authority.JumpTo(NodeId.R4);

        Assert.Equal(NodeId.R4, authority.State.Node);
        Assert.Equal(TurnPhase.System, authority.State.Phase);
        Assert.Empty(authority.State.ReadyPlayers);
        Assert.Equal(20d, authority.ProjectFor(Child).PhaseEndsInSeconds);
    }

    [Fact]
    public void JumpTo_rejects_nodes_outside_the_turn_phases()
    {
        var authority = CreateStartedMatch();

        Assert.Throws<ArgumentOutOfRangeException>(() => authority.JumpTo(NodeId.R0));
        Assert.Throws<ArgumentOutOfRangeException>(() => authority.JumpTo(NodeId.R13));
    }

    private static string RunScriptedMatch(int seed)
    {
        var authority = new GameAuthority(MatchSetup.CreateStandard3(seed));
        authority.Start();
        AcknowledgeAll(authority);
        Step(authority);
        Step(authority);
        _ = authority.Submit(Parent, new LockActions([new ActionSlotEntry("ACT-P01", CardPlacement.Hidden, 1)]));
        Step(authority);

        return JsonSerializer.Serialize(authority.Players.Select(authority.ProjectFor).ToArray(), GameProtocol.Json);
    }

    private static GameAuthority CreateStartedMatch()
    {
        var authority = new GameAuthority(MatchSetup.CreateStandard3(seed: 1), GameConfig.LoadDefault());
        authority.Start();
        return authority;
    }

    private static void AcknowledgeAll(GameAuthority authority)
    {
        foreach (var player in authority.Players)
        {
            var result = authority.Submit(player, new Acknowledge());
            Assert.True(result.IsAccepted, result.Reason);
        }
    }

    // 越过当前阶段截止：每次调用恰好结束一个阶段
    private static void Step(GameAuthority authority) => authority.Advance(TimeSpan.FromHours(1));
}
