using System.Text.Json;
using AFYG.GameCore.Actions;
using AFYG.GameCore.Authority;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Endings;
using AFYG.GameCore.Projection;
using AFYG.GameCore.State;
using Xunit;

namespace AFYG.GameCore.Tests.Projection;

/// <summary>
/// 裁剪视图的零真值泄露验证（docs/08 §2.1、§5.2 Month 1 验收项）。
/// 以 docs/08 §2.2 的 R4 样例数值为夹具。
/// </summary>
public sealed class ProjectionTests
{
    private const int Seed = 1;

    private static readonly PlayerId Parent = new(0);

    private static readonly PlayerId Child = new(1);

    private static readonly PlayerId Teacher = new(2);

    [Fact]
    public void Parent_view_carries_own_truth_and_nothing_private_of_others()
    {
        var authority = CreateMatchWithSampleTruth();

        var view = Assert.IsType<ParentView>(authority.ProjectFor(Parent));
        string json = JsonSerializer.Serialize(view, GameProtocol.Json);

        Assert.Equal(NodeId.R0, view.Round);
        Assert.Equal(12m, view.SelfState.FundK);
        Assert.Equal(72, view.SelfState.AnxP);
        Assert.Equal(35, view.SelfState.EmpP);
        Assert.Equal(80, view.SelfState.ExtP);
        // D-04：EXT_P >= 80 && ANX_P >= 70 → Level 3 / Severe，权重 0.55*0.72 + 0.25*0.80 + 0.20*0.65 = 0.726 → 0.73
        Assert.Equal(3, view.SelfState.VisualStage);
        Assert.Equal(0.73d, view.SelfState.DistortionWeight);
        Assert.Equal(BiasLevel.Severe, view.BiasLevel);

        Assert.Contains("\"FUND_K\":12", json, StringComparison.Ordinal);
        Assert.Contains("\"ANX_P\":72", json, StringComparison.Ordinal);
        Assert.Contains("\"EXT_P\":80", json, StringComparison.Ordinal);
        Assert.Contains("\"distortionWeight\":0.73", json, StringComparison.Ordinal);
        Assert.DoesNotContain("sanExact", json, StringComparison.Ordinal);
        Assert.DoesNotContain("secretItems", json, StringComparison.Ordinal);
        Assert.Empty(ProjectionAudit.FindBlackboxLeaks(view));
        Assert.Empty(ProjectionAudit.FindForbiddenFieldLeaks(view));
    }

    [Fact]
    public void Child_view_shows_own_truth_and_drops_to_2_AP_when_STA_is_below_30()
    {
        var authority = CreateMatchWithSampleTruth();

        var view = Assert.IsType<ChildView>(authority.ProjectFor(Child));

        Assert.Equal(34, view.SelfState.San);
        Assert.Equal(42, view.SelfState.Self);
        Assert.Equal(24, view.SelfState.Sta);
        Assert.Equal(2, view.SelfState.MaxAp);
        Assert.Equal(3, view.SelfState.Trauma);
        Assert.Equal(2, view.SelfState.VisualStage);
        // W_C = 0.50*0.66 + 0.25*0.30 + 0.25*0.56 = 0.545 → 0.54 (MidpointRounding.ToEven)
        Assert.Equal(0.54d, view.SelfState.DistortionWeight);
        Assert.Equal(BiasLevel.Moderate, view.BiasLevel);
        Assert.Null(view.ParentObserved);
        Assert.Empty(ProjectionAudit.FindBlackboxLeaks(view));
        Assert.Empty(ProjectionAudit.FindForbiddenFieldLeaks(view));
    }

    [Fact]
    public void Teacher_view_shows_own_truth_and_no_family_ledger()
    {
        var authority = CreateMatchWithSampleTruth();
        authority.State.GetPlayer(Teacher).Teacher!.KpiT = 56;
        authority.State.GetPlayer(Teacher).Teacher!.BurnoutT = 64;
        authority.State.GetPlayer(Teacher).Teacher!.IdealT = 52;

        var view = Assert.IsType<TeacherView>(authority.ProjectFor(Teacher));
        string json = JsonSerializer.Serialize(view, GameProtocol.Json);

        Assert.Equal(56, view.SelfState.KpiT);
        Assert.Equal(64, view.SelfState.BurnoutT);
        Assert.Equal(52, view.SelfState.IdealT);
        Assert.Equal(3, view.SelfState.AttnT);
        Assert.Equal(2, view.SelfState.VisualStage);
        // W_T = 0.65*0.64 + 0.35*0.48 = 0.584 → 0.58
        Assert.Equal(0.58d, view.SelfState.DistortionWeight);
        Assert.Contains("\"KPI_T\":56", json, StringComparison.Ordinal);
        Assert.Empty(ProjectionAudit.FindBlackboxLeaks(view));
        Assert.Empty(ProjectionAudit.FindForbiddenFieldLeaks(view));
    }

