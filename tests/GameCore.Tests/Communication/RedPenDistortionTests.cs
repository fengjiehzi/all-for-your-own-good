using AFYG.GameCore.Communication;
using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Projection;
using AFYG.GameCore.State;
using Xunit;

namespace AFYG.GameCore.Tests.Communication;

/// <summary>话术失真转译的三级判定（docs/04 §4.3）。</summary>
public sealed class RedPenDistortionTests
{
    private static readonly PlayerId Parent = new(0);

    private static readonly PlayerId Child = new(1);

    private static readonly PlayerId Teacher = new(2);

    private static readonly FilterEngine Filter = new();

    [Fact]
    public void A_healthy_receiver_reads_the_original_line()
    {
        var state = CreateState();

        Assert.Equal(DistortionGrade.None, Evaluate(state, Parent, Child));
    }

    [Fact]
    public void A_moderately_distorted_receiver_gets_the_red_pen()
    {
        var state = CreateState();
        state.GetPlayer(Child).Child!.San = 40;

        Assert.Equal(DistortionGrade.RedPen, Evaluate(state, Parent, Child));
    }

    [Fact]
    public void A_severely_distorted_receiver_gets_the_correction_fluid()
    {
        var state = CreateState();
        state.GetPlayer(Child).Child!.San = 20;

        Assert.Equal(DistortionGrade.CorrectionFluid, Evaluate(state, Parent, Child));
    }

    [Fact]
    public void An_anxious_sender_distorts_only_when_trust_is_low()
    {
        var state = CreateState();
        state.GetPlayer(Parent).Parent!.AnxP = 65;

        Assert.Equal(DistortionGrade.None, Evaluate(state, Parent, Teacher));

        state.GetPlayer(Child).Child!.TrustP = 40;

        Assert.Equal(DistortionGrade.RedPen, Evaluate(state, Parent, Teacher));
    }

    [Fact]
    public void Filter_piercing_suspends_the_distortion()
    {
        var state = CreateState();
        state.GetPlayer(Child).Child!.San = 20;

        Assert.Equal(DistortionGrade.None, RedPenDistortion.Evaluate(
            state.GetPlayer(Parent),
            state.GetPlayer(Child),
            state,
            Filter,
            filterPiercingActive: true));
    }

    private static DistortionGrade Evaluate(AuthoritativeGameState state, PlayerId sender, PlayerId receiver) =>
        RedPenDistortion.Evaluate(state.GetPlayer(sender), state.GetPlayer(receiver), state, Filter, filterPiercingActive: false);

    private static AuthoritativeGameState CreateState() =>
        AuthoritativeGameState.CreateNew(MatchSetup.CreateStandard3(seed: 1), GameConfig.LoadDefault());
}
