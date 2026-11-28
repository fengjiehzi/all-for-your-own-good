using AFYG.GameCore.Communication;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Projection;

namespace AFYG.GameCore.Governance;

/// <summary>会话连接状态（docs/08 §3.1、D-07）。枚举成员名即协议字符串。</summary>
public enum ConnectionState
{
    /// <summary>0–5s 正常心跳内：正常在线态。</summary>
    Online = 0,

    /// <summary>5–15s 无心跳：其余玩家顶部显示黄色信号弱角标，计时器照常走时。</summary>
    Connection_Unstable = 1,

    /// <summary>15–180s 断开：保留席位，由轻量 Utility AI 暂代提交。</summary>
    Disconnected_AITakeover = 2,

    /// <summary>180s 内回归：校验身份后下发当前 ProjectedView 与最近 2 回合聊天与阶段记录。</summary>
    Rehydrating = 3,

    /// <summary>超过 180s 未归：AI 永久接管直至本局结束，匹配局扣除信誉分（单局至多一次 -15）。</summary>
    Abandoned_Permanent = 4,
}

/// <summary>会话与治理的契约数值（docs/08 §3、D-02 / D-07）。</summary>
public static class GovernanceRules
{
    /// <summary>心跳检测（0–5s Online / 5–15s Unstable / 15–180s AI Takeover / &gt;180s Abandoned）。</summary>
    public static class Heartbeat
    {
        /// <summary>无心跳达到 5s 后标记为连接不稳（<see cref="ConnectionState.Connection_Unstable"/>）。</summary>
        public static readonly TimeSpan UnstableAfter = TimeSpan.FromSeconds(5);

        /// <summary>无心跳达到 15s 后转入离线 AI 暂代托管（<see cref="ConnectionState.Disconnected_AITakeover"/>）。</summary>
        public static readonly TimeSpan TakeoverAfter = TimeSpan.FromSeconds(15);

        /// <summary>断开后保留席位多久（180s 后转入永久放弃）。</summary>
        public static readonly TimeSpan ReconnectWindow = TimeSpan.FromSeconds(180);

        /// <summary>重连时补发的最近回合聊天与阶段记录条数。</summary>
        public const int RehydratedRoundCount = 2;
    }

    /// <summary>消极挂机判定（AFK Strike，D-07 / T-16）。</summary>
    public static class Afk
    {
        /// <summary>连续多少个完整回合阶段 2 零发言且阶段 3 全靠超时补牌触发强制确认弹窗。</summary>
        public const int StrikeRounds = 2;

        /// <summary>强制确认弹窗的时限（10s 内未点击即记 1 次 AFK_Strike）。</summary>
        public static readonly TimeSpan ConfirmWindow = TimeSpan.FromSeconds(10);

        /// <summary>第 1 次 AFK_Strike：仅单回合暂代托管，下一回合允许玩家手动点击恢复控制。</summary>
        public const int TempTakeoverStrike = 1;

        /// <summary>累计达到 2 次 AFK_Strike：转永久强托管直至本局结束，并在匹配局扣除 -15 信誉分。</summary>
        public const int StrikeThreshold = 2;
    }

    /// <summary>路人局信誉分（TrustScore，仅 Mode B 官方匹配局计分，Mode A 好友局不计分；D-07 / T-19）。</summary>
    public static class TrustScore
    {
        /// <summary>信誉分下限。</summary>
        public const int Min = 0;

        /// <summary>信誉分上限。</summary>
        public const int Max = 100;

        /// <summary>初始分，也是满分。</summary>
        public const int Initial = 100;

        /// <summary>每正常打完 1 局恢复。</summary>
        public const int CompleteMatchBonus = 3;

        /// <summary>每次获赞额外加分。</summary>
        public const int LikeBonus = 2;

        /// <summary>单局点赞加分上限（+4，兼容 5 人局防刷分）。</summary>
        public const int MaxLikeBonusPerMatch = 4;

        /// <summary>主动强退、超 180s 掉线或 AFK_Strike ≥ 2 的扣分。</summary>
        public const int Penalty = -15;

        /// <summary>同一对局内同一玩家至多触发一次 -15 扣分（不与流局惩罚叠加）。</summary>
        public const int MaxPenaltyCountPerMatch = 1;

        /// <summary>低于此分只允许进入低信誉匹配池。</summary>
        public const int LowPoolBelow = 70;