    [Fact]
    public void Lock_signals_carry_only_seat_identity_and_isLocked()
    {
        var authority = CreateStartedMatch();
        AcknowledgeAll(authority);
        Step(authority);
        Step(authority);

        var result = authority.Submit(Parent, new LockActions([new ActionSlotEntry("ACT-P01", CardPlacement.Hidden, 1)]));
        Assert.True(result.IsAccepted);

        var childView = Assert.IsType<ChildView>(authority.ProjectFor(Child));
        Assert.Equal(TurnPhase.SecretAction, authority.State.Phase);
        Assert.NotNull(childView.LockSignals);

        var signal = Assert.Single(childView.LockSignals!, static entry => entry.Role == Role.Parent);
        string json = JsonSerializer.Serialize(signal, GameProtocol.Json);
        Assert.Equal("{\"role\":\"Parent\",\"isLocked\":true,\"playerId\":0}", json);
        Assert.DoesNotContain("family", json, StringComparison.Ordinal);
    }

    [Fact]
    public void Extended5_lock_signals_include_playerId_and_family_without_slot_leaks()
    {
        var authority = new GameAuthority(MatchSetup.CreateExtended5(Seed));
        authority.Start();
        AcknowledgeAll(authority);
        Step(authority);
        Step(authority);

        var parentB = authority.State.Players.Values.Single(static p => p.Role == Role.Parent && p.Family == FamilyId.B).Id;
        var teacher = authority.State.Players.Values.Single(static p => p.Role == Role.Teacher).Id;
        Assert.True(authority.Submit(parentB, new LockActions([new ActionSlotEntry("ACT-P01", CardPlacement.Hidden, 1)])).IsAccepted);

        var teacherView = Assert.IsType<TeacherView>(authority.ProjectFor(teacher));
        var signal = Assert.Single(teacherView.LockSignals!, entry => entry.PlayerId == parentB.Value);
        string json = JsonSerializer.Serialize(signal, GameProtocol.Json);

        Assert.Equal(Role.Parent, signal.Role);
        Assert.True(signal.IsLocked);
        Assert.Equal("B", signal.Family);
        Assert.Contains("\"family\":\"B\"", json, StringComparison.Ordinal);
        Assert.DoesNotContain("ACT-P01", json, StringComparison.Ordinal);
    }

    [Fact]
    public void Every_role_view_passes_the_blackbox_audit_through_a_whole_match()
    {
        var authority = CreateStartedMatch();
        AcknowledgeAll(authority);

        for (var step = 0; step < Timeline.RoundCount * PhaseRules.PhaseCount; step++)
        {
            Step(authority);
            foreach (var player in authority.Players)
            {
                var view = authority.ProjectFor(player);
                Assert.Empty(ProjectionAudit.FindBlackboxLeaks(view));
                Assert.Empty(ProjectionAudit.FindForbiddenFieldLeaks(view));
            }
        }

        Assert.Equal(NodeId.R13, authority.State.Node);
    }

    [Theory]
    [InlineData(40, 35, 40, BiasLevel.Light, 0)]
    [InlineData(45, 35, 40, BiasLevel.Light, 1)]
    [InlineData(40, 24, 40, BiasLevel.Light, 1)]
    [InlineData(40, 35, 60, BiasLevel.Light, 1)]
    [InlineData(45, 24, 40, BiasLevel.Moderate, 2)]
    [InlineData(60, 35, 40, BiasLevel.Moderate, 2)]
    [InlineData(70, 35, 80, BiasLevel.Severe, 3)]
    [InlineData(40, 15, 40, BiasLevel.Severe, 3)]
    [InlineData(80, 50, 40, BiasLevel.Severe, 3)]
    public void Parent_filter_and_visual_stage_are_strictly_self_contained_with_no_dead_zone(
        int anxP, int empP, int extP, BiasLevel expectedLevel, int expectedStage)
    {
        var authority = CreateStartedMatch();
        var parent = authority.State.GetPlayer(Parent).Parent!;
        parent.AnxP = anxP;
        parent.EmpP = empP;
        parent.ExtP = extP;

        var view = authority.ProjectFor(Parent);

        Assert.Equal(expectedLevel, view.BiasLevel);
        Assert.Equal(expectedStage, ((ParentView)view).SelfState.VisualStage);
    }

    [Fact]
    public void Parent_filter_has_zero_side_channel_from_child_TRUST_P_or_SAN()
    {
        var authority = CreateStartedMatch();
        var parent = authority.State.GetPlayer(Parent).Parent!;
        parent.AnxP = 30;
        parent.EmpP = 50;
        parent.ExtP = 30;

        // 即使孩子 TRUST_P 与 SAN 均跌至谷底，家长端视觉异化与滤镜也不得泄露变化
        var child = authority.State.GetChild(FamilyId.A).Child!;
        child.TrustP = 0;
        child.San = 0;

        var view = Assert.IsType<ParentView>(authority.ProjectFor(Parent));
        Assert.Equal(BiasLevel.Light, view.BiasLevel);
        Assert.Equal(0, view.SelfState.VisualStage);
    }

