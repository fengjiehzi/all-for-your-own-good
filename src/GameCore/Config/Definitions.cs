using AFYG.GameCore.Contracts;

namespace AFYG.GameCore.Config;

/// <summary>
/// 可游玩角色原型（docs/02 §3）。共 9 套：<c>P-01</c>–<c>P-03</c>、<c>C-01</c>–<c>C-03</c>、<c>T-01</c>–<c>T-03</c>。
/// 原生烙印与专属困境卡的效果在 Month 3 建模，此处只落身份与初始数值。
/// </summary>
public sealed record ArchetypeDefinition
{
    /// <summary>原型编号。</summary>
    public required string Id { get; init; }

    /// <summary>所属阵营。</summary>
    public required Role Role { get; init; }

    /// <summary>原型名称与身份画像标题。</summary>
    public required string Name { get; init; }

    /// <summary>相对契约基准的初始值（键为指标代号）。未列出的指标取契约基准。</summary>
    public IReadOnlyDictionary<StatCode, decimal> Stats { get; init; } = new Dictionary<StatCode, decimal>();

    /// <summary>家长每回合工资入账（K）。</summary>
    public decimal? SalaryPerRoundK { get; init; }
}

/// <summary>
/// 班级分布逐回合基准（docs/03 §3.2）：全班呈正态分布 N(μ, σ²)，
/// NPC 同桌「林思远」按 MOD=+4 代入映射，校方 KPI_T 红线分学段加码。
/// </summary>
public sealed record ClassDistributionRow
{
    /// <summary>节点。</summary>
    public required NodeId Node { get; init; }

    /// <summary>班级均值 μ_class。</summary>
    public required double Mean { get; init; }

    /// <summary>班级标准差 σ_class。</summary>
    public required double StdDev { get; init; }

    /// <summary>林思远基准 ACA。</summary>
    public required int LinSiyuanAca { get; init; }

    /// <summary>林思远基准 RANK。</summary>
    public required int LinSiyuanRank { get; init; }

    /// <summary>校方 KPI_T 红线；R0 尚无。</summary>
    public int? KpiRedline { get; init; }
}

/// <summary>配置表缺失或条目数与契约不符。</summary>
public sealed class ConfigException(string message) : Exception(message);
