namespace AFYG.GameCore.Contracts;

/// <summary>
/// 硬性阈值（README §4.3、docs/02 §2.2）。这里只放「契约级」阈值；
/// 公式内部的系数与分项常量随公式一起定义在 <c>Numerics</c>，避免两处各写一套。
/// </summary>
public static class Rules
{
    /// <summary>高考投档批次线（分）。</summary>
    public static class ScoreLines
    {
        /// <summary>一本线。</summary>
        public const int FirstTier = 560;

        /// <summary>985 线。</summary>
        public const int C985 = 635;

        /// <summary>清北线。</summary>
        public const int Top2 = 685;
    }

    /// <summary>行动力规则。</summary>
    public static class ActionPoints
    {
        /// <summary>三方基础 3 AP/回合。</summary>
        public const int Base = 3;

        /// <summary>孩子 STA &lt; 30 时降为 2 AP。</summary>
        public const int ChildExhausted = 2;

        /// <summary>触发降 AP 的 STA 阈值。</summary>
        public const int ChildExhaustedBelow = 30;

        /// <summary>老师通常至少留 1 AP 维持全班大盘。</summary>
        public const int TeacherClassReserve = 1;
    }

    /// <summary>孩子侧阈值。</summary>
    public static class Child
    {
        /// <summary>SAN &lt; 65 进入孩子端 Level 1 轻度紧绷异化。</summary>
        public const int SanTenseBelow = 65;

        /// <summary>SAN &lt; 50 压抑麻木，激活孩子端中度认知滤镜（Level 2）。</summary>
        public const int SanNumbBelow = 50;

        /// <summary>SAN &lt; 25 过载失语预警，激活孩子端重度认知滤镜（Level 3）。</summary>
        public const int SanAphasiaBelow = 25;

        /// <summary>SAN = 0 停摆休学崩盘。</summary>
        public const int SanCollapse = 0;

        /// <summary>SELF = 0 空心工具人。</summary>
        public const int SelfHollow = 0;

        /// <summary>信任 &gt;= 65 时减免 30% 关系压迫伤害。</summary>
        public const int TrustHighAt = 65;

        /// <summary>TRUST_P &lt; 55 进入孩子端 Level 1 轻度紧绷异化。</summary>
        public const int TrustParentTenseBelow = 55;

        /// <summary>TRUST_T &lt; 45 进入孩子端 Level 1 轻度紧绷异化。</summary>
        public const int TrustTeacherTenseBelow = 45;

        /// <summary>TRUST_P &lt; 30 触发孩子端重度认知滤镜（Level 3）。</summary>
        public const int TrustLowBelow = 30;

        /// <summary>TRUST_P &lt; 45 激活孩子端中度认知滤镜（Level 2）。</summary>
        public const int TrustParentModerateBelow = 45;

        /// <summary>TRUST_T &lt; 40 激活孩子端中度认知滤镜（Level 2）。</summary>
        public const int TrustTeacherModerateBelow = 40;

        /// <summary>TRAUMA &gt;= 2 进入孩子端 Level 1 轻度紧绷异化。</summary>
        public const int TraumaTenseAt = 2;
    }

    /// <summary>家长侧阈值。</summary>
    public static class Parent
    {
        /// <summary>每回合工资基准入账（K）。</summary>
        public const decimal SalaryBaselineK = 10m;

        /// <summary>每回合工资下限（K）。</summary>
        public const decimal SalaryMinK = 8m;

        /// <summary>每回合工资上限（K）。</summary>
        public const decimal SalaryMaxK = 12m;

        /// <summary>FUND &lt; 0K 债务危机。</summary>
        public const int FundDebtBelow = 0;

        /// <summary>ANX_P &gt;= 45 进入家长端 Level 1 轻度紧绷异化（与 EMP_P &lt; 25 叠加时升级为 Level 2）。</summary>
        public const int AnxTenseAt = 45;

        /// <summary>ANX_P &gt;= 60 激活家长端中度认知滤镜（Level 2）。</summary>
        public const int AnxModerateAt = 60;

        /// <summary>EXT_P &gt;= 80 且 ANX_P &gt;= 70 时激活家长端重度认知滤镜（Level 3）。</summary>
        public const int AnxExtSevereAt = 70;

        /// <summary>ANX_P &gt;= 75 时 EMP_P 每回合钝化。</summary>
        public const int AnxNumbEmpAt = 75;

        /// <summary>ANX_P &gt;= 80 激活家长端重度认知滤镜（Level 3）。</summary>
        public const int AnxSevereAt = 80;

        /// <summary>EMP_P &lt;= 15 激活家长端重度认知滤镜（Level 3，单端独立零泄露判定）。</summary>
        public const int EmpSevereAt = 15;