    [Theory]
    [InlineData(80, 60, 50, 0, BiasLevel.Light, 0)]
    [InlineData(64, 60, 50, 0, BiasLevel.Light, 1)]
    [InlineData(80, 54, 50, 0, BiasLevel.Light, 1)]
    [InlineData(80, 60, 44, 0, BiasLevel.Light, 1)]
    [InlineData(80, 60, 50, 2, BiasLevel.Light, 1)]
    [InlineData(49, 60, 60, 0, BiasLevel.Moderate, 2)]
    [InlineData(80, 44, 60, 0, BiasLevel.Moderate, 2)]
    [InlineData(80, 60, 39, 0, BiasLevel.Moderate, 2)]
    [InlineData(24, 60, 60, 0, BiasLevel.Severe, 3)]
    [InlineData(80, 29, 60, 0, BiasLevel.Severe, 3)]
    public void Child_filter_and_visual_stage_follow_four_levels(
        int san, int trustP, int trustT, int trauma, BiasLevel expectedLevel, int expectedStage)
    {
        var authority = CreateStartedMatch();
        var child = authority.State.GetChild(FamilyId.A).Child!;
        child.San = san;
        child.TrustP = trustP;
        child.TrustT = trustT;
        child.Trauma = trauma;

        var view = authority.ProjectFor(Child);

        Assert.Equal(expectedLevel, view.BiasLevel);
        Assert.Equal(expectedStage, ((ChildView)view).SelfState.VisualStage);
    }

    [Theory]
    [InlineData(35, 55, BiasLevel.Light, 0)]
    [InlineData(45, 55, BiasLevel.Light, 1)]
    [InlineData(35, 39, BiasLevel.Light, 1)]
    [InlineData(60, 55, BiasLevel.Moderate, 2)]
    [InlineData(80, 55, BiasLevel.Severe, 3)]
    [InlineData(10, 25, BiasLevel.Severe, 3)]
    [InlineData(10, 24, BiasLevel.Severe, 3)]
    public void Teacher_filter_and_visual_stage_follow_four_levels_with_IDEAL_T_le_25(
        int burnoutT, int idealT, BiasLevel expectedLevel, int expectedStage)
    {
        var authority = CreateStartedMatch();
        authority.State.GetPlayer(Teacher).Teacher!.BurnoutT = burnoutT;
        authority.State.GetPlayer(Teacher).Teacher!.IdealT = idealT;

        var view = authority.ProjectFor(Teacher);

        Assert.Equal(expectedLevel, view.BiasLevel);
        Assert.Equal(expectedStage, ((TeacherView)view).SelfState.VisualStage);
    }

    [Fact]
    public void ProjectionAudit_catches_case_and_protocol_alias_variants()
    {
        // 孩子视角：FUND_K / fundK / extP / EXT_P_detail / kpiT 均应命中黑箱指标泄露
        const string childLeakJson = """{"selfState":{"SAN":50},"leak":{"FUND_K":12,"extP":80,"kpiT":55}}""";
        var childBlackboxLeaks = ProjectionAudit.FindBlackboxLeaks(Role.Child, childLeakJson);
        Assert.Contains(StatCode.FUND, childBlackboxLeaks);
        Assert.Contains(StatCode.EXT_P, childBlackboxLeaks);
        Assert.Contains(StatCode.KPI_T, childBlackboxLeaks);

        // 家长视角：sanExact / secretItems / secretDrawer / burnoutT 均应被全面审计拦截
        const string parentLeakJson = """{"selfState":{"FUND_K":40},"childObserved":{"sanExact":34,"secretItems":["Nokia"],"ACA_Range":"515~540"},"teacher":{"burnoutT":70}}""";
        Assert.Contains(StatCode.BURNOUT_T, ProjectionAudit.FindBlackboxLeaks(Role.Parent, parentLeakJson));
        var parentForbidden = ProjectionAudit.FindForbiddenFieldLeaks(Role.Parent, parentLeakJson);
        Assert.Contains("sanExact", parentForbidden);
        Assert.Contains("secretItems", parentForbidden);
        Assert.Contains("burnoutT", parentForbidden);
        Assert.DoesNotContain("FUND_K", parentForbidden);
        Assert.DoesNotContain("ACA_Range", parentForbidden);

        // 老师视角：fundK / selfExact / traumaExact 均应命中
        const string teacherLeakJson = """{"selfState":{"KPI_T":60},"leak":{"fundK":10,"selfExact":40,"traumaExact":3}}""";
        var teacherBlackboxLeaks = ProjectionAudit.FindBlackboxLeaks(Role.Teacher, teacherLeakJson);
        Assert.Contains(StatCode.FUND, teacherBlackboxLeaks);
        Assert.Contains(StatCode.SELF, teacherBlackboxLeaks);
        Assert.Contains(StatCode.TRAUMA, teacherBlackboxLeaks);
    }

