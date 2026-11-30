using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Rng;
using AFYG.GameCore.State;

namespace AFYG.GameCore.Numerics;

/// <summary>
/// 指标公式（docs/03 §3.1–§3.5）。全部在权威端执行，客户端永不计算。
/// 所有 <c>round()</c> 统一使用银行家舍入（<see cref="MidpointRounding.ToEven"/>），
/// 并在每步计算末尾执行区间钳位。
/// </summary>
public static class StatFormulas
{
    private static readonly decimal[] _studyWeights = [0m, 1.00m, 1.75m, 2.20m];

    /// <summary>ΔACA_study：自主学习产出，含过劳边际递减 w(1)=1.00 / w(2)=0.75 / w(3)=0.45。</summary>
    public static int StudyGain(int studyAp, ChildTruth child)
    {
        ArgumentNullException.ThrowIfNull(child);

        var k = Math.Clamp(studyAp, 0, 3);
        var weight = _studyWeights[k];
        var muRaw = Math.Clamp(0.45m + (0.35m * child.Sta / 100m) + (0.25m * child.San / 100m), 0.35m, 1.05m);
        var rhoSan = child.Self == 0
            ? 0.90m
            : child.San < Rules.Child.SanAphasiaBelow
                ? 0.65m
                : child.San < Rules.Child.SanNumbBelow
                    ? 0.85m
                    : 1.00m;

        return Round(7.5m * weight * muRaw * rhoSan);
    }

    /// <summary>ΔACA_tutor：补习档位 C_tutor ∈ {0K, 3K, 6K, 10K} 的资金转化率，一本线以上边际递减。</summary>
    public static int TutorGain(decimal tutorTierK, ChildTruth child)
    {
        ArgumentNullException.ThrowIfNull(child);

        var baseGain = tutorTierK switch {
            0m => 0m,
            3m => 4m,
            6m => 7m,
            10m => 10m,
            _ => throw new ArgumentOutOfRangeException(nameof(tutorTierK), tutorTierK, "补习档位只能是 0K / 3K / 6K / 10K。"),
        };

        var beyondFirstTier = Math.Max(0m, (child.Academic.Aca - Rules.ScoreLines.FirstTier) / 190m);
        var diminishing = 1m - (0.35m * beyondFirstTier);
        var rhoTutor = child.Self == 0 ? 0.75m : 0.60m + (0.40m * child.San / 100m);
        return Round(baseGain * diminishing * rhoTutor);
    }

    /// <summary>ΔACA_teacher：老师 t_focus_ap 倾斜系数，受 TRUST_T 加成、受 BURNOUT_T 削减。</summary>
    public static int TeacherGain(int focusAp, ChildTruth child, TeacherTruth teacher)
    {
        ArgumentNullException.ThrowIfNull(child);
        ArgumentNullException.ThrowIfNull(teacher);

        if (focusAp <= 0)
        {
            return 0;
        }

        var trustFactor = 0.5m + (0.5m * child.TrustT / 100m);
        var burnoutFactor = 1m - (0.3m * teacher.BurnoutT / 100m);
        return Round(focusAp * 4.5m * trustFactor * burnoutFactor);
    }

    /// <summary>ΔACA_class：t_class_ap ≥ 1 得 +5，否则全班放羊得 +1。</summary>
    public static int ClassGain(int classAp) => classAp >= 1 ? 5 : 1;

    /// <summary>学段难度跃迁遗忘扣减：高一 5、高二 7、高三 9。</summary>
    public static int ForgettingPenalty(NodeId node) => node switch {
        >= NodeId.R9 and <= NodeId.R12 => 9,
        >= NodeId.R5 and <= NodeId.R8 => 7,
        >= NodeId.R1 and <= NodeId.R4 => 5,
        _ => 0,
    };

    /// <summary>MOD_base：由 SAN、STA、TRAUMA 与双信任决定，钳位到 [-40, +20]。</summary>
    public static int ModBase(ChildTruth child)
    {
        ArgumentNullException.ThrowIfNull(child);

        var raw = (0.25m * (child.San - 65))
            + (0.15m * (child.Sta - 60))
            - (2.5m * child.Trauma)
            + (0.10m * (child.TrustP + child.TrustT - 110));
        return Math.Clamp(Round(raw), -40, 20);
    }

    /// <summary>MOD = clamp(MOD_base + ε_exam, -50, +30)。ε_exam 的区间由心理稳态决定，必须用权威种子随机源。</summary>
    public static int ExamMod(ChildTruth child, IGameRng rng)
    {
        ArgumentNullException.ThrowIfNull(child);
        ArgumentNullException.ThrowIfNull(rng);

        var (min, max) = child switch {
            { San: >= 60, Trauma: <= 2 } => (-4, 8), { San: < 35 } or { Trauma: >= 5 } => (-18, 4),
            _ => (-10, 6),
        };

        var epsilon = rng.Next(min, max + 1);
        return Math.Clamp(ModBase(child) + epsilon, -50, 30);
    }

