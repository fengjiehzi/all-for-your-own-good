using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Numerics;
using AFYG.GameCore.Rng;
using AFYG.GameCore.State;
using Xunit;

namespace AFYG.GameCore.Tests.Numerics;

/// <summary>docs/03 §3 数值公式的逐项对账。</summary>
public sealed class StatFormulasTests
{
    [Fact]
    public void Study_gain_follows_marginal_weights_and_efficiency()
    {
        var child = Child(san: 80, self: 55, sta: 80);

        Assert.Equal(7, StatFormulas.StudyGain(1, child));
        Assert.Equal(12, StatFormulas.StudyGain(2, child));
        Assert.Equal(15, StatFormulas.StudyGain(3, child));
        Assert.Equal(0, StatFormulas.StudyGain(0, child));
    }

    [Fact]
    public void Study_gain_applies_numb_and_aphasia_efficiency()
    {
        Assert.Equal(9, StatFormulas.StudyGain(2, Child(san: 40, self: 55, sta: 80)));
        Assert.Equal(7, StatFormulas.StudyGain(2, Child(san: 20, self: 55, sta: 80)));
        Assert.Equal(9, StatFormulas.StudyGain(2, Child(san: 20, self: 0, sta: 80)));
    }

    [Fact]
    public void Tutor_gain_diminishes_above_first_tier_and_with_low_san()
    {
        Assert.Equal(6, StatFormulas.TutorGain(6, Child(aca: 600, san: 80)));
        Assert.Equal(3, StatFormulas.TutorGain(3, Child(aca: 600, san: 80)));
        Assert.Equal(0, StatFormulas.TutorGain(0, Child(aca: 600, san: 80)));
        Assert.True(StatFormulas.TutorGain(10, Child(aca: 700, san: 20)) < StatFormulas.TutorGain(10, Child(aca: 500, san: 80)));
    }

    [Fact]
    public void Teacher_and_class_gains_follow_contract()
    {
        var child = Child(trustT: 60, san: 80);
        var teacher = Teacher(burnout: 40);

        Assert.Equal(6, StatFormulas.TeacherGain(2, child, teacher));
        Assert.Equal(0, StatFormulas.TeacherGain(0, child, teacher));
        Assert.Equal(5, StatFormulas.ClassGain(1));
        Assert.Equal(1, StatFormulas.ClassGain(0));
    }

    [Fact]
    public void Forgetting_penalty_steps_up_by_grade()
    {
        Assert.Equal(5, StatFormulas.ForgettingPenalty(NodeId.R1));
        Assert.Equal(5, StatFormulas.ForgettingPenalty(NodeId.R4));
        Assert.Equal(7, StatFormulas.ForgettingPenalty(NodeId.R5));
        Assert.Equal(7, StatFormulas.ForgettingPenalty(NodeId.R8));
        Assert.Equal(9, StatFormulas.ForgettingPenalty(NodeId.R9));
        Assert.Equal(9, StatFormulas.ForgettingPenalty(NodeId.R12));
        Assert.Equal(0, StatFormulas.ForgettingPenalty(NodeId.R0));
    }

    [Fact]
    public void Mod_base_is_rounded_and_clamped()
    {
        Assert.Equal(7, StatFormulas.ModBase(Child(san: 80, sta: 80, trauma: 0, trustP: 60, trustT: 50)));
        Assert.Equal(-37, StatFormulas.ModBase(Child(san: 20, sta: 20, trauma: 5, trustP: 20, trustT: 20)));
        Assert.Equal(-40, StatFormulas.ModBase(Child(san: 0, sta: 0, trauma: 10, trustP: 0, trustT: 0)));
        Assert.Equal(20, StatFormulas.ModBase(Child(san: 100, sta: 100, trauma: 0, trustP: 100, trustT: 100)));
    }

    [Fact]
    public void Exam_mod_uses_the_right_epsilon_window()
    {
        var stable = new CapturingRng();
        _ = StatFormulas.ExamMod(Child(san: 70, sta: 80, trauma: 2), stable);
        Assert.Equal((-4, 9), stable.LastRange);

        var normal = new CapturingRng();
        _ = StatFormulas.ExamMod(Child(san: 50, sta: 80, trauma: 3), normal);
        Assert.Equal((-10, 7), normal.LastRange);

        var fragile = new CapturingRng();
        _ = StatFormulas.ExamMod(Child(san: 30, sta: 80, trauma: 5), fragile);
        Assert.Equal((-18, 5), fragile.LastRange);
    }

    [Fact]
    public void Rank_maps_lin_siyuan_to_fourth_place_and_clamps()
    {
        var config = GameConfig.LoadDefault();
        var distribution = config.GetDistribution(NodeId.R0);

        Assert.Equal(4, StatFormulas.Rank(535, 0, distribution));
        Assert.Equal(50, StatFormulas.Rank(0, 0, distribution));
        Assert.Equal(1, StatFormulas.Rank(750, 30, distribution));
        Assert.InRange(StatFormulas.Rank(460, 0, distribution), 9, 32);
    }