    [Fact]
    public void Extended_projected_view_fields_serialize_with_contract_names()
    {
        var childView = new ChildView {
            Round = NodeId.R4,
            Phase = "Aftermath",
            SelfState = new ChildSelfState {
                San = 34,
                Self = 42,
                Sta = 24,
                MaxAp = 2,
                TrustP = 44,
                TrustT = 48,
                Trauma = 3,
                AcaRange = "515~540",
                Rank = 18,
                AcaFeelTag = "压轴题卡壳",
                VisualStage = 2,
                DistortionWeight = 0.54,
            },
            TeacherObserved = new TeacherObservedByChild { AttentionFeelTag = "课堂点名两次" },
            TopFiveBoard = [new TopFiveBoardEntry { Name = "林思远", Rank = 4, AcaRange = "585~600" }],
        };

        string childJson = JsonSerializer.Serialize<ProjectedView>(childView, GameProtocol.Json);
        Assert.Contains("\"ACA_Range\":\"515~540\"", childJson, StringComparison.Ordinal);
        Assert.Contains("\"RANK\":18", childJson, StringComparison.Ordinal);
        Assert.Contains("\"teacherObserved\"", childJson, StringComparison.Ordinal);
        Assert.Contains("\"topFiveBoard\"", childJson, StringComparison.Ordinal);
        Assert.Empty(ProjectionAudit.FindForbiddenFieldLeaks(childView));

        var teacherView = new TeacherView {
            Round = NodeId.R13,
            Phase = "Epilogue_Settlement",
            ClassRoster = new ClassRosterView {
                LinSiyuan = new RosterEntry { Aca = 592, Rank = 4 },
                Protagonist = new ProtagonistRosterEntry { Aca = 528, Rank = 18, Trend = -4, TeacherFilterTag = "近期走神" },
            },
            EpilogueSettlement = new EndingVerdict(
                NodeId.R13,
                "Epilogue_Settlement",
                688,
                new EndingVerdicts(false, true, ParentWinTrack.P1_PrestigeScore, true),
                WinCombination.Comb6_ParentTeacher,
                EndingSpectrum.A,
                EndingId.END_6A,
                TruthTimelineUnlocked: false),
        };

        string teacherJson = JsonSerializer.Serialize<ProjectedView>(teacherView, GameProtocol.Json);
        Assert.Contains("\"trend\":-4", teacherJson, StringComparison.Ordinal);
        Assert.Contains("\"epilogueSettlement\"", teacherJson, StringComparison.Ordinal);
        Assert.Contains("\"truthTimelineUnlocked\":false", teacherJson, StringComparison.Ordinal);
        Assert.Empty(ProjectionAudit.FindForbiddenFieldLeaks(teacherView));
    }

    [Fact]
    public void Available_action_points_drop_from_3_to_2_at_STA_30()
    {
        Assert.Equal(3, StateProjection.AvailableActionPoints(new ChildTruth { Academic = new AcademicTruth(), Sta = 30 }));
        Assert.Equal(2, StateProjection.AvailableActionPoints(new ChildTruth { Academic = new AcademicTruth(), Sta = 29 }));
    }

    private static GameAuthority CreateStartedMatch()
    {
        var authority = new GameAuthority(MatchSetup.CreateStandard3(Seed));
        authority.Start();
        return authority;
    }

    // docs/08 §2.2 的 R4 样例真值
    private static GameAuthority CreateMatchWithSampleTruth()
    {
        var authority = CreateStartedMatch();
        var child = authority.State.GetChild(FamilyId.A).Child!;
        child.Academic.Aca = 528;
        child.San = 34;
        child.Self = 42;
        child.Sta = 24;
        child.TrustP = 44;
        child.TrustT = 48;
        child.Trauma = 3;

        var parent = authority.State.GetPlayer(Parent).Parent!;
        parent.FundK = 12;
        parent.AnxP = 72;
        parent.EmpP = 35;
        parent.ExtP = 80;

        return authority;
    }

    private static void AcknowledgeAll(GameAuthority authority)
    {
        foreach (var player in authority.Players)
        {
            Assert.True(authority.Submit(player, new Acknowledge()).IsAccepted);
        }
    }

    // 越过当前阶段截止：每次调用恰好结束一个阶段
    private static void Step(GameAuthority authority) => authority.Advance(TimeSpan.FromHours(1));
}
