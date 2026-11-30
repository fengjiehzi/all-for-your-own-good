using AFYG.GameCore.Actions;
using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Projection;
using AFYG.GameCore.State;

namespace AFYG.GameCore.Communication;

/// <summary>一条已路由的消息。只有收件人会收到它；其他玩家的数据包里连 <see cref="Id"/> 都不存在。</summary>
public sealed record ChatMessage(
    long Id,
    PlayerId Sender,
    Channel Channel,
    IReadOnlyList<PlayerId> Recipients,
    string? ScriptCardId,
    IReadOnlyList<string> PhraseParts)
{
    /// <summary>每个收件人各自的失真渲染档位（docs/04 §4.3）：同一句话对不同的人可以是不同档位。</summary>
    public IReadOnlyDictionary<PlayerId, DistortionGrade> Distortion { get; init; } = EmptyDistortion;

    private static IReadOnlyDictionary<PlayerId, DistortionGrade> EmptyDistortion { get; } = new Dictionary<PlayerId, DistortionGrade>();
}

/// <summary>
/// 话术卡（docs/04 §4.2、D-02）。常规 28 张：<c>CARD_ATK_01–07</c>、<c>CARD_GUILT_01–07</c>、<c>CARD_COMP_01–07</c>、<c>CARD_DEF_01–07</c>，
/// 另有 2 张罕见破冰卡 <c>CARD_ICE_BREAK_P</c>（家长）与 <c>CARD_ICE_BREAK_T</c>（老师）。
/// </summary>
public sealed record ScriptCardDefinition(
    string Id,
    IReadOnlyList<Role> ApplicableRoles,
    IReadOnlyList<Channel> Channels,
    string Line,
    string OvertIntent,
    string TrueEffect)
{
    /// <summary>打牌后的直接增减项。</summary>
    public IReadOnlyList<StatDelta> Deltas { get; init; } = [];

    /// <summary>是否计入「带数值话术卡」配额；贴纸与中性短语为 false。</summary>
    public bool IsValued { get; init; } = true;

    /// <summary>是否参与红笔失真转译。</summary>
    public bool CanDistort { get; init; } = true;

    /// <summary>抽牌/出牌前置条件；为空表示无前置。</summary>
    public IReadOnlyList<RequirementGroup> Requirements { get; init; } = [];
}

/// <summary>红笔失真转译的渲染档位。</summary>
public enum DistortionGrade
{
    /// <summary>原样显示。</summary>
    None = 0,

    /// <summary>Lv.2 中度红笔曲解。</summary>
    RedPen = 2,

    /// <summary>Lv.3 重度涂改液曲解。</summary>
    CorrectionFluid = 3,
}

/// <summary>轨道收发权限（docs/04 §3、docs/08 §4.3、D-07）。这是「双轨通道物理隔离」的唯一依据。</summary>
public static class ChannelPolicy
{
    /// <summary>某玩家能否向某条轨道发消息。只取决于阵营与对局模式，与节点、阶段无关。</summary>
    public static bool CanSend(PlayerTruthState sender, Channel channel, MatchMode mode)
    {
        ArgumentNullException.ThrowIfNull(sender);

        var isParentOrTeacher = sender.Role is Role.Parent or Role.Teacher;
        var isParentOrChild = sender.Role is Role.Parent or Role.Child;
        return channel switch {
            Channel.TrackA => true,
            Channel.TrackB => mode == MatchMode.Standard3 && isParentOrTeacher,
            Channel.TrackC => sender.Role == Role.Child,
            Channel.TrackAHome => mode == MatchMode.Extended5 && isParentOrChild,
            Channel.TrackAExt or Channel.TrackBDual => mode == MatchMode.Extended5 && isParentOrTeacher,
            Channel.TrackCPeer => mode == MatchMode.Extended5 && sender.Role == Role.Child,
            _ => false,
        };
    }

    /// <summary>
    /// 一条消息的全部收件人（不含发话方本人）。
    /// 轨道 A 的在场者随节点变化：常规回合是同一家庭的家长 + 孩子两方公屏，R4/R8/R10/R13 三方同屏；
    /// 老师在常规回合走「班级微信大群公告板」，只对全班家长与孩子单向发布。
    /// 轨道 B 只能是家长与老师；轨道 B-Dual 按家庭隔离；轨道 C-Peer 只能是两个孩子。
    /// 发话方无权使用该轨道时返回空列表。
    /// </summary>
    public static IReadOnlyList<PlayerId> GetRecipients(PlayerTruthState sender, Channel channel, AuthoritativeGameState state)
    {
        ArgumentNullException.ThrowIfNull(sender);
        ArgumentNullException.ThrowIfNull(state);

        if (!CanSend(sender, channel, state.Mode))
        {
            return [];
        }

        return channel switch {
            Channel.TrackA => TrackAParticipants(sender, state),
            Channel.TrackB => Adults(state, sender),
            Channel.TrackC => [sender.Id],
            Channel.TrackAHome => FamilyMembers(sender, state),
            Channel.TrackAExt => Adults(state, sender),
            Channel.TrackBDual => sender.Role == Role.Parent ? [.. Teachers(state)] : [],
            Channel.TrackCPeer => [.. Children(state).Where(player => player != sender.Id)],
            _ => [],
        };
    }

