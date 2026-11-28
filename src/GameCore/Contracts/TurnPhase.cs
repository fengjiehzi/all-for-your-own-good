namespace AFYG.GameCore.Contracts;

/// <summary>单回合 6 阶段（README §4.2、docs/01 §3）。枚举成员名即协议中的 phase 字符串。</summary>
public enum TurnPhase
{
    /// <summary>1. 通报与外部压迫阶段（System Phase）。</summary>
    System = 1,

    /// <summary>2. 双轨沟通与试探阶段（Communication Phase）。</summary>
    Communication = 2,

    /// <summary>3. 暗置规划阶段（Secret Action Phase）。</summary>
    SecretAction = 3,

    /// <summary>4. 明置翻牌与冲突结算阶段（Reveal &amp; Resolution Phase）。</summary>
    RevealAndResolution = 4,

    /// <summary>5. 学业/大考结算阶段（Exam &amp; Ranking Phase）。</summary>
    ExamAndRanking = 5,

    /// <summary>6. 余韵与认知滤镜更新阶段（Aftermath Phase）。</summary>
    Aftermath = 6,
}

/// <summary>
/// R13 终章子阶段（docs/06 §1、docs/08 §2.1）。
/// <list type="bullet">
/// <item><description>Settlement 对应协议状态 <c>Epilogue_Settlement</c>。</description></item>
/// <item><description>TruthReview 对应协议状态 <c>R13_Epilogue_Review</c>。</description></item>
/// </list>
/// </summary>
public enum EpilogueStage
{
    /// <summary>成绩放榜与底线核定。</summary>
    ScoreReveal = 1,

    /// <summary>60 秒志愿填报锁死博弈（Voluntary Lock-In Duel）。</summary>
    VolunteerLockIn = 2,

    /// <summary>双层结局判定（Epilogue_Settlement）。</summary>
    Settlement = 3,

    /// <summary>真相揭晓复盘（R13_Epilogue_Review）：此刻才允许下发 TruthTimelineHistory。</summary>
    TruthReview = 4,

    /// <summary>十年后代际回响卡片。</summary>
    Echo = 5,
}

/// <summary>单个阶段的契约参数（统一裁定基线 D-01）。</summary>
/// <param name="Phase">阶段。</param>
/// <param name="ChineseName">中文标准名称。</param>
/// <param name="EnglishName">英文标识。</param>
/// <param name="DefaultMaxSeconds">常规回合该阶段的基准时长上限（秒）。</param>
/// <param name="HardCapSeconds">常规回合该阶段的硬超时上限（秒）。</param>
/// <param name="IsAutoPlayback">是否以自动动画演示为主（支持全员点击跳过；阶段 4 冲突回合会追加对质 QTE）。</param>
public sealed record PhaseRule(
    TurnPhase Phase,
    string ChineseName,
    string EnglishName,
    int DefaultMaxSeconds,
    int HardCapSeconds,
    bool IsAutoPlayback)
{
    /// <summary>常规回合的生效超时（秒）。</summary>
    public int TimeoutSeconds => Math.Min(DefaultMaxSeconds, HardCapSeconds);
}

/// <summary>6 阶段契约表（统一裁定基线 D-01）。</summary>
public static class PhaseRules
{
    /// <summary>共 6 个阶段。</summary>
    public const int PhaseCount = 6;

    /// <summary>阶段 1 防误触锁时长（前 3s 禁止提前跳过，D-01）。</summary>
    public const int SystemAntiMisclickLockSeconds = 3;

    /// <summary>阶段 1 含分支事件节点（R3 选科 / R7 黑天鹅 / R10 一模）的延长时长（秒）。</summary>
    public const int SystemBranchNodeSeconds = 30;

    /// <summary>docs/01 §2.1、§3.2、D-01：R4 第一次家长会风暴时沟通阶段延长至 120 秒。</summary>
    public const int R4CommunicationSeconds = 120;

    /// <summary>阶段 4 碰撞对质追加 QTE 时限（秒）。</summary>
    public const int ConfrontationQteSeconds = 10;

    /// <summary>阶段 4 含冲突对质时的总上限（秒）。</summary>
    public const int RevealConflictMaxSeconds = 30;

    private static readonly HashSet<NodeId> _systemBranchNodes = [NodeId.R3, NodeId.R7, NodeId.R10];

    private static readonly IReadOnlyList<PhaseRule> _all =
    [
        new PhaseRule(TurnPhase.System, "通报与外部压迫", "System Phase", 20, 20, IsAutoPlayback: false),
        new PhaseRule(TurnPhase.Communication, "双轨沟通与试探", "Communication Phase", 90, 90, IsAutoPlayback: false),
        new PhaseRule(TurnPhase.SecretAction, "暗置规划", "Secret Action Phase", 60, 60, IsAutoPlayback: false),
        new PhaseRule(TurnPhase.RevealAndResolution, "明置翻牌与冲突结算", "Reveal & Resolution Phase", 15, 15, IsAutoPlayback: true),
        new PhaseRule(TurnPhase.ExamAndRanking, "学业/大考结算", "Exam & Ranking Phase", 20, 20, IsAutoPlayback: false),
        new PhaseRule(TurnPhase.Aftermath, "余韵与认知滤镜更新", "Aftermath Phase", 20, 20, IsAutoPlayback: false),
    ];

    /// <summary>全部 6 个阶段，按顺序。</summary>
    public static IReadOnlyList<PhaseRule> All => _all;

    /// <summary>阶段 1 需要延长至 30s 的含分支事件节点集合（R3 / R7 / R10）。</summary>
    public static IReadOnlySet<NodeId> SystemBranchNodes => _systemBranchNodes;

    /// <summary>判断某节点在阶段 1 是否属于含分支抉择节点（超时延长至 30s）。</summary>
    public static bool IsSystemBranchNode(NodeId node) => _systemBranchNodes.Contains(node);

    /// <summary>取某阶段的契约参数。</summary>
    public static PhaseRule Get(TurnPhase phase) => _all[(int)phase - 1];

    /// <summary>下一阶段；<see cref="TurnPhase.Aftermath"/> 之后返回 null（进入下一节点）。</summary>
    public static TurnPhase? Next(TurnPhase phase) => phase == TurnPhase.Aftermath ? null : phase + 1;

    /// <summary>某节点某阶段的生效超时（按 D-01：R3/R7/R10 阶段 1 为 30s，R4 阶段 2 为 120s，其余取常规上限）。</summary>
    public static TimeSpan GetTimeout(NodeId node, TurnPhase phase)
    {
        if (phase == TurnPhase.System && IsSystemBranchNode(node))
        {
            return TimeSpan.FromSeconds(SystemBranchNodeSeconds);
        }

        if (node == NodeId.R4 && phase == TurnPhase.Communication)
        {
            return TimeSpan.FromSeconds(R4CommunicationSeconds);
        }

        return TimeSpan.FromSeconds(Get(phase).TimeoutSeconds);
    }
}
