namespace AFYG.GameCore.Contracts;

/// <summary>指标归属域。</summary>
public enum StatDomain
{
    /// <summary>公共学业域。</summary>
    Common = 0,

    /// <summary>孩子。</summary>
    Child = 1,

    /// <summary>家长。</summary>
    Parent = 2,

    /// <summary>老师。</summary>
    Teacher = 3,
}

/// <summary>
/// 17 项指标代号（README §4.3）。枚举成员名即协议字段代号，不得改写：
/// <c>ACA</c> <c>RANK</c> <c>MOD</c> <c>SAN</c> <c>SELF</c> <c>STA</c> <c>TRUST_P</c> <c>TRUST_T</c> <c>TRAUMA</c>
/// <c>FUND</c> <c>ANX_P</c> <c>EMP_P</c> <c>EXT_P</c> <c>KPI_T</c> <c>BURNOUT_T</c> <c>IDEAL_T</c> <c>ATTN_T</c>。
/// </summary>
public enum StatCode
{
    /// <summary>学业实力。</summary>
    ACA = 0,

    /// <summary>班级排名。</summary>
    RANK = 1,

    /// <summary>考试发挥修正。</summary>
    MOD = 2,

    /// <summary>心理防线。</summary>
    SAN = 3,

    /// <summary>自我认同。</summary>
    SELF = 4,

    /// <summary>精力值。</summary>
    STA = 5,

    /// <summary>亲子信任。</summary>
    TRUST_P = 6,

    /// <summary>师生信任。</summary>
    TRUST_T = 7,

    /// <summary>创伤烙印。</summary>
    TRAUMA = 8,

    /// <summary>家庭资金。</summary>
    FUND = 9,

    /// <summary>社会体面/攀比焦虑。</summary>
    ANX_P = 10,

    /// <summary>愧疚与共情。</summary>
    EMP_P = 11,

    /// <summary>外部生存压力。</summary>
    EXT_P = 12,

    /// <summary>教学绩效。</summary>
    KPI_T = 13,

    /// <summary>职业倦怠/外部压迫。</summary>
    BURNOUT_T = 14,

    /// <summary>教育初心。</summary>
    IDEAL_T = 15,

    /// <summary>关注配额。</summary>
    ATTN_T = 16,
}

/// <summary>单项指标的契约定义（README §4.3、docs/03 §2.1）。</summary>
/// <param name="Code">指标代号。</param>
/// <param name="Domain">归属域。</param>
/// <param name="ChineseName">中文名。</param>
/// <param name="InitialValue">R0 契约基准初值；派生指标为 null。</param>
/// <param name="Min">合法量程下限；无严格下限为 null。</param>
/// <param name="Max">合法量程上限。</param>
/// <param name="Unit">单位。</param>
public sealed record StatDefinition(
    StatCode Code,
    StatDomain Domain,
    string ChineseName,
    decimal? InitialValue,
    decimal? Min,
    decimal? Max,
    string Unit)
{
    /// <summary>按合法量程钳位。</summary>
    public decimal Clamp(decimal value) => Math.Clamp(value, Min ?? decimal.MinValue, Max ?? decimal.MaxValue);
}

/// <summary>指标契约表。</summary>
public static class Stats
{
    /// <summary>docs/03 §2.1：16 项核心属性。</summary>
    public const int CoreAttributeCount = 16;

    /// <summary>docs/03 §2.2：第 17 项核心机制指标（行动力 / 关注配额）。</summary>
    public const int MechanismIndicatorCount = 1;

    /// <summary>合计 17 项。</summary>
    public const int TotalCount = CoreAttributeCount + MechanismIndicatorCount;

    /// <summary>孩子初始 ACA 区间下限。</summary>
    public const decimal AcaInitialMin = 420;

    /// <summary>孩子初始 ACA 区间上限；基准值 460（docs/02 §3）。</summary>
    public const decimal AcaInitialMax = 500;

    private static readonly IReadOnlyList<StatDefinition> _all =
    [
        new StatDefinition(StatCode.ACA, StatDomain.Common, "学业实力", 460m, 0m, 750m, "分"),
        new StatDefinition(StatCode.RANK, StatDomain.Common, "班级排名", InitialValue: null, 1m, 50m, "名"),
        new StatDefinition(StatCode.MOD, StatDomain.Common, "考试发挥修正", 0m, -50m, 30m, "分"),
        new StatDefinition(StatCode.SAN, StatDomain.Child, "心理防线", 80m, 0m, 100m, string.Empty),
        new StatDefinition(StatCode.SELF, StatDomain.Child, "自我认同", 55m, 0m, 100m, string.Empty),
        new StatDefinition(StatCode.STA, StatDomain.Child, "精力值", 80m, 0m, 100m, string.Empty),
        new StatDefinition(StatCode.TRUST_P, StatDomain.Child, "亲子信任", 60m, 0m, 100m, string.Empty),
        new StatDefinition(StatCode.TRUST_T, StatDomain.Child, "师生信任", 50m, 0m, 100m, string.Empty),
        new StatDefinition(StatCode.TRAUMA, StatDomain.Child, "创伤烙印", 0m, 0m, 10m, "层"),
        new StatDefinition(StatCode.FUND, StatDomain.Parent, "家庭资金", 40m, Min: null, Max: null, "K"),
        new StatDefinition(StatCode.ANX_P, StatDomain.Parent, "社会体面/攀比焦虑", 40m, 0m, 100m, string.Empty),
        new StatDefinition(StatCode.EMP_P, StatDomain.Parent, "愧疚与共情", 35m, 0m, 100m, string.Empty),
        new StatDefinition(StatCode.EXT_P, StatDomain.Parent, "外部生存压力", 40m, 0m, 100m, string.Empty),
        new StatDefinition(StatCode.KPI_T, StatDomain.Teacher, "教学绩效", 55m, 0m, 100m, string.Empty),
        new StatDefinition(StatCode.BURNOUT_T, StatDomain.Teacher, "职业倦怠/外部压迫", 35m, 0m, 100m, string.Empty),
        new StatDefinition(StatCode.IDEAL_T, StatDomain.Teacher, "教育初心", 55m, 0m, 100m, string.Empty),
        new StatDefinition(StatCode.ATTN_T, StatDomain.Teacher, "关注配额", 3m, 0m, 3m, "AP"),
    ];

    /// <summary>全部 17 项，顺序与枚举一致。</summary>
    public static IReadOnlyList<StatDefinition> All => _all;

    /// <summary>取单项契约定义。</summary>
    public static StatDefinition Get(this StatCode code) => _all[(int)code];

    /// <summary>按合法量程钳位。</summary>
    public static decimal Clamp(this StatCode code, decimal value) => code.Get().Clamp(value);

    /// <summary>某归属域下的全部指标。</summary>
    public static IReadOnlyList<StatCode> OfDomain(StatDomain domain) =>
        [.. _all.Where(definition => definition.Domain == domain).Select(static definition => definition.Code)];
}