    /// <summary>Score_gaokao = clamp(ACA_12 + MOD_13, 0, 750)。</summary>
    public static int GaokaoScore(AcademicTruth academic, int mod13)
    {
        ArgumentNullException.ThrowIfNull(academic);
        return Math.Clamp(academic.Aca + mod13, 0, 750);
    }

    /// <summary>RANK = clamp(round(1 + 49·(1 − Φ(z))), 1, 50)，其中 z = (ACA + 0.5·MOD − μ_class) / σ_class。</summary>
    public static int Rank(int aca, int mod, ClassDistributionRow distribution)
    {
        ArgumentNullException.ThrowIfNull(distribution);

        if (aca <= 0)
        {
            return 50;
        }

        var effective = aca + (0.5 * mod);
        var z = (effective - distribution.Mean) / distribution.StdDev;
        var rank = 1m + (49m * (1m - NormalCdf(z)));
        return Math.Clamp(Round(rank), 1, 50);
    }

    /// <summary>STA_t：基础睡眠恢复 − 学习消耗 − 补课消耗 + 休息恢复。</summary>
    public static int StaminaAfterRound(int studyAp, int restAp, decimal tutorTierK, ChildTruth child, NodeId node)
    {
        ArgumentNullException.ThrowIfNull(child);

        var baseRecovery = node >= NodeId.R9 ? 4 : 6;
        var tutorCost = TutorStaminaCost(tutorTierK);
        var value = child.Sta + baseRecovery - (6 * studyAp) - tutorCost + (10 * restAp);
        return Math.Clamp(value, 0, 100);
    }

    /// <summary>SAN_t：学业负荷损耗 + 休息恢复 + 关系压迫（高信任减免 30%）。</summary>
    public static int SanityAfterRound(ChildTruth child, int studyAp, int restAp, decimal tutorTierK, decimal rawRelationalPressure)
    {
        ArgumentNullException.ThrowIfNull(child);

        var studyLoad = StudySanityLoad(studyAp);
        var tutorLoad = TutorSanityLoad(tutorTierK);
        var exhaustedLoad = child.Sta < Rules.ActionPoints.ChildExhaustedBelow && studyAp >= 2 ? -5 : 0;
        var raw = studyLoad + tutorLoad + exhaustedLoad;
        var studyLoss = child.Self == 0 ? Round(0.5m * raw) : raw;

        var relational = rawRelationalPressure < 0
            && (child.TrustP >= Rules.Child.TrustHighAt || child.TrustT >= Rules.Child.TrustHighAt)
                ? Round(0.7m * rawRelationalPressure)
                : rawRelationalPressure;

        var value = child.San + studyLoss + (5 * restAp) + Round(relational);
        return Math.Clamp(value, 0, 100);
    }

    /// <summary>SELF_t：自主/休息恢复 + 麻木惯性磨损（SAN &lt; 50 且 rest_ap = 0 时 −3）。</summary>
    public static int SelfAfterRound(ChildTruth child, int restAp, decimal forcedComplianceDelta)
    {
        ArgumentNullException.ThrowIfNull(child);

        var numb = child.San < Rules.Child.SanNumbBelow && restAp == 0 ? -3 : 0;
        var value = child.Self + (4 * restAp) + numb + Round(forcedComplianceDelta);
        return Math.Clamp(value, 0, 100);
    }

    /// <summary>FUND_t：工资 + 加班 − 刚性支出（高一 −6K / 高二 −7K / 高三 −8K）− 补课 − 租房 − 债务利息。</summary>
    public static decimal FundAfterRound(ParentTruth parent, decimal tutorK, decimal rentK, bool overtime, bool inDebt, NodeId node)
    {
        ArgumentNullException.ThrowIfNull(parent);

        var fixedCost = node switch {
            >= NodeId.R9 and <= NodeId.R12 => 8m,
            >= NodeId.R5 and <= NodeId.R8 => 7m,
            _ => 6m,
        };
        var overtimeIncome = overtime ? 4m : 0m;
        var debtInterest = inDebt ? 2m : 0m;
        return parent.FundK + parent.SalaryPerRoundK + overtimeIncome - fixedCost - tutorK - rentK - debtInterest;
    }

    /// <summary>EXT_P_t：年龄自然增长（高一高二 +2、高三 +3）+ 债务冲击 +12。</summary>
    public static int ExternalPressureAfterRound(ParentTruth parent, bool inDebt, NodeId node)
    {
        ArgumentNullException.ThrowIfNull(parent);

        var growth = node switch {
            >= NodeId.R9 and <= NodeId.R12 => 3,
            >= NodeId.R1 and <= NodeId.R8 => 2,
            _ => 0,
        };
        var debt = inDebt ? 12 : 0;
        return Math.Clamp(parent.ExtP + growth + debt, 0, 100);
    }

