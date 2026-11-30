using AFYG.GameCore.Actions;
using AFYG.GameCore.Communication;
using AFYG.GameCore.Contracts;

namespace AFYG.GameCore.Config;

/// <summary>数值条件比较符。</summary>
public enum CompareOp
{
    /// <summary>大于等于。</summary>
    Gte = 0,

    /// <summary>小于等于。</summary>
    Lte = 1,

    /// <summary>大于。</summary>
    Gt = 2,

    /// <summary>小于。</summary>
    Lt = 3,

    /// <summary>等于。</summary>
    Eq = 4,
}

/// <summary>一条数值前提。只读取玩家自身透明指标，不做跨端反推。</summary>
public sealed record StatCondition(StatCode Code, CompareOp Op, int Value)
{
    /// <summary>按当前真值判断条件是否成立。</summary>
    public bool IsSatisfiedBy(int actual) => Op switch {
        CompareOp.Gte => actual >= Value,
        CompareOp.Lte => actual <= Value,
        CompareOp.Gt => actual > Value,
        CompareOp.Lt => actual < Value,
        _ => actual == Value,
    };
}

/// <summary>条件组：组内任意一条成立即满足；多个组之间取交集。</summary>
public sealed record RequirementGroup(IReadOnlyList<StatCondition> AnyOf)
{
    /// <summary>组内任一条件成立。</summary>
    public bool AnyMatches(Func<StatCode, int> read)
    {
        ArgumentNullException.ThrowIfNull(read);
        return AnyOf.Count > 0 && AnyOf.Any(condition => condition.IsSatisfiedBy(read(condition.Code)));
    }
}

/// <summary>
/// 行动牌配置（docs/05 §3）。牌面只记录身份、顺位、AP 与「直接增减项」；
/// 涉及 <c>study_ap</c> / <c>C_tutor</c> / <c>t_class_ap</c> / <c>t_focus_ap</c> / <c>t_life_ap</c> 的产出，
/// 统一由 <see cref="Numerics.StatFormulas"/> 按参数结算，牌面的 <see cref="Deltas"/> 只放公式之外的额外修正，避免重复叠加。
/// </summary>
public sealed record ActionCardDefinition
{
    /// <summary>卡牌编号，如 <c>ACT-P01</c>。</summary>
    public required string Id { get; init; }

    /// <summary>牌名。</summary>
    public required string Name { get; init; }

    /// <summary>所属阵营。</summary>
    public required Role Role { get; init; }

    /// <summary>置牌方式。</summary>
    public required CardPlacement Placement { get; init; }

    /// <summary>基础 AP 消耗。ACT-P03 按补习档位在阶段 3 另行校验。</summary>
    public required int ApCost { get; init; }

    /// <summary>翻牌顺位。</summary>
    public required RevealPriority Priority { get; init; }

    /// <summary>补习档位（K）；仅 ACT-P03 使用，运行时取玩家提交的档位。</summary>
    public int TutorTierK { get; init; }

    /// <summary>映射到 <c>study_ap</c> 的自主学习点数。</summary>
    public int StudyAp { get; init; }

    /// <summary>映射到 <c>rest_ap</c> 的自主休息点数。</summary>
    public int RestAp { get; init; }

    /// <summary>映射到 <c>t_class_ap</c>。</summary>
    public int ClassAp { get; init; }

    /// <summary>映射到 <c>t_focus_ap</c>。</summary>
    public int FocusAp { get; init; }

    /// <summary>映射到 <c>t_life_ap</c>。</summary>
    public int LifeAp { get; init; }

    /// <summary>映射到 <c>C_rent</c>（K）。</summary>
    public int RentK { get; init; }

    /// <summary>是否映射到 <c>I_overtime</c>。</summary>
    public bool Overtime { get; init; }

    /// <summary>公式之外的直接增减项。</summary>
    public IReadOnlyList<StatDelta> Deltas { get; init; } = [];

    /// <summary>出牌前置条件；为空表示无前置。</summary>
    public IReadOnlyList<RequirementGroup> Requirements { get; init; } = [];

    /// <summary>冲突识别标签，用于 C-01–C-08 判定。</summary>
    public string? ConflictTag { get; init; }

    /// <summary>牌面备注（只用于数据核对，不参与结算）。</summary>
    public string? Note { get; init; }
}

/// <summary>事件的一个可选分支。</summary>
public sealed record EventOption
{
    /// <summary>分支编号，同一事件内按阵营各有一条 A、一条 B。</summary>
    public required string Id { get; init; }

    /// <summary>做出该选择的阵营。</summary>
    public required Role Role { get; init; }

    /// <summary>分支文案。</summary>
    public required string Label { get; init; }

    /// <summary>该分支的直接增减项。</summary>
    public IReadOnlyList<StatDelta> Deltas { get; init; } = [];

    /// <summary>隐藏联动备注（数据核对用）。</summary>
    public string? Note { get; init; }
}

/// <summary>
/// 事件配置（docs/05 §1–§2）。固定节点事件用 <see cref="Node"/> 锚定；
/// 随机事件用窗口与数值前提筛选，抽取后同样在阶段 1 盲选、阶段 4 揭示结算。
/// </summary>
public sealed record EventDefinition
{
    /// <summary>事件编号，如 <c>R1</c>、<c>EVT-01</c>。</summary>
    public required string Id { get; init; }

    /// <summary>事件标题。</summary>
    public required string Title { get; init; }

    /// <summary>固定节点事件所属节点；随机事件为 null。</summary>
    public NodeId? Node { get; init; }

    /// <summary>随机事件窗口起点（含）。</summary>
    public NodeId? WindowFrom { get; init; }

    /// <summary>随机事件窗口终点（含）。</summary>
    public NodeId? WindowTo { get; init; }

    /// <summary>限定节点集合；非 null 时优先级高于窗口。</summary>
    public IReadOnlyList<NodeId>? OnlyNodes { get; init; }

    /// <summary>数值前提组；全部组都满足才可抽取。</summary>
    public IReadOnlyList<RequirementGroup> Requirements { get; init; } = [];

    /// <summary>全部可选分支。</summary>
    public required IReadOnlyList<EventOption> Options { get; init; }

    /// <summary>超时未选择时的默认分支编号（同一阵营内）。</summary>
    public string DefaultOptionId { get; init; } = "A";

    /// <summary>同回合互斥的事件编号。</summary>
    public IReadOnlyList<string> MutuallyExclusiveWith { get; init; } = [];

    /// <summary>单局最多触发次数；0 表示不限。</summary>
    public int MaxTriggersPerMatch { get; init; }

    /// <summary>取某阵营的 A/B 分支。</summary>
    public EventOption GetOption(Role role, string optionId) =>
        Options.FirstOrDefault(option => option.Role == role && option.Id == optionId)
        ?? throw new ConfigException($"事件 {Id} 没有 {role} 的 {optionId} 分支。");
}
