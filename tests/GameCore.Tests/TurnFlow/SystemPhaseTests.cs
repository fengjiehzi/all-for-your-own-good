using AFYG.GameCore.Authority;
using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Events;
using AFYG.GameCore.Npc;
using AFYG.GameCore.State;
using Xunit;

namespace AFYG.GameCore.Tests.TurnFlow;

/// <summary>阶段 1：现金流、外部压力、固定/随机事件与盲选（docs/03 §3.4、docs/05 §0–§2）。</summary>
public sealed class SystemPhaseTests
{
    private static readonly PlayerId Parent = new(0);

    private static readonly PlayerId Child = new(1);

    private static readonly PlayerId Teacher = new(2);

    [Fact]
    public void System_phase_pays_salary_and_charges_fixed_cost()
    {
        var authority = CreateStartedMatch();
        AcknowledgeAll(authority);

        var parent = authority.State.GetPlayer(Parent).Parent!;
        Assert.Equal(32m, parent.FundK);
        Assert.Equal(57, parent.ExtP);
    }

    [Fact]
    public void System_phase_records_node_event_and_draws_one_random_event()
    {
        var authority = CreateStartedMatch();
        AcknowledgeAll(authority);

        var ledger = authority.State.CurrentTurn;
        Assert.NotNull(ledger);
        Assert.Equal("R1", ledger.NodeEventId);
        Assert.NotNull(ledger.RandomEventId);
        Assert.Contains(authority.State.CurrentTurn!.RandomEventId, new[] { "EVT-04", "EVT-15" });
    }

    [Fact]
    public void Choose_event_option_records_choice_without_ready_and_acknowledge_finishes()
    {
        var authority = CreateStartedMatch();
        AcknowledgeAll(authority);

        Assert.True(authority.Submit(Parent, new ChooseEventOption("R1", "B")).IsAccepted);
        Assert.False(authority.ProjectFor(Parent).IsReady);
        Assert.Equal("B", authority.State.CurrentTurn!.GetChoice("R1", Parent));

        Assert.False(authority.Submit(Parent, new ChooseEventOption("R1", "C")).IsAccepted);
        Assert.False(authority.Submit(Parent, new ChooseEventOption("EVT-99", "A")).IsAccepted);

        Assert.True(authority.Submit(Parent, new Acknowledge()).IsAccepted);
        Assert.True(authority.ProjectFor(Parent).IsReady);
    }

    [Fact]
    public void System_timeout_fills_conservative_defaults()
    {
        var authority = CreateStartedMatch();
        AcknowledgeAll(authority);

        authority.Advance(TimeSpan.FromHours(1));

        Assert.Equal(TurnPhase.Communication, authority.State.Phase);
        var ledger = authority.State.CurrentTurn!;
        Assert.Equal("A", ledger.GetChoice("R1", Child));
        Assert.Equal("A", ledger.GetChoice("R1", Teacher));
        if (ledger.RandomEventId is { } randomEventId)
        {
            Assert.Equal("A", ledger.GetChoice(randomEventId, Child));
        }
    }

    [Fact]
    public void Chen_zixuan_node_pressure_hits_parent_anxiety_when_rank_is_behind()
    {
        var authority = CreateStartedMatch();
        AcknowledgeAll(authority);

        // 走到 R1 余韵后把名次压到 20，再推进到 R2 阶段 1：只有参照系施压会改动 ANX_P
        Step(authority, PhaseRules.PhaseCount - 1);
        authority.State.GetChild(FamilyId.A).Child!.Academic.Rank = 20;
        var before = authority.State.GetPlayer(Parent).Parent!.AnxP;
        Step(authority, 1);

        Assert.Equal(NodeId.R2, authority.State.Node);
        Assert.Equal(before + 8, authority.State.GetPlayer(Parent).Parent!.AnxP);
    }

    [Fact]
    public void Reference_pressure_reports_chen_zixuan_and_score_gap()
    {
        var authority = CreateStartedMatch();
        AcknowledgeAll(authority);
        Step(authority, PhaseRules.PhaseCount);

        var child = authority.State.GetChild(FamilyId.A).Child!;
        child.Academic.Rank = 20;
        child.Academic.Aca = 400;
        var deltas = ReferenceEngine.ApplyPressure(authority.State, GameConfig.LoadDefault(), FamilyId.A);

        Assert.Contains(deltas, static delta => delta.Code == StatCode.ANX_P && delta.Delta == 8);
        Assert.Contains(deltas, static delta => delta.Code == StatCode.SAN && delta.Delta == -3);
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

    private static void Step(GameAuthority authority, int count)
    {
        for (var index = 0; index < count; index++)
        {
            authority.Advance(TimeSpan.FromHours(1));
        }
    }
}