    /// <summary>ANX_P_t：排名落后与 EXT_P 溢出部分的转化，叠加社交刺激与主动卸压。</summary>
    public static int AnxietyAfterRound(ParentTruth parent, int rank, decimal socialDelta, decimal reliefDelta)
    {
        ArgumentNullException.ThrowIfNull(parent);

        var rankPenalty = Round(0.25m * Math.Max(0, rank - Rules.WinConditions.RankAnxTriggerAbove));
        var extPenalty = Round(0.15m * Math.Max(0, parent.ExtP - Rules.Parent.ExtConvertAbove));
        var debtAnxiety = parent.FundK < Rules.Parent.FundDebtBelow ? 10 : 0;
        var value = parent.AnxP + rankPenalty + extPenalty + debtAnxiety + Round(socialDelta) + Round(reliefDelta);
        return Math.Clamp(value, 0, 100);
    }

    /// <summary>EMP_P_t：高焦虑钝化（ANX_P ≥ 75 时 −3）+ 行动/事件变化。</summary>
    public static int EmpathyAfterRound(ParentTruth parent, decimal actionDelta)
    {
        ArgumentNullException.ThrowIfNull(parent);

        var numb = parent.AnxP >= Rules.Parent.AnxNumbEmpAt ? -3 : 0;
        var value = parent.EmpP + numb + Round(actionDelta);
        return Math.Clamp(value, 0, 100);
    }

    /// <summary>KPI_T_t：全班大盘 Δ_class + 重点目标生排位 Δ_perf + 严重倦怠拖累。</summary>
    public static int KpiAfterRound(TeacherTruth teacher, int classAp, int protagonistRank, bool protagonistCollapsed)
    {
        ArgumentNullException.ThrowIfNull(teacher);

        var classDelta = classAp >= Rules.ActionPoints.TeacherClassReserve ? 2 : -6;
        var perf = protagonistCollapsed
            ? -12
            : protagonistRank switch {
                <= 0 => 0,
                <= 5 => 4,
                <= 12 => 2,
                <= 25 => 0,
                _ => -3,
            };
        var burnoutDrag = teacher.BurnoutT >= Rules.Teacher.BurnoutDragKpiAt ? -2 : 0;
        return Math.Clamp(teacher.KpiT + classDelta + perf + burnoutDrag, 0, 100);
    }

    /// <summary>BURNOUT_T_t：未留个人生活点数 +4，投入 1 AP 休整 −5。</summary>
    public static int BurnoutAfterRound(TeacherTruth teacher, int lifeAp, decimal eventDelta)
    {
        ArgumentNullException.ThrowIfNull(teacher);

        var life = lifeAp <= 0 ? 4 : -5;
        var value = teacher.BurnoutT + life + Round(eventDelta);
        return Math.Clamp(value, 0, 100);
    }

    /// <summary>IDEAL_T_t：BURNOUT_T ≥ 70 时每回合 −3，主动护航时 +2 ~ +6。</summary>
    public static int IdealAfterRound(TeacherTruth teacher, decimal actionDelta)
    {
        ArgumentNullException.ThrowIfNull(teacher);

        var burn = teacher.BurnoutT >= Rules.Teacher.BurnoutErodeIdealAt ? -3 : 0;
        var value = teacher.IdealT + burn + Round(actionDelta);
        return Math.Clamp(value, 0, 100);
    }

    private static int TutorStaminaCost(decimal tutorTierK) => tutorTierK switch {
        0m => 0,
        3m => 2,
        6m => 4,
        10m => 6,
        _ => throw new ArgumentOutOfRangeException(nameof(tutorTierK), tutorTierK, "补习档位只能是 0K / 3K / 6K / 10K。"),
    };

    private static int StudySanityLoad(int studyAp) => Math.Clamp(studyAp, 0, 3) switch {
        0 or 1 => 0,
        2 => -2,
        _ => -4,
    };

    private static int TutorSanityLoad(decimal tutorTierK) => tutorTierK switch {
        0m => 0,
        3m => -1,
        6m => -3,
        10m => -5,
        _ => throw new ArgumentOutOfRangeException(nameof(tutorTierK), tutorTierK, "补习档位只能是 0K / 3K / 6K / 10K。"),
    };

    private static int Round(decimal value) => (int)Math.Round(value, MidpointRounding.ToEven);

    // Abramowitz–Stegun 7.1.26，绝对误差 < 7.5e-8；不依赖平台数学库实现，保证跨端确定性。
    private static decimal NormalCdf(double z)
    {
        var absolute = Math.Abs(z);
        var t = 1d / (1d + (0.2316419 * absolute));
        var density = 0.3989422804014327 * Math.Exp(-0.5 * absolute * absolute);
        var tail = density * t * (0.319381530
            + (t * (-0.356563782
            + (t * (1.781477937
            + (t * (-1.821255978
            + (t * 1.330274429))))))));
        var cdf = z >= 0 ? 1d - tail : tail;
        return (decimal)cdf;
    }
}
