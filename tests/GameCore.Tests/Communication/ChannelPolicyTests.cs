using AFYG.GameCore.Authority;
using AFYG.GameCore.Communication;
using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.State;
using Xunit;

namespace AFYG.GameCore.Tests.Communication;

/// <summary>轨道收发权限与收件人（docs/04 §3、docs/08 §4.3）。</summary>
public sealed class ChannelPolicyTests
{
    private static readonly PlayerId Parent = new(0);

    private static readonly PlayerId Child = new(1);

    private static readonly PlayerId Teacher = new(2);

    [Theory]
    [InlineData(Role.Parent, Channel.TrackA, MatchMode.Standard3, true)]
    [InlineData(Role.Child, Channel.TrackA, MatchMode.Standard3, true)]
    [InlineData(Role.Teacher, Channel.TrackA, MatchMode.Standard3, true)]
    [InlineData(Role.Parent, Channel.TrackB, MatchMode.Standard3, true)]
    [InlineData(Role.Teacher, Channel.TrackB, MatchMode.Standard3, true)]
    [InlineData(Role.Child, Channel.TrackB, MatchMode.Standard3, false)]
    [InlineData(Role.Child, Channel.TrackC, MatchMode.Standard3, true)]
    [InlineData(Role.Parent, Channel.TrackC, MatchMode.Standard3, false)]
    [InlineData(Role.Teacher, Channel.TrackC, MatchMode.Standard3, false)]
    [InlineData(Role.Child, Channel.TrackC, MatchMode.Extended5, true)]
    [InlineData(Role.Parent, Channel.TrackC, MatchMode.Extended5, false)]
    [InlineData(Role.Teacher, Channel.TrackC, MatchMode.Extended5, false)]
    [InlineData(Role.Parent, Channel.TrackAHome, MatchMode.Standard3, false)]
    [InlineData(Role.Parent, Channel.TrackAHome, MatchMode.Extended5, true)]
    [InlineData(Role.Child, Channel.TrackAHome, MatchMode.Extended5, true)]
    [InlineData(Role.Teacher, Channel.TrackAHome, MatchMode.Extended5, false)]
    [InlineData(Role.Parent, Channel.TrackAExt, MatchMode.Standard3, false)]
    [InlineData(Role.Parent, Channel.TrackAExt, MatchMode.Extended5, true)]
    [InlineData(Role.Child, Channel.TrackAExt, MatchMode.Extended5, false)]
    [InlineData(Role.Parent, Channel.TrackBDual, MatchMode.Extended5, true)]
    [InlineData(Role.Teacher, Channel.TrackBDual, MatchMode.Extended5, true)]
    [InlineData(Role.Child, Channel.TrackBDual, MatchMode.Extended5, false)]
    [InlineData(Role.Child, Channel.TrackCPeer, MatchMode.Extended5, true)]
    [InlineData(Role.Parent, Channel.TrackCPeer, MatchMode.Extended5, false)]
    public void Only_permitted_factions_can_send_on_a_channel(Role role, Channel channel, MatchMode mode, bool expected)
    {
        var sender = new PlayerTruthState { Id = new PlayerId(0), Role = role, Family = FamilyId.A, ArchetypeId = "X" };

        Assert.Equal(expected, ChannelPolicy.CanSend(sender, channel, mode));
    }

    [Fact]
    public void No_one_can_send_on_an_undefined_channel()
    {
        var sender = new PlayerTruthState { Id = new PlayerId(0), Role = Role.Parent, Family = FamilyId.A, ArchetypeId = "X" };

        Assert.False(ChannelPolicy.CanSend(sender, (Channel)99, MatchMode.Standard3));
    }

    [Fact]
    public void TrackA_on_a_regular_round_is_the_two_person_dinner_table()
    {
        var state = CreateStartedMatch().State;

        Assert.Equal([Child], ChannelPolicy.GetRecipients(state.GetPlayer(Parent), Channel.TrackA, state));
    }

    [Fact]
    public void TrackA_becomes_a_three_way_room_on_the_R4_parent_meeting()
    {
        var state = CreateMatchAt(NodeId.R4).State;

        Assert.Equal([Parent, Teacher], ChannelPolicy.GetRecipients(state.GetPlayer(Child), Channel.TrackA, state));
        Assert.Equal([Parent, Child], ChannelPolicy.GetRecipients(state.GetPlayer(Teacher), Channel.TrackA, state));
    }

    [Fact]
    public void Teachers_regular_TrackA_announcement_reaches_the_whole_class()
    {
        var state = CreateStartedMatch().State;

        Assert.Equal([Parent, Child], ChannelPolicy.GetRecipients(state.GetPlayer(Teacher), Channel.TrackA, state));
    }

    [Fact]
    public void TrackB_only_ever_reaches_the_parent_and_the_teacher()
    {
        var state = CreateStartedMatch().State;

        Assert.Equal([Teacher], ChannelPolicy.GetRecipients(state.GetPlayer(Parent), Channel.TrackB, state));
        Assert.Equal([Parent], ChannelPolicy.GetRecipients(state.GetPlayer(Teacher), Channel.TrackB, state));
        Assert.Empty(ChannelPolicy.GetRecipients(state.GetPlayer(Child), Channel.TrackB, state));
    }

    [Fact]
    public void Five_player_channels_keep_the_two_families_apart()
    {
        var state = AuthoritativeGameState.CreateNew(MatchSetup.CreateExtended5(seed: 1), GameConfig.LoadDefault());
        var parentA = state.GetPlayer(new PlayerId(0));
        var childA = state.GetPlayer(new PlayerId(1));
        var teacher = state.GetPlayer(new PlayerId(4));

        Assert.Equal([new PlayerId(1)], ChannelPolicy.GetRecipients(parentA, Channel.TrackAHome, state));
        Assert.Equal([new PlayerId(0)], ChannelPolicy.GetRecipients(childA, Channel.TrackAHome, state));
        Assert.Equal([new PlayerId(3)], ChannelPolicy.GetRecipients(childA, Channel.TrackCPeer, state));
        Assert.Equal([new PlayerId(2), new PlayerId(4)], ChannelPolicy.GetRecipients(parentA, Channel.TrackAExt, state));
        Assert.Equal([new PlayerId(4)], ChannelPolicy.GetRecipients(parentA, Channel.TrackBDual, state));
        Assert.Empty(ChannelPolicy.GetRecipients(teacher, Channel.TrackBDual, state));
        Assert.Empty(ChannelPolicy.GetRecipients(teacher, Channel.TrackAHome, state));
        Assert.Empty(ChannelPolicy.GetRecipients(parentA, Channel.TrackB, state));
    }

    private static GameAuthority CreateStartedMatch()
    {
        var authority = new GameAuthority(MatchSetup.CreateStandard3(seed: 1), GameConfig.LoadDefault());
        authority.Start();
        foreach (var player in authority.Players)
        {
            Assert.True(authority.Submit(player, new Acknowledge()).IsAccepted);
        }

        return authority;
    }

    private static GameAuthority CreateMatchAt(NodeId node)
    {
        var authority = CreateStartedMatch();
        for (var guard = 0; authority.State.Node != node && guard < 200; guard++)
        {
            // 这里只验证轨道收件人：把 SAN 顶满避免默认保守牌结算把家庭提前冻结。
            authority.State.GetChild(FamilyId.A).Child!.San = 100;
            authority.Advance(TimeSpan.FromSeconds(30));
        }

        Assert.Equal(node, authority.State.Node);
        return authority;
    }
}
