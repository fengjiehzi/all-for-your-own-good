namespace AFYG.GameCore.Contracts;

/// <summary>14 个时间节点 <c>R0</c>–<c>R13</c>（README §4.1）。枚举成员名即节点代号。</summary>
public enum NodeId
{
    /// <summary>序幕·原生烙印建卡。</summary>
    R0 = 0,

    /// <summary>高一上期中。</summary>
    R1 = 1,

    /// <summary>高一上期末。</summary>
    R2 = 2,

    /// <summary>高一下分科/选科。</summary>
    R3 = 3,

    /// <summary>高一下期末（第一次家长会风暴）。</summary>
    R4 = 4,

    /// <summary>高二上期中。</summary>
    R5 = 5,

    /// <summary>高二上期末。</summary>
    R6 = 6,

    /// <summary>高二下期中。</summary>
    R7 = 7,

    /// <summary>高二下期末。</summary>
    R8 = 8,

    /// <summary>高三上期中。</summary>
    R9 = 9,

    /// <summary>高三一模。</summary>
    R10 = 10,

    /// <summary>高三二模。</summary>
    R11 = 11,

    /// <summary>高三三模。</summary>
    R12 = 12,

    /// <summary>终章·高考放榜与志愿博弈。</summary>
    R13 = 13,
}

/// <summary>幕次。</summary>
public enum Act
{
    /// <summary>序幕。</summary>
    Prologue = 0,

    /// <summary>第一幕·高一（R1–R4）。</summary>
    SeniorOne = 1,

    /// <summary>第二幕·高二（R5–R8）。</summary>
    SeniorTwo = 2,

    /// <summary>第三幕·高三（R9–R12）。</summary>
    SeniorThree = 3,

    /// <summary>终章。</summary>
    Epilogue = 4,
}

/// <summary>时间轴契约表。</summary>
public static class Timeline
{
    /// <summary>R0–R13 共 14 个节点。</summary>
    public const int NodeCount = 14;

    /// <summary>R1–R12 共 12 个走 6 阶段状态机的标准回合。</summary>
    public const int RoundCount = 12;

    private static readonly IReadOnlyDictionary<NodeId, string> _names = new Dictionary<NodeId, string> {
        [NodeId.R0] = "序幕·原生烙印建卡",
        [NodeId.R1] = "高一上期中",
        [NodeId.R2] = "高一上期末",
        [NodeId.R3] = "高一下分科/选科",
        [NodeId.R4] = "高一下期末（第一次家长会风暴）",
        [NodeId.R5] = "高二上期中",
        [NodeId.R6] = "高二上期末",
        [NodeId.R7] = "高二下期中",
        [NodeId.R8] = "高二下期末",
        [NodeId.R9] = "高三上期中",
        [NodeId.R10] = "高三一模",
        [NodeId.R11] = "高三二模",
        [NodeId.R12] = "高三三模",
        [NodeId.R13] = "终章·高考放榜与志愿博弈",
    };

    private static readonly IReadOnlyDictionary<Act, string> _actNames = new Dictionary<Act, string> {
        [Act.Prologue] = "序幕",
        [Act.SeniorOne] = "第一幕·高一",
        [Act.SeniorTwo] = "第二幕·高二",
        [Act.SeniorThree] = "第三幕·高三",
        [Act.Epilogue] = "终章",
    };

    private static readonly IReadOnlyList<NodeId> _rounds =
        [.. Enum.GetValues<NodeId>().Where(static node => node.RunsTurnPhases())];

    /// <summary>R1–R12。</summary>
    public static IReadOnlyList<NodeId> Rounds => _rounds;

    /// <summary>节点标准名称（README §4.1）。</summary>
    public static string GetStandardName(this NodeId node) => _names[node];

    /// <summary>节点所属幕次。</summary>
    public static Act GetAct(this NodeId node) => node switch {
        NodeId.R0 => Act.Prologue,
        >= NodeId.R1 and <= NodeId.R4 => Act.SeniorOne,
        >= NodeId.R5 and <= NodeId.R8 => Act.SeniorTwo,
        >= NodeId.R9 and <= NodeId.R12 => Act.SeniorThree,
        _ => Act.Epilogue,
    };

    /// <summary>幕次名称。</summary>
    public static string GetActName(this Act act) => _actNames[act];

    /// <summary>只有 R1–R12 走 6 阶段；R0 是建卡、R13 是终章。</summary>
    public static bool RunsTurnPhases(this NodeId node) => node is >= NodeId.R1 and <= NodeId.R12;
}
