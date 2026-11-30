using AFYG.GameCore.Actions;
using AFYG.GameCore.Communication;
using AFYG.GameCore.Contracts;

namespace AFYG.GameCore.State;

/// <summary>阶段 2 的分层限流计数（D-02）。</summary>
public sealed class CommunicationUsage
{
    /// <summary>已发送的带数值话术卡数量。</summary>
    public int ValuedCards { get; set; }

    /// <summary>已发送的无数值贴纸/短语数量。</summary>
    public int NonValuedMessages { get; set; }

    /// <summary>已发送的消息总数。</summary>
    public int TotalMessages { get; set; }

    /// <summary>上一条消息的权威时间，用于 3s 冷却。</summary>
    public TimeSpan? LastSentAt { get; set; }
}

/// <summary>一次冲突结算的可复盘记录。</summary>
/// <param name="Conflict">冲突编号。</param>
/// <param name="Actor">主动干预方。</param>
/// <param name="CardId">主动干预方打出的牌。</param>
/// <param name="Outcome">判定结果分支。</param>
public sealed record ConflictRecord(ConflictId Conflict, PlayerId Actor, string CardId, string Outcome);

/// <summary>阶段 5 打印的成绩单快照。</summary>
/// <param name="Aca">结算后学业实力。</param>
/// <param name="AcaDelta">本回合 ACA 增量。</param>
/// <param name="Mod">本回合发挥修正。</param>
/// <param name="Rank">结算后班级排名。</param>
/// <param name="LinSiyuanAca">同桌林思远基准 ACA。</param>
/// <param name="LinSiyuanRank">同桌林思远基准排名。</param>
public sealed record ExamReport(int Aca, int AcaDelta, int Mod, int Rank, int LinSiyuanAca, int LinSiyuanRank);

/// <summary>阶段 4 汇总出的本回合学业参数，供阶段 5 结算与阶段 6 绩效检定读取。</summary>
/// <param name="StudyAp">孩子投入的自主学习点数。</param>
/// <param name="RestAp">孩子投入的休息点数。</param>
/// <param name="TutorK">家长报的补习档位（K）。</param>
/// <param name="ClassAp">老师投入全班大盘的点数。</param>
/// <param name="FocusAp">老师投入专项关注的点数。</param>
/// <param name="LifeAp">老师投入个人休整的点数。</param>
/// <param name="ExtraAca">牌面与事件暂存的 ACA 直接增量（阶段 5 叠加）。</param>
/// <param name="ExtraMod">牌面与事件暂存的 MOD 直接增量（阶段 5 叠加）。</param>
/// <param name="TutorFrustrated">孩子消极拒收补习（C-07），补习提分折损。</param>
public sealed record TurnAcademicInput(
    int StudyAp,
    int RestAp,
    decimal TutorK,
    int ClassAp,
    int FocusAp,
    int LifeAp,
    int ExtraAca,
    int ExtraMod,
    bool TutorFrustrated);

/// <summary>
/// 单回合的临时账本：只承载阶段之间必须传递的中间结果，回合结束即丢弃。
/// 这些数据在阶段 4 揭示前绝不进入任何客户端视图。
/// </summary>
public sealed class TurnLedger(NodeId node)
{
    /// <summary>所属节点。</summary>
    public NodeId Node { get; } = node;

    /// <summary>本回合固定节点事件编号；进入阶段 1 时写入。</summary>
    public string? NodeEventId { get; set; }

    /// <summary>本回合抽中的随机事件编号；无可用事件时为 null。</summary>
    public string? RandomEventId { get; set; }

    /// <summary>按事件编号记录各玩家在阶段 1 提交的 A/B 选择。</summary>
    public Dictionary<string, Dictionary<PlayerId, string>> EventChoices { get; } = [];

    /// <summary>读取某玩家对某事件的选择；未提交时为 null。</summary>
    public string? GetChoice(string eventId, PlayerId player) =>
        EventChoices.TryGetValue(eventId, out var choices) && choices.TryGetValue(player, out var choice) ? choice : null;

    /// <summary>记录某玩家对某事件的选择。</summary>
    public void SetChoice(string eventId, PlayerId player, string optionId)
    {
        if (!EventChoices.TryGetValue(eventId, out var choices))
        {
            choices = [];
            EventChoices[eventId] = choices;
        }

        choices[player] = optionId;
    }

    /// <summary>阶段 2 的分层限流计数。</summary>
    public Dictionary<PlayerId, CommunicationUsage> Communication { get; } = [];

    /// <summary>本回合已路由的消息（docs/04 §3）。仅供权威端结算与终局复盘，回合结束即丢弃。</summary>
    public List<ChatMessage> Messages { get; } = [];

    /// <summary>阶段 5 为每个家庭打印的成绩单。</summary>
    public Dictionary<FamilyId, ExamReport> ExamReports { get; } = [];

    /// <summary>阶段 4 开始时各家庭孩子的期初快照（公式读取 S<sub>t-1</sub>）。</summary>
    public Dictionary<FamilyId, ChildTruth> ChildBaselines { get; } = [];

    /// <summary>阶段 4 开始时老师的期初快照。</summary>
    public TeacherTruth? TeacherBaseline { get; set; }

    /// <summary>阶段 4 汇总出的本回合学业参数。</summary>
    public Dictionary<FamilyId, TurnAcademicInput> Academics { get; } = [];

    /// <summary>阶段 4 触发的冲突记录，供终局复盘使用。</summary>
    public List<ConflictRecord> Conflicts { get; } = [];
}
