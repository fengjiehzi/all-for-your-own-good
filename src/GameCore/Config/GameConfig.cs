using System.Reflection;
using System.Text.Json;
using System.Text.Json.Serialization;
using AFYG.GameCore.Contracts;

namespace AFYG.GameCore.Config;

/// <summary>
/// 配置表（docs/08 §5.2 Month 3 的 JSON 配置表）。
/// 数据源是仓库根目录的 <c>data/</c>，以嵌入资源编进 <c>GameCore.dll</c>，
/// 因此 Godot 房主、官方中继服、命令行模拟器读到的永远是同一份。
///
/// 待录入（Month 3，每张表录入时在此追加一个强类型集合与对应加载逻辑）：
/// 节点事件 12 条（R1–R12）、随机事件 EVT-01–EVT-24、行动牌 ACT-P/C/T ×12、话术卡 28 张、回响卡 9 张。
/// </summary>
public sealed class GameConfig
{
    /// <summary>角色原型契约数量。</summary>
    public const int ArchetypeCount = 9;

    /// <summary>班级分布契约行数（R0–R12）。</summary>
    public const int ClassDistributionRowCount = 13;

    /// <summary>嵌入资源前缀，与 <c>GameCore.csproj</c> 中的 LogicalName 对应。</summary>
    public const string ResourcePrefix = "AFYG.Data.";

    /// <summary>角色原型资源路径（相对 <c>data/</c>）。</summary>
    public const string ArchetypesResourceName = "archetypes.json";

    /// <summary>班级分布资源路径（相对 <c>data/</c>）。</summary>
    public const string ClassDistributionResourceName = "balance/class_distribution.json";

    private static readonly JsonSerializerOptions _jsonOptions = new() {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        ReadCommentHandling = JsonCommentHandling.Skip,
        AllowTrailingCommas = true,
        Converters = { new JsonStringEnumConverter() },
    };

    private readonly IReadOnlyDictionary<NodeId, ClassDistributionRow> _distributionByNode;

    private GameConfig(IReadOnlyList<ArchetypeDefinition> archetypes, IReadOnlyList<ClassDistributionRow> classDistribution)
    {
        if (archetypes.Count != ArchetypeCount)
        {
            throw new ConfigException($"角色原型应为 {ArchetypeCount} 套，实际 {archetypes.Count} 套。");
        }

        if (classDistribution.Count != ClassDistributionRowCount)
        {
            throw new ConfigException($"班级分布应为 {ClassDistributionRowCount} 行（R0–R12），实际 {classDistribution.Count} 行。");
        }

        Archetypes = archetypes;
        ClassDistribution = classDistribution;
        _distributionByNode = classDistribution.ToDictionary(static row => row.Node);
    }

    /// <summary>9 套角色原型。</summary>
    public IReadOnlyList<ArchetypeDefinition> Archetypes { get; }

    /// <summary>班级分布基准，R0–R12。</summary>
    public IReadOnlyList<ClassDistributionRow> ClassDistribution { get; }

    /// <summary>读取编入程序集的配置表。</summary>
    public static GameConfig LoadDefault()
    {
        var assembly = typeof(GameConfig).Assembly;
        using var archetypes = OpenResource(assembly, ArchetypesResourceName);
        using var distribution = OpenResource(assembly, ClassDistributionResourceName);
        return new GameConfig(ReadAll<ArchetypeDefinition>(archetypes), ReadAll<ClassDistributionRow>(distribution));
    }

    /// <summary>
    /// 从目录读取配置表，用于数值工具在不动程序集的情况下试算。
    /// 目录结构与 <c>data/</c> 一致：<c>archetypes.json</c>、<c>balance/class_distribution.json</c>。
    /// </summary>
    public static GameConfig LoadFromDirectory(string dataDirectory)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(dataDirectory);

        using var archetypes = File.OpenRead(Path.Combine(dataDirectory, "archetypes.json"));
        using var distribution = File.OpenRead(Path.Combine(dataDirectory, "balance", "class_distribution.json"));
        return new GameConfig(ReadAll<ArchetypeDefinition>(archetypes), ReadAll<ClassDistributionRow>(distribution));
    }

    /// <summary>取角色原型；不存在时抛出 <see cref="ConfigException"/>。</summary>
    public ArchetypeDefinition GetArchetype(string id) =>
        Archetypes.FirstOrDefault(archetype => archetype.Id == id)
        ?? throw new ConfigException($"未定义的角色原型：{id}");

    /// <summary>某阵营的全部角色原型。</summary>
    public IReadOnlyList<ArchetypeDefinition> ArchetypesFor(Role role) =>
        [.. Archetypes.Where(archetype => archetype.Role == role)];

    /// <summary>取某节点的班级分布基准；R13 沿用 R12。</summary>
    public ClassDistributionRow GetDistribution(NodeId node) => _distributionByNode[node.RunsTurnPhases() || node == NodeId.R0 ? node : NodeId.R12];

    // 清单名里的目录分隔符随平台而异（Windows 上是反斜杠），所以按规范化路径匹配
    private static Stream OpenResource(Assembly assembly, string relativePath)
    {
        var target = ResourcePrefix + relativePath;
        var name = assembly.GetManifestResourceNames()
            .FirstOrDefault(candidate => candidate.Replace('\\', '/') == target)
            ?? throw new ConfigException($"程序集中缺少配置表资源：{target}");

        return assembly.GetManifestResourceStream(name)
            ?? throw new ConfigException($"无法读取配置表资源：{name}");
    }

    private static IReadOnlyList<T> ReadAll<T>(Stream stream)
    {
        var items = JsonSerializer.Deserialize<List<T>>(stream, _jsonOptions)
            ?? throw new ConfigException($"配置表 {typeof(T).Name} 反序列化结果为空。");
        return items.AsReadOnly();
    }
}
