using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Rng;
using AFYG.GameCore.State;

namespace AFYG.GameCore.Numerics;

/// <summary>
/// 指标公式（docs/03 §3.1–§3.5）。全部在权威端执行，客户端永不计算。
/// 实现规范（docs/03 §3 开头）：所有数值在阶段 4–5 按严格顺序执行 <c>round()</c> 取整与 <c>clamp(x, min, max)</c> 区间钳位。
/// 骨架：尚未实现。
/// </summary>
public static class StatFormulas
{
    /// <summary>ΔACA_study：自主学习产出，含过劳边际递减 w(1)=1.00 / w(2)=0.75 / w(3)=0.45。</summary>
    public static int StudyGain(int studyAp, ChildTruth child) => throw new NotImplementedException();

    /// <summary>ΔACA_tutor：补习档位 C_tutor ∈ {0K, 3K, 6K, 10K} 的资金转化率，一本线以上边际递减。</summary>
    public static int TutorGain(decimal tutorTierK, ChildTruth child) => throw new NotImplementedException();

    /// <summary>ΔACA_teacher：老师 t_focus_ap 倾斜系数，受 TRUST_T 加成、受 BURNOUT_T 削减。</summary>
    public static int TeacherGain(int focusAp, ChildTruth child, TeacherTruth teacher) => throw new NotImplementedException();

    /// <summary>ΔACA_class：t_class_ap ≥ 1 得 +5，否则全班放羊得 +1。</summary>
    public static int ClassGain(int classAp) => throw new NotImplementedException();

    /// <summary>学段难度跃迁遗忘扣减：高一 5、高二 7、高三 9。</summary>
    public static int ForgettingPenalty(NodeId node) => throw new NotImplementedException();

    /// <summary>MOD_base：由 SAN、STA、TRAUMA 与双信任决定，钳位到 [-40, +20]。</summary>
    public static int ModBase(ChildTruth child) => throw new NotImplementedException();

    /// <summary>MOD = clamp(MOD_base + ε_exam, -50, +30)。ε_exam 的区间由心理稳态决定，必须用权威种子随机源。</summary>
    public static int ExamMod(ChildTruth child, IGameRng rng) => throw new NotImplementedException();

    /// <summary>Score_gaokao = clamp(ACA_12 + MOD_13, 0, 750)。</summary>
    public static int GaokaoScore(AcademicTruth academic, int mod13) => throw new NotImplementedException();

    /// <summary>RANK = clamp(round(1 + 49·(1 − Φ(z))), 1, 50)，其中 z = (ACA + 0.5·MOD − μ_class) / σ_class。</summary>
    public static int Rank(int aca, int mod, ClassDistributionRow distribution) => throw new NotImplementedException();

    /// <summary>STA_t：基础睡眠恢复 − 学习消耗 − 补课消耗 + 休息恢复。</summary>
    public static int StaminaAfterRound(int studyAp, int restAp, decimal tutorTierK, ChildTruth child, NodeId node) => throw new NotImplementedException();

    /// <summary>SAN_t：学业负荷损耗 + 休息恢复 + 关系压迫（高信任减免 30%）。</summary>
    public static int SanityAfterRound(ChildTruth child, int studyAp, int restAp, decimal tutorTierK, decimal rawRelationalPressure) => throw new NotImplementedException();

    /// <summary>SELF_t：自主/休息恢复 + 麻木惯性磨损（SAN &lt; 50 且 rest_ap = 0 时 −3）。</summary>
    public static int SelfAfterRound(ChildTruth child, int restAp, decimal forcedComplianceDelta) => throw new NotImplementedException();

    /// <summary>FUND_t：工资 + 加班 − 刚性支出（高一 −6K / 高二 −7K / 高三 −8K）− 补课 − 租房 − 债务利息。</summary>
    public static decimal FundAfterRound(ParentTruth parent, decimal tutorK, decimal rentK, bool overtime, bool inDebt, NodeId node) => throw new NotImplementedException();

    /// <summary>EXT_P_t：年龄自然增长（高一高二 +2、高三 +3）+ 债务冲击 +12。</summary>
    public static int ExternalPressureAfterRound(ParentTruth parent, bool inDebt, NodeId node) => throw new NotImplementedException();

    /// <summary>ANX_P_t：排名落后与 EXT_P 溢出部分的转化，叠加社交刺激与主动卸压。</summary>
    public static int AnxietyAfterRound(ParentTruth parent, int rank, decimal socialDelta, decimal reliefDelta) => throw new NotImplementedException();

    /// <summary>EMP_P_t：高焦虑钝化（ANX_P ≥ 75 时 −3）+ 行动/事件变化。</summary>
    public static int EmpathyAfterRound(ParentTruth parent, decimal actionDelta) => throw new NotImplementedException();

    /// <summary>KPI_T_t：全班大盘 Δ_class + 重点目标生排位 Δ_perf + 严重倦怠拖累。</summary>
    public static int KpiAfterRound(TeacherTruth teacher, int classAp, int protagonistRank, bool protagonistCollapsed) => throw new NotImplementedException();

    /// <summary>BURNOUT_T_t：未留个人生活点数 +4，投入 1 AP 休整 −5。</summary>
    public static int BurnoutAfterRound(TeacherTruth teacher, int lifeAp, decimal eventDelta) => throw new NotImplementedException();

    /// <summary>IDEAL_T_t：BURNOUT_T ≥ 70 时每回合 −3，主动护航时 +2 ~ +6。</summary>
    public static int IdealAfterRound(TeacherTruth teacher, decimal actionDelta) => throw new NotImplementedException();
}