        /// <summary>EMP_P &lt; 25 进入家长端轻度紧绷（若同时 ANX_P &gt;= 45 则进入中度失真，闭合原死区）。</summary>
        public const int EmpLowBelow = 25;

        /// <summary>EMP_P &gt;= 55 解锁缓冲型支持行动。</summary>
        public const int EmpBufferAt = 55;

        /// <summary>EXT_P &gt; 50 的部分每回合转化为 ANX_P。</summary>
        public const int ExtConvertAbove = 50;

        /// <summary>EXT_P &gt;= 60 进入家长端 Level 1 轻度紧绷异化。</summary>
        public const int ExtTenseAt = 60;

        /// <summary>EXT_P &gt;= 80 极大压缩容错空间（与 ANX_P &gt;= 70 叠加时进入 Level 3）。</summary>
        public const int ExtSqueezeAt = 80;
    }

    /// <summary>老师侧阈值。</summary>
    public static class Teacher
    {
        /// <summary>KPI_T &gt;= 65 为 WIN_T 门槛。</summary>
        public const int KpiWinAt = 65;

        /// <summary>KPI_T &gt;= 85 且 IDEAL_T &lt;= 25 触发 END_5A。</summary>
        public const int KpiHighPerfAt = 85;

        /// <summary>BURNOUT_T &gt;= 45 进入老师端 Level 1 轻度紧绷异化。</summary>
        public const int BurnoutTenseAt = 45;

        /// <summary>BURNOUT_T &gt;= 60 激活老师端中度认知滤镜（Level 2）。</summary>
        public const int BurnoutModerateAt = 60;

        /// <summary>BURNOUT_T &gt;= 80 激活老师端重度认知滤镜（Level 3）。</summary>
        public const int BurnoutSevereAt = 80;

        /// <summary>BURNOUT_T &gt;= 70 每回合腐蚀 IDEAL_T。</summary>
        public const int BurnoutErodeIdealAt = 70;

        /// <summary>BURNOUT_T &gt;= 75 拖累 KPI_T，且触发老师端 LPF 压迫音频。</summary>
        public const int BurnoutDragKpiAt = 75;

        /// <summary>IDEAL_T &lt; 40 进入老师端 Level 1 轻度紧绷异化。</summary>
        public const int IdealTenseBelow = 40;

        /// <summary>IDEAL_T &lt;= 25 为 END_5A 条件之一，且同步激活老师端重度认知滤镜（Level 3，D-04）。</summary>
        public const int IdealLowAt = 25;

        /// <summary>连续多少个回合 KPI_T 低于红线触发校领导约谈与绩效警告。</summary>
        public const int KpiRedlineWarningTurns = 2;

        /// <summary>R13《尊重学生志向背书》的前置门槛：IDEAL_T &gt;= 50。</summary>
        public const int EndorseRespectIdealAt = 50;

        /// <summary>R13《保学校升学率建议》立即带来的 KPI_T 增额。</summary>
        public const int EndorseRateKpiGain = 4;

        /// <summary>校方 KPI 红线：高一 45 → 高二 55 → 高三 65（docs/03 §3.5）。</summary>
        public static int KpiRedline(NodeId node) => node switch {
            >= NodeId.R9 and <= NodeId.R12 => 65,
            >= NodeId.R5 and <= NodeId.R8 => 55,
            _ => 45,
        };
    }

    /// <summary>三方独立胜负的判定阈值（docs/06 §2.1）。</summary>
    public static class WinConditions
    {
        /// <summary>WIN_C：SAN &gt;= 45。</summary>
        public const int ChildWinSanAt = 45;

        /// <summary>WIN_C：SELF &gt;= 55。</summary>
        public const int ChildWinSelfAt = 55;

        /// <summary>WIN_C：TRAUMA &lt;= 4。</summary>
        public const int ChildWinTraumaMax = 4;

        /// <summary>WIN_P 轨道 P2：TRUST_P &gt;= 60。</summary>
        public const int ParentTrack2TrustAt = 60;

        /// <summary>WIN_P 轨道 P2：EMP_P &gt;= 60。</summary>
        public const int ParentTrack2EmpAt = 60;

        /// <summary>RANK &gt; 15 触发家长 ANX_P 爬升。</summary>
        public const int RankAnxTriggerAbove = 15;

        /// <summary>RANK &gt; 25 拖累老师 KPI_T。</summary>
        public const int RankKpiDragAbove = 25;

        /// <summary>END_6A：SELF &lt;= 15。</summary>
        public const int HollowSelfAt = 15;

        /// <summary>END_6A：TRAUMA &gt;= 5。</summary>
        public const int HollowTraumaAt = 5;
    }
}