    /// <summary>轨道 A 是否三方同屏（第一次家长会风暴 R4、准高三动员 R8、百日誓师 R10、志愿填报 R13）。</summary>
    public static bool IsThreeWayNode(NodeId node) => node is NodeId.R4 or NodeId.R8 or NodeId.R10 or NodeId.R13;

    private static IReadOnlyList<PlayerId> TrackAParticipants(PlayerTruthState sender, AuthoritativeGameState state)
    {
        if (IsThreeWayNode(state.Node))
        {
            return [.. state.Players.Values.Where(player => player.Id != sender.Id).Select(static player => player.Id)];
        }

        // 老师的「班级微信大群公告板」：单向发布给全班家长与孩子。
        return sender.Role == Role.Teacher ? ClassAudience(state, sender) : FamilyMembers(sender, state);
    }

    private static IReadOnlyList<PlayerId> ClassAudience(AuthoritativeGameState state, PlayerTruthState sender) =>
        [.. state.Players.Values
            .Where(static player => player.Role != Role.Teacher)
            .Where(player => player.Id != sender.Id)
            .Select(static player => player.Id)];

    private static IReadOnlyList<PlayerId> FamilyMembers(PlayerTruthState sender, AuthoritativeGameState state) =>
        [.. state.Players.Values
            .Where(player => player.Family == sender.Family && player.Id != sender.Id)
            .Select(static player => player.Id)];

    private static IReadOnlyList<PlayerId> Adults(AuthoritativeGameState state, PlayerTruthState sender) =>
        [.. state.Players.Values
            .Where(static player => player.Role is Role.Parent or Role.Teacher)
            .Where(player => player.Id != sender.Id)
            .Select(static player => player.Id)];

    private static IEnumerable<PlayerId> Teachers(AuthoritativeGameState state) =>
        state.Players.Values.Where(static player => player.Role == Role.Teacher).Select(static player => player.Id);

    private static IEnumerable<PlayerId> Children(AuthoritativeGameState state) =>
        state.Players.Values.Where(static player => player.Role == Role.Child).Select(static player => player.Id);
}

/// <summary>
/// 话术失真转译（docs/04 §4.3）。在消息路由到接收方时计算通信失真指数。
/// 整个判定只读取「接收方自身透明指标」与「发话方自身透明指标」，
/// 不允许反推任何一方看不到的真值（防侧信道）。
/// </summary>
public static class RedPenDistortion
{
    /// <summary>发话方升级判定的信任门槛：低于该值才算「双方信任不足」。</summary>
    public const int DistrustBelow = 50;

    /// <summary>
    /// Lv.3：接收方处于重度失真（<c>visualStage == 3</c>），且该回合未激活任何滤镜穿透。
    /// Lv.2：接收方处于中度失真（<c>visualStage == 2</c>），或发话方自身 <c>visualStage &gt;= 2</c> 且双方信任 &lt; 50。
    /// 穿透期间（<paramref name="filterPiercingActive"/>）原样显示。
    /// </summary>
    public static DistortionGrade Evaluate(
        PlayerTruthState sender,
        PlayerTruthState receiver,
        AuthoritativeGameState state,
        FilterEngine filter,
        bool filterPiercingActive)
    {
        ArgumentNullException.ThrowIfNull(sender);
        ArgumentNullException.ThrowIfNull(receiver);
        ArgumentNullException.ThrowIfNull(state);
        ArgumentNullException.ThrowIfNull(filter);

        if (filterPiercingActive)
        {
            return DistortionGrade.None;
        }

        var receiverStage = filter.EvaluateVisualStage(receiver);
        if (receiverStage >= 3)
        {
            return DistortionGrade.CorrectionFluid;
        }

        if (receiverStage >= 2)
        {
            return DistortionGrade.RedPen;
        }

        return filter.EvaluateVisualStage(sender) >= 2 && ResolveTrust(sender, receiver, state) < DistrustBelow
            ? DistortionGrade.RedPen
            : DistortionGrade.None;
    }

    /// <summary>
    /// 双方之间的信任：孩子分别看 TRUST_P / TRUST_T；家长 ↔ 老师没有专门的互信指标，
    /// 以该家庭孩子的亲子信任作为家校互信代理。
    /// </summary>
    private static int ResolveTrust(PlayerTruthState sender, PlayerTruthState receiver, AuthoritativeGameState state)
    {
        if (sender.Role == Role.Child && sender.Child is { } fromChild)
        {
            return receiver.Role == Role.Teacher ? fromChild.TrustT : fromChild.TrustP;
        }

        if (receiver.Role == Role.Child && receiver.Child is { } toChild)
        {
            return sender.Role == Role.Teacher ? toChild.TrustT : toChild.TrustP;
        }

        var family = sender.Role == Role.Parent ? sender.Family : receiver.Family;
        return state.FindFamilyMember(family, Role.Child)?.Child?.TrustP ?? 0;
    }
}
