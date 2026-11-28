using AFYG.GameCore.Communication;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.State;
using Xunit;

namespace AFYG.GameCore.Tests.Communication;

/// <summary>轨道收发权限（docs/04 §3、docs/08 §4.3）。</summary>
public sealed class ChannelPolicyTests
{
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
}
