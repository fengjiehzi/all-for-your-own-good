using AFYG.GameCore.Authority;
using AFYG.GameCore.Communication;
using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.State;
using Xunit;

namespace AFYG.GameCore.Tests.TurnFlow;

/// <summary>阶段 2：话术卡路由、分层限流与失真转译（docs/04 §3–§4、D-02）。</summary>
public sealed class CommunicationPhaseTests
{
    private static readonly PlayerId Parent = new(0);

    private static readonly PlayerId Child = new(1);

    private static readonly PlayerId Teacher = new(2);

    [Fact]
    public void A_script_card_applies_its_deltas_to_the_recipients_and_is_logged()
    {
        var authority = CreateMatch();
        var before = ReadChild(authority);
        var parentAnx = authority.State.GetPlayer(Parent).Parent!.AnxP;

        var result = authority.Submit(Parent, new PlayScriptCard("CARD_ATK_05", Channel.TrackA, []));

        Assert.True(result.IsAccepted, result.Reason);
        var after = ReadChild(authority);
        Assert.Equal(before.San - 12, after.San);
        Assert.Equal(before.Self - 7, after.Self);
        Assert.Equal(before.TrustP - 7, after.TrustP);
        Assert.Equal(parentAnx + 6, authority.State.GetPlayer(Parent).Parent!.AnxP);

        var message = Assert.Single(authority.State.CurrentTurn!.Messages);
        Assert.Equal(Parent, message.Sender);
        Assert.Equal(Channel.TrackA, message.Channel);
        Assert.Equal([Child], message.Recipients);
        Assert.Equal("CARD_ATK_05", message.ScriptCardId);
    }

    [Fact]
    public void A_teacher_card_lands_on_the_class_and_on_the_teacher()
    {
        var authority = CreateMatch();
        var before = ReadChild(authority);
        var teacher = authority.State.GetPlayer(Teacher).Teacher!;
        var burnout = teacher.BurnoutT;
        var kpi = teacher.KpiT;

        Assert.True(authority.Submit(Teacher, new PlayScriptCard("CARD_ATK_04", Channel.TrackA, [])).IsAccepted);

        Assert.Equal(before.San - 6, ReadChild(authority).San);
        Assert.Equal(before.TrustT - 5, ReadChild(authority).TrustT);
        Assert.Equal(before.Mod + 4, ReadChild(authority).Mod);
        Assert.Equal(burnout - 2, teacher.BurnoutT);
        Assert.Equal(kpi + 2, teacher.KpiT);
        Assert.Equal([Parent, Child], authority.State.CurrentTurn!.Messages[0].Recipients);
    }

    [Fact]
    public void Valued_script_cards_are_capped_at_two_per_phase()
    {
        var authority = CreateMatch();

        Assert.True(authority.Submit(Parent, new PlayScriptCard("CARD_ATK_01", Channel.TrackA, [])).IsAccepted);
        authority.Advance(TimeSpan.FromSeconds(3));
        Assert.True(authority.Submit(Parent, new PlayScriptCard("CARD_ATK_01", Channel.TrackA, [])).IsAccepted);
        authority.Advance(TimeSpan.FromSeconds(3));

        Assert.False(authority.Submit(Parent, new PlayScriptCard("CARD_ATK_01", Channel.TrackA, [])).IsAccepted);
        Assert.Equal(2, authority.State.CurrentTurn!.Messages.Count);
    }

    [Fact]
    public void A_second_message_within_three_seconds_is_rejected()
    {
        var authority = CreateMatch();

        Assert.True(authority.Submit(Parent, new PlayScriptCard("CARD_ATK_01", Channel.TrackA, [])).IsAccepted);
        Assert.False(authority.Submit(Parent, new PlayScriptCard("CARD_ATK_02", Channel.TrackA, [])).IsAccepted);

        authority.Advance(TimeSpan.FromSeconds(3));
        Assert.True(authority.Submit(Parent, new PlayScriptCard("CARD_ATK_02", Channel.TrackA, [])).IsAccepted);
    }

