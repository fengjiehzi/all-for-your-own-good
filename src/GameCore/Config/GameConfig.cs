using System.Reflection;
using System.Text.Json;
using System.Text.Json.Serialization;
using AFYG.GameCore.Communication;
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

    /// <summary>行动牌契约数量（docs/05 §3）。</summary>
    public const int ActionCardCount = 36;

    /// <summary>固定节点事件数量（R1–R12）。</summary>
    public const int NodeEventCount = 12;

    /// <summary>随机事件数量（EVT-01–EVT-24）。</summary>
    public const int RandomEventCount = 24;

    /// <summary>话术卡契约数量（28 张常规 + 2 张稀缺破冰）。</summary>
    public const int ScriptCardCount = 30;

    /// <summary>嵌入资源前缀，与 <c>GameCore.csproj</c> 中的 LogicalName 对应。</summary>
    public const string ResourcePrefix = "AFYG.Data.";

    /// <summary>角色原型资源路径（相对 <c>data/</c>）。</summary>
    public const string ArchetypesResourceName = "archetypes.json";

    /// <summary>班级分布资源路径（相对 <c>data/</c>）。</summary>
    public const string ClassDistributionResourceName = "balance/class_distribution.json";

    /// <summary>行动牌资源路径。</summary>
    public const string ActionCardsResourceName = "action_cards.json";

    /// <summary>固定节点事件资源路径。</summary>
    public const string NodeEventsResourceName = "node_events.json";

    /// <summary>随机事件资源路径。</summary>
    public const string RandomEventsResourceName = "random_events.json";

    /// <summary>话术卡资源路径。</summary>
    public const string ScriptCardsResourceName = "script_cards.json";

    private static readonly JsonSerializerOptions _jsonOptions = new() {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        ReadCommentHandling = JsonCommentHandling.Skip,
        AllowTrailingCommas = true,
        Converters = { new JsonStringEnumConverter() },
    };

    private readonly IReadOnlyDictionary<NodeId, ClassDistributionRow> _distributionByNode;

    private readonly IReadOnlyDictionary<string, ActionCardDefinition> _actionCardsById;

    private readonly IReadOnlyDictionary<NodeId, EventDefinition> _nodeEventsByNode;

    private readonly IReadOnlyDictionary<string, ScriptCardDefinition> _scriptCardsById;

    private GameConfig(
        IReadOnlyList<ArchetypeDefinition> archetypes,
        IReadOnlyList<ClassDistributionRow> classDistribution,
        IReadOnlyList<ActionCardDefinition> actionCards,
        IReadOnlyList<EventDefinition> nodeEvents,
        IReadOnlyList<EventDefinition> randomEvents,
        IReadOnlyList<ScriptCardDefinition> scriptCards)
    {
        if (archetypes.Count != ArchetypeCount)
        {
            throw new ConfigException($"角色原型应为 {ArchetypeCount} 套，实际 {archetypes.Count} 套。");
        }

        if (classDistribution.Count != ClassDistributionRowCount)
        {
            throw new ConfigException($"班级分布应为 {ClassDistributionRowCount} 行（R0–R12），实际 {classDistribution.Count} 行。");
        }

        if (actionCards.Count != ActionCardCount)
        {
            throw new ConfigException($"行动牌应为 {ActionCardCount} 张，实际 {actionCards.Count} 张。");
        }

        if (nodeEvents.Count != NodeEventCount)
        {
            throw new ConfigException($"固定节点事件应为 {NodeEventCount} 个，实际 {nodeEvents.Count} 个。");
        }

        if (randomEvents.Count != RandomEventCount)
        {
            throw new ConfigException($"随机事件应为 {RandomEventCount} 个，实际 {randomEvents.Count} 个。");
        }

        if (scriptCards.Count != ScriptCardCount)
        {
            throw new ConfigException($"话术卡应为 {ScriptCardCount} 张，实际 {scriptCards.Count} 张。");
        }

        Archetypes = archetypes;
        ClassDistribution = classDistribution;
        ActionCards = actionCards;
        NodeEvents = nodeEvents;
        RandomEvents = randomEvents;
        ScriptCards = scriptCards;
        _distributionByNode = classDistribution.ToDictionary(static row => row.Node);
        _actionCardsById = unique(actionCards, static card => card.Id, "行动牌");
        _nodeEventsByNode = unique(nodeEvents, static nodeEvent => nodeEvent.Node ?? throw new ConfigException($"固定节点事件 {nodeEvent.Id} 缺少节点。"), "固定节点事件");
        _scriptCardsById = unique(scriptCards, static card => card.Id, "话术卡");

        static IReadOnlyDictionary<TKey, TValue> unique<TValue, TKey>(IReadOnlyList<TValue> items, Func<TValue, TKey> key, string table)
            where TKey : notnull
        {
            var result = new Dictionary<TKey, TValue>(items.Count);
            foreach (var item in items)
            {
                if (!result.TryAdd(key(item), item))
                {
                    throw new ConfigException($"{table}存在重复键：{key(item)}。");
                }
            }

            return result;
        }
    }

    /// <summary>9 套角色原型。</summary>
    public IReadOnlyList<ArchetypeDefinition> Archetypes { get; }

    /// <summary>班级分布基准，R0–R12。</summary>
    public IReadOnlyList<ClassDistributionRow> ClassDistribution { get; }

    /// <summary>36 张行动牌。</summary>
    public IReadOnlyList<ActionCardDefinition> ActionCards { get; }

    /// <summary>12 个固定节点事件。</summary>
    public IReadOnlyList<EventDefinition> NodeEvents { get; }

    /// <summary>24 个随机事件。</summary>
    public IReadOnlyList<EventDefinition> RandomEvents { get; }

    /// <summary>30 张话术卡。</summary>
    public IReadOnlyList<ScriptCardDefinition> ScriptCards { get; }

    /// <summary>读取编入程序集的配置表。</summary>
    public static GameConfig LoadDefault()
    {
        var assembly = typeof(GameConfig).Assembly;
        using var archetypes = OpenResource(assembly, ArchetypesResourceName);
        using var distribution = OpenResource(assembly, ClassDistributionResourceName);
        using var actionCards = OpenResource(assembly, ActionCardsResourceName);
        using var nodeEvents = OpenResource(assembly, NodeEventsResourceName);
        using var randomEvents = OpenResource(assembly, RandomEventsResourceName);
        using var scriptCards = OpenResource(assembly, ScriptCardsResourceName);
        return new GameConfig(
            ReadAll<ArchetypeDefinition>(archetypes),
            ReadAll<ClassDistributionRow>(distribution),
            ReadAll<ActionCardDefinition>(actionCards),
            ReadAll<EventDefinition>(nodeEvents),
            ReadAll<EventDefinition>(randomEvents),
            ReadAll<ScriptCardDefinition>(scriptCards));
    }

    /// <summary>
    /// 从目录读取配置表，用于数值工具在不动程序集的情况下试算。
    /// 目录结构与 <c>data/</c> 一致。
    /// </summary>
    public static GameConfig LoadFromDirectory(string dataDirectory)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(dataDirectory);

        using var archetypes = File.OpenRead(Path.Combine(dataDirectory, "archetypes.json"));
        using var distribution = File.OpenRead(Path.Combine(dataDirectory, "balance", "class_distribution.json"));
        using var actionCards = File.OpenRead(Path.Combine(dataDirectory, ActionCardsResourceName));
        using var nodeEvents = File.OpenRead(Path.Combine(dataDirectory, NodeEventsResourceName));
        using var randomEvents = File.OpenRead(Path.Combine(dataDirectory, RandomEventsResourceName));
        using var scriptCards = File.OpenRead(Path.Combine(dataDirectory, ScriptCardsResourceName));
        return new GameConfig(
            ReadAll<ArchetypeDefinition>(archetypes),
            ReadAll<ClassDistributionRow>(distribution),
            ReadAll<ActionCardDefinition>(actionCards),
            ReadAll<EventDefinition>(nodeEvents),
            ReadAll<EventDefinition>(randomEvents),
            ReadAll<ScriptCardDefinition>(scriptCards));
    }

    /// <summary>取行动牌；不存在时抛出 <see cref="ConfigException"/>。</summary>
    public ActionCardDefinition GetActionCard(string id) =>
        _actionCardsById.TryGetValue(id, out var card) ? card : throw new ConfigException($"未定义的行动牌：{id}");

    /// <summary>取某节点的固定事件。</summary>
    public EventDefinition GetNodeEvent(NodeId node) =>
        _nodeEventsByNode.TryGetValue(node, out var nodeEvent) ? nodeEvent : throw new ConfigException($"节点 {node} 没有固定事件。");

    /// <summary>取话术卡；不存在时抛出 <see cref="ConfigException"/>。</summary>
    public ScriptCardDefinition GetScriptCard(string id) =>
        _scriptCardsById.TryGetValue(id, out var card) ? card : throw new ConfigException($"未定义的话术卡：{id}");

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