        /// <summary>渐进匹配冷却：首次 15 分钟 → 二次 60 分钟 → 三次 24 小时。</summary>
        public static readonly IReadOnlyList<TimeSpan> Cooldowns =
        [
            TimeSpan.FromMinutes(15),
            TimeSpan.FromHours(1),
            TimeSpan.FromHours(24),
        ];

        /// <summary>按 [0, 100] 严格钳位信誉分。</summary>
        public static int Clamp(int score) => Math.Clamp(score, Min, Max);
    }

    /// <summary>
    /// 阶段 2 分层限流规则（统一裁定基线 D-02）：
    /// 带数值话术卡上限 2 张（1 主 + 1 免费反制），无数值微交互贴纸/短语另限 2 次，总发送消息硬上限 4 条，全局发送冷却 3s。
    /// </summary>
    public static class ScriptCardRateLimit
    {
        /// <summary>每回合带数值话术卡上限（1 主 + 1 免费反制）。</summary>
        public const int MaxValuedCardsPerRound = 2;

        /// <summary>每回合无数值微交互贴纸与结构化短语另限次数。</summary>
        public const int MaxNonValuedMessagesPerRound = 2;

        /// <summary>每回合总发送消息硬上限（带数值话术卡 + 无数值贴纸/短语合计）。</summary>
        public const int MaxTotalMessagesPerRound = 4;

        /// <summary>与 <see cref="MaxTotalMessagesPerRound"/> 等价（保留旧常量名以维持向后兼容）。</summary>
        public const int MaxPerRoundByDoc08 = MaxTotalMessagesPerRound;

        /// <summary>全局发送冷却间隔（3s）。</summary>
        public static readonly TimeSpan Cooldown = TimeSpan.FromSeconds(3);
    }

    /// <summary>
    /// 不可抗力提前休止（Graceful Early Abort，D-07 / T-18）：
    /// R0 任意掉线超时直接无损流局；R1–R4 3 人局须剩余 2/2 全票，5 人局须剩余在线 ≥ 3/4（班主任永久掉线 ≥ 2/4）；
    /// 任意幕次仅剩 1 名真人在线时允许随时无责结束。
    /// </summary>
    public static class EarlyAbort
    {
        /// <summary>投票休止可发起的首个节点。</summary>
        public static readonly NodeId FirstNode = NodeId.R1;

        /// <summary>投票休止可发起的末个节点。</summary>
        public static readonly NodeId LastNode = NodeId.R4;

        /// <summary>3 人局第 1 幕流局投票需赞成票数（2/2 全票）。</summary>
        public const int Standard3RequiredVotes = 2;

        /// <summary>5 人局第 1 幕非老师掉线流局投票需赞成票数（≥ 3/4）。</summary>
        public const int Extended5RequiredVotes = 3;

        /// <summary>5 人局第 1 幕唯一班主任永久掉线流局投票需赞成票数（≥ 2/4）。</summary>
        public const int Extended5TeacherAbandonedRequiredVotes = 2;

        /// <summary>任意幕次在线真人降至此数量时允许无责提前结束。</summary>
        public const int SoloHumanAbortThreshold = 1;
    }
}

/// <summary>按视角裁剪后的单回合阶段结算摘要（用于断线重连 Rehydration 补发最近 2 回合记录，T-17）。</summary>
/// <param name="Round">所属节点。</param>
/// <param name="Phase">所属阶段。</param>
/// <param name="Summary">已脱敏/经滤镜裁剪的阶段摘要。</param>
public sealed record RoundPhaseLog(NodeId Round, TurnPhase Phase, string Summary);

/// <summary>玩家重连后应补发的数据：当前裁剪视图 + 最近 2 回合聊天与裁剪阶段记录（docs/08 §3.1、T-17）。</summary>
public sealed record RehydrationPayload(
    ProjectedView View,
    IReadOnlyList<ChatMessage> RecentMessages,
    IReadOnlyList<RoundPhaseLog>? RecentPhaseLogs = null);

/// <summary>
/// 心跳与断线重连跟踪（docs/08 §3.1）。骨架：尚未实现。
/// </summary>
public sealed class SessionTracker
{
    /// <summary>记录一次心跳并返回该玩家当前的连接状态。</summary>
    public ConnectionState OnHeartbeat(PlayerId player, TimeSpan nowSinceStart) => throw new NotImplementedException();

    /// <summary>为重连回归的玩家组装补发数据。</summary>
    public RehydrationPayload BuildRehydrationPayload(PlayerId player) => throw new NotImplementedException();
}