    [Fact]
    public void Stamina_and_sanity_follow_round_topology()
    {
        var child = Child(san: 80, sta: 80, self: 55, trustP: 60, trustT: 50);

        Assert.Equal(68, StatFormulas.StaminaAfterRound(studyAp: 3, restAp: 0, tutorTierK: 0, child, NodeId.R1));
        Assert.Equal(94, StatFormulas.StaminaAfterRound(studyAp: 0, restAp: 1, tutorTierK: 0, child, NodeId.R9));
        Assert.Equal(63, StatFormulas.SanityAfterRound(child, studyAp: 3, restAp: 0, tutorTierK: 6, rawRelationalPressure: -10));
        Assert.Equal(66, StatFormulas.SanityAfterRound(Child(san: 80, sta: 80, self: 55, trustP: 70, trustT: 50), studyAp: 3, restAp: 0, tutorTierK: 6, rawRelationalPressure: -10));
    }

    [Fact]
    public void Self_wear_and_rest_follow_contract()
    {
        Assert.Equal(52, StatFormulas.SelfAfterRound(Child(san: 40, self: 55), restAp: 0, forcedComplianceDelta: 0));
        Assert.Equal(59, StatFormulas.SelfAfterRound(Child(san: 40, self: 55), restAp: 1, forcedComplianceDelta: 0));
        Assert.Equal(42, StatFormulas.SelfAfterRound(Child(san: 40, self: 55), restAp: 0, forcedComplianceDelta: -10));
    }

    [Fact]
    public void Fund_and_external_pressure_include_debt_rules()
    {
        var parent = Parent(fund: 40, salary: 10, ext: 40);

        Assert.Equal(38m, StatFormulas.FundAfterRound(parent, tutorK: 6, rentK: 0, overtime: false, inDebt: false, NodeId.R1));
        Assert.Equal(36m, StatFormulas.FundAfterRound(parent, tutorK: 6, rentK: 0, overtime: false, inDebt: true, NodeId.R1));
        Assert.Equal(31m, StatFormulas.FundAfterRound(parent, tutorK: 10, rentK: 5, overtime: true, inDebt: false, NodeId.R9));
        Assert.Equal(42, StatFormulas.ExternalPressureAfterRound(parent, inDebt: false, NodeId.R1));
        Assert.Equal(54, StatFormulas.ExternalPressureAfterRound(parent, inDebt: true, NodeId.R1));
    }

    [Fact]
    public void Anxiety_and_empathy_follow_rank_ext_and_debt()
    {
        var parent = Parent(anx: 40, ext: 60, emp: 35, fund: 10);

        Assert.Equal(48, StatFormulas.AnxietyAfterRound(parent, rank: 20, socialDelta: 5, reliefDelta: 0));
        Assert.Equal(53, StatFormulas.AnxietyAfterRound(Parent(anx: 40, ext: 60, fund: -3), rank: 20, socialDelta: 0, reliefDelta: 0));
        Assert.Equal(32, StatFormulas.EmpathyAfterRound(Parent(anx: 75, emp: 35), actionDelta: 0));
        Assert.Equal(40, StatFormulas.EmpathyAfterRound(parent, actionDelta: 5));
    }

    [Fact]
    public void Teacher_metrics_follow_kpi_burnout_and_ideal_rules()
    {
        Assert.Equal(61, StatFormulas.KpiAfterRound(Teacher(kpi: 55, burnout: 30), classAp: 1, protagonistRank: 4, protagonistCollapsed: false));
        Assert.Equal(45, StatFormulas.KpiAfterRound(Teacher(kpi: 55, burnout: 30), classAp: 1, protagonistRank: 4, protagonistCollapsed: true));
        Assert.Equal(39, StatFormulas.BurnoutAfterRound(Teacher(burnout: 35), lifeAp: 0, eventDelta: 0));
        Assert.Equal(30, StatFormulas.BurnoutAfterRound(Teacher(burnout: 35), lifeAp: 1, eventDelta: 0));
        Assert.Equal(52, StatFormulas.IdealAfterRound(Teacher(ideal: 55, burnout: 70), actionDelta: 0));
        Assert.Equal(60, StatFormulas.IdealAfterRound(Teacher(ideal: 55, burnout: 40), actionDelta: 5));
    }

    [Fact]
    public void Gaokao_score_is_clamped()
    {
        Assert.Equal(688, StatFormulas.GaokaoScore(new AcademicTruth { Aca = 721 }, -33));
        Assert.Equal(0, StatFormulas.GaokaoScore(new AcademicTruth { Aca = 0 }, -50));
        Assert.Equal(750, StatFormulas.GaokaoScore(new AcademicTruth { Aca = 750 }, 30));
    }

    private static ChildTruth Child(
        int aca = 460,
        int san = 80,
        int self = 55,
        int sta = 80,
        int trustP = 60,
        int trustT = 50,
        int trauma = 0) => new() {
            Academic = new AcademicTruth { Aca = aca },
            San = san,
            Self = self,
            Sta = sta,
            TrustP = trustP,
            TrustT = trustT,
            Trauma = trauma,
        };

    private static ParentTruth Parent(int fund = 40, int salary = 10, int anx = 40, int emp = 35, int ext = 40) => new() {
        FundK = fund,
        SalaryPerRoundK = salary,
        AnxP = anx,
        EmpP = emp,
        ExtP = ext,
    };

    private static TeacherTruth Teacher(int kpi = 55, int burnout = 35, int ideal = 55) => new() {
        KpiT = kpi,
        BurnoutT = burnout,
        IdealT = ideal,
        AttnT = 3,
    };

    private sealed class CapturingRng : IGameRng
    {
        public (int Min, int Max)? LastRange { get; private set; }

        public double NextDouble() => 0.5;

        public int Next(int minValueInclusive, int maxValueExclusive)
        {
            LastRange = (minValueInclusive, maxValueExclusive);
            return minValueInclusive;
        }
    }
}
