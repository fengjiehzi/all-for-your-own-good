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
    IReadOnlyList<string> PhraseParts);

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
    string TrueEffect);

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
    /// 一条消息的全部收件人。
    /// 轨道 B 只能是家长与老师；轨道 B-Dual 必须按家庭隔离，老师与家长 A 的对话家长 B 不可见；
    /// 轨道 C-Peer 只能是两个孩子。轨道 A 的在场者随节点变化（常规回合两方公屏，R4/R8/R10/R13 三方同屏）。
    /// 骨架：尚未实现。
    /// </summary>
    public static IReadOnlyList<PlayerId> GetRecipients(PlayerTruthState sender, Channel channel, AuthoritativeGameState state) => throw new NotImplementedException();
}

/// <summary>
/// 话术失真转译（docs/04 §4.3、docs/07 §3.1）。在消息路由到接收方时计算通信失真指数。
/// 骨架：尚未实现。
/// </summary>
public static class RedPenDistortion
{
    /// <summary>
    /// Lv.2：接收方处于中度失真，或发话方 ANX_P ≥ 70 / BURNOUT_T ≥ 70 且双方信任 &lt; 50。
    /// Lv.3：接收方处于重度失真，且该回合未激活任何滤镜穿透。
    /// </summary>
    public static DistortionGrade Evaluate(
        PlayerTruthState sender,
        PlayerTruthState receiver,
        AuthoritativeGameState state,
        FilterEngine filter,
        bool filterPiercingActive) => throw new NotImplementedException();
}
