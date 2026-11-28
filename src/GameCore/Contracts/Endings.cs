namespace AFYG.GameCore.Contracts;

/// <summary>外层 8 大阵营胜负归属（docs/08 §2.3）。枚举成员名即协议字符串。</summary>
public enum WinCombination
{
    /// <summary>1. 全赢 (✓/✓/✓)。</summary>
    Comb1_AllWin = 1,

    /// <summary>2. 全输 (✗/✗/✗)。</summary>
    Comb2_AllLose = 2,

    /// <summary>3. 仅学生赢 (✓/✗/✗)。</summary>
    Comb3_ChildOnly = 3,

    /// <summary>4. 仅家长赢 (✗/✓/✗)。</summary>
    Comb4_ParentOnly = 4,

    /// <summary>5. 仅老师赢 (✗/✗/✓)。</summary>
    Comb5_TeacherOnly = 5,

    /// <summary>6. 老师和家长赢 (✗/✓/✓)。</summary>
    Comb6_ParentTeacher = 6,

    /// <summary>7. 学生和家长赢 (✓/✓/✗)。</summary>
    Comb7_ChildParent = 7,

    /// <summary>8. 老师和学生赢 (✓/✗/✓)。</summary>
    Comb8_ChildTeacher = 8,
}

/// <summary>内层四大光谱（S/A/B/C）。</summary>
public enum EndingSpectrum
{
    /// <summary>S 级。</summary>
    S = 0,

    /// <summary>A 级。</summary>
    A = 1,

    /// <summary>B 级。</summary>
    B = 2,

    /// <summary>C 级。</summary>
    C = 3,
}

/// <summary>家长胜利双轨。</summary>
public enum ParentWinTrack
{
    /// <summary>未获胜。</summary>
    None = 0,

    /// <summary>P1 世俗名校达标：Score_gaokao &gt;= 635。</summary>
    P1_PrestigeScore = 1,

    /// <summary>P2 家庭觉醒与亲情达标：Score_gaokao &gt;= 560 且 TRUST_P &gt;= 60 且 EMP_P &gt;= 60 且未强改志愿。</summary>
    P2_FamilyAwakening = 2,
}

/// <summary>12 个标准结局（README §4.4）。枚举成员名即协议字符串。</summary>
public enum EndingId
{
    /// <summary>1.全赢 / S级：《不完美的和解》。</summary>
    END_1 = 1,

    /// <summary>2.全输 / C级：《失语的房间》(SAN == 0)。</summary>
    END_2A = 2,

    /// <summary>2.全输 / C级：《碎裂的账单》(SAN &gt; 0 且 FUND &lt; 0K)。</summary>
    END_2B = 3,

    /// <summary>2.全输 / C级：《失控的拉锯》(SAN &gt; 0 且 FUND &gt;= 0K)。</summary>
    END_2C = 4,

    /// <summary>3.仅学生赢 / B级：《迟来的道歉》。</summary>
    END_3 = 5,

    /// <summary>4.仅家长赢 / A级：《高分陌生人》。</summary>
    END_4 = 6,

    /// <summary>5.仅老师赢 / A级：《金牌班主任的勋章》(KPI_T &gt;= 85 且 IDEAL_T &lt;= 25)。</summary>
    END_5A = 7,

    /// <summary>5.仅老师赢 / B级：《体面的失职》(不满足 END_5A)。</summary>
    END_5B = 8,

    /// <summary>6.老师和家长赢 / A级：《清北空壳》(Score &gt;= 685 且 (SELF &lt;= 15 或 SAN &lt; 25 或 TRAUMA &gt;= 5))。</summary>
    END_6A = 9,

    /// <summary>6.老师和家长赢 / B级：《另一种轮回》(不满足 END_6A)。</summary>
    END_6B = 10,

    /// <summary>7.学生和家长赢 / B级：《被调离的理想主义者》。</summary>
    END_7 = 11,

    /// <summary>8.老师和学生赢 / S级：《破窗》。</summary>
    END_8 = 12,
}

/// <summary>单个标准结局的契约定义。</summary>
/// <param name="Id">结局代号。</param>
/// <param name="WinCombination">所属外层阵营胜负归属。</param>
/// <param name="Spectrum">内层光谱。</param>
/// <param name="Title">书名号内的标准结局名。</param>
public sealed record EndingDefinition(EndingId Id, WinCombination WinCombination, EndingSpectrum Spectrum, string Title);

/// <summary>双层结局契约表。</summary>
public static class EndingCatalog
{
    /// <summary>8 大阵营胜负归属。</summary>
    public const int WinCombinationCount = 8;

    /// <summary>12 个标准结局。</summary>
    public const int EndingCount = 12;

    private static readonly IReadOnlyList<EndingDefinition> _all =
    [
        new EndingDefinition(EndingId.END_1, WinCombination.Comb1_AllWin, EndingSpectrum.S, "不完美的和解"),
        new EndingDefinition(EndingId.END_2A, WinCombination.Comb2_AllLose, EndingSpectrum.C, "失语的房间"),
        new EndingDefinition(EndingId.END_2B, WinCombination.Comb2_AllLose, EndingSpectrum.C, "碎裂的账单"),
        new EndingDefinition(EndingId.END_2C, WinCombination.Comb2_AllLose, EndingSpectrum.C, "失控的拉锯"),
        new EndingDefinition(EndingId.END_3, WinCombination.Comb3_ChildOnly, EndingSpectrum.B, "迟来的道歉"),
        new EndingDefinition(EndingId.END_4, WinCombination.Comb4_ParentOnly, EndingSpectrum.A, "高分陌生人"),
        new EndingDefinition(EndingId.END_5A, WinCombination.Comb5_TeacherOnly, EndingSpectrum.A, "金牌班主任的勋章"),
        new EndingDefinition(EndingId.END_5B, WinCombination.Comb5_TeacherOnly, EndingSpectrum.B, "体面的失职"),
        new EndingDefinition(EndingId.END_6A, WinCombination.Comb6_ParentTeacher, EndingSpectrum.A, "清北空壳"),
        new EndingDefinition(EndingId.END_6B, WinCombination.Comb6_ParentTeacher, EndingSpectrum.B, "另一种轮回"),
        new EndingDefinition(EndingId.END_7, WinCombination.Comb7_ChildParent, EndingSpectrum.B, "被调离的理想主义者"),
        new EndingDefinition(EndingId.END_8, WinCombination.Comb8_ChildTeacher, EndingSpectrum.S, "破窗"),
    ];

    /// <summary>全部 12 个标准结局，顺序与枚举一致。</summary>
    public static IReadOnlyList<EndingDefinition> All => _all;

    /// <summary>取单个结局的契约定义。</summary>
    public static EndingDefinition Get(this EndingId id) => _all[(int)id - 1];

    /// <summary>三方独立胜负 → 1–8 阵营胜负归属。</summary>
    public static WinCombination ToWinCombination(bool winChild, bool winParent, bool winTeacher) => (winChild, winParent, winTeacher) switch {
        (true, true, true) => WinCombination.Comb1_AllWin,
        (false, false, false) => WinCombination.Comb2_AllLose,
        (true, false, false) => WinCombination.Comb3_ChildOnly,
        (false, true, false) => WinCombination.Comb4_ParentOnly,
        (false, false, true) => WinCombination.Comb5_TeacherOnly,
        (false, true, true) => WinCombination.Comb6_ParentTeacher,
        (true, true, false) => WinCombination.Comb7_ChildParent,
        _ => WinCombination.Comb8_ChildTeacher,
    };
}