    [Fact]
    public void Cards_outside_the_role_or_the_channel_are_rejected()
    {
        var authority = CreateMatch();

        Assert.False(authority.Submit(Teacher, new PlayScriptCard("CARD_ATK_01", Channel.TrackA, [])).IsAccepted);
        Assert.False(authority.Submit(Child, new PlayScriptCard("CARD_DEF_01", Channel.TrackB, [])).IsAccepted);
        Assert.False(authority.Submit(Parent, new PlayScriptCard("CARD_ATK_99", Channel.TrackA, [])).IsAccepted);
        Assert.Empty(authority.State.CurrentTurn!.Messages);
    }

    [Fact]
    public void Requirements_gate_the_rare_ice_break_card()
    {
        var authority = CreateMatch();

        Assert.False(authority.Submit(Parent, new PlayScriptCard("CARD_ICE_BREAK_P", Channel.TrackA, [])).IsAccepted);

        authority.State.GetPlayer(Parent).Parent!.EmpP = 55;

        Assert.True(authority.Submit(Parent, new PlayScriptCard("CARD_ICE_BREAK_P", Channel.TrackA, [])).IsAccepted);
    }

    [Fact]
    public void A_track_b_message_left_unanswered_by_the_teacher_raises_parent_anxiety()
    {
        var authority = CreateMatch();
        var parent = authority.State.GetPlayer(Parent).Parent!;
        var before = parent.AnxP;

        Assert.True(authority.Submit(Parent, new PlayScriptCard("CARD_COMP_06", Channel.TrackB, [])).IsAccepted);
        Assert.Equal(before, parent.AnxP);

        EndCommunicationAll(authority);

        Assert.Equal(TurnPhase.SecretAction, authority.State.Phase);
        Assert.Equal(before + 3, parent.AnxP);
    }

    [Fact]
    public void A_teacher_reply_on_track_b_clears_the_unanswered_flag()
    {
        var authority = CreateMatch();
        var parent = authority.State.GetPlayer(Parent).Parent!;
        var before = parent.AnxP;

        Assert.True(authority.Submit(Parent, new PlayScriptCard("CARD_COMP_06", Channel.TrackB, [])).IsAccepted);
        Assert.True(authority.Submit(Teacher, new PlayScriptCard("CARD_GUILT_07", Channel.TrackB, [])).IsAccepted);

        EndCommunicationAll(authority);

        Assert.Equal(before + 14, parent.AnxP);
    }

    [Fact]
    public void Distortion_is_rendered_per_recipient()
    {
        var authority = CreateMatch();
        authority.State.GetChild(FamilyId.A).Child!.San = 40;

        Assert.True(authority.Submit(Parent, new PlayScriptCard("CARD_GUILT_04", Channel.TrackA, [])).IsAccepted);

        var message = authority.State.CurrentTurn!.Messages[0];
        Assert.Equal(DistortionGrade.RedPen, message.Distortion[Child]);
    }

    [Fact]
    public void A_player_who_ended_communication_cannot_keep_talking()
    {
        var authority = CreateMatch();

        Assert.True(authority.Submit(Parent, new EndCommunication()).IsAccepted);
        Assert.False(authority.Submit(Parent, new PlayScriptCard("CARD_ATK_01", Channel.TrackA, [])).IsAccepted);
        Assert.Empty(authority.State.CurrentTurn!.Messages);
    }

    private static GameAuthority CreateMatch()
    {
        var authority = new GameAuthority(MatchSetup.CreateStandard3(seed: 7), GameConfig.LoadDefault());
        authority.Start();
        foreach (var player in authority.Players)
        {
            Assert.True(authority.Submit(player, new Acknowledge()).IsAccepted);
        }

        foreach (var player in authority.Players)
        {
            Assert.True(authority.Submit(player, new Acknowledge()).IsAccepted);
        }

        Assert.Equal(TurnPhase.Communication, authority.State.Phase);
        return authority;
    }

    private static void EndCommunicationAll(GameAuthority authority)
    {
        foreach (var player in authority.Players)
        {
            var result = authority.Submit(player, new EndCommunication());
            Assert.True(result.IsAccepted, result.Reason);
        }
    }

    private static (int San, int Self, int Sta, int TrustP, int TrustT, int Mod) ReadChild(GameAuthority authority)
    {
        var child = authority.State.GetChild(FamilyId.A).Child!;
        return (child.San, child.Self, child.Sta, child.TrustP, child.TrustT, child.Academic.Mod);
    }
}
