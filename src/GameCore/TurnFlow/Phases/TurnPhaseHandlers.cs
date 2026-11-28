using AFYG.GameCore.Actions;
using AFYG.GameCore.Authority;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.State;

namespace AFYG.GameCore.TurnFlow.Phases;

/// <summary>
/// 阶段 1 · 通报与外部压迫（docs/01 §3.2、docs/03 §3.4、docs/05 §0）。
/// 骨架：尚未实现。
/// </summary>
public sealed class SystemPhaseHandler() : TurnPhaseHandler(TurnPhase.System)
{
    /// <summary>
    /// TODO：
    /// 1. 发放工资、扣除刚性开销，按节点钩子注入外部压迫（推高 EXT_P / ANX_P / BURNOUT_T）。
    /// 2. 播报固定节点事件（R1–R12，docs/05 §1），按回合窗口与数值前提抽取 1 张随机事件注入（EVT-01–EVT-24）。
    /// 3. 生成 NPC 参照系通报（「林思远」成绩并排、「表哥陈子轩」在 R2/R4/R6/R10/R13 的动态）。
    /// </summary>
    public override void OnEntered(TurnPhaseContext context)
    {
    }

    /// <summary>TODO：带分支的节点事件（如 R3 选科、R7 家庭黑天鹅）在此提交单次抉择。</summary>
    public override IntentResult OnIntent(PlayerId player, PlayerIntent intent, TurnPhaseContext context) => IntentResult.Ok;

    /// <summary>TODO：有待选分支时自动选择「默认保守/顺从惯性选项」。</summary>
    public override void OnTimeout(TurnPhaseContext context)
    {
    }
}

/// <summary>
/// 阶段 2 · 双轨沟通与试探（docs/04 §3、§4）。
/// 骨架：尚未实现。
/// </summary>
public sealed class CommunicationPhaseHandler() : TurnPhaseHandler(TurnPhase.Communication)
{
    /// <summary>
    /// TODO：
    /// 1. 按节点确定轨道 A 形态（常规回合家长 + 孩子两方公屏；R4/R8/R10/R13 三方同屏）。
    /// 2. 发牌：每回合各抽 4 张话术卡 + 常驻基础防御卡。
    /// 3. 话术卡 / 结构化短语 / 微交互经 ChannelRouter 路由，并做红笔失真转译。
    /// </summary>
    public override void OnEntered(TurnPhaseContext context)
    {
    }

    /// <summary>
    /// TODO：校验轨道收发权限与分层限流（D-02：带数值话术卡上限 2 张，无数值贴纸/短语另限 2 次，总消息上限 4 条，冷却 3s）后路由消息。
    /// </summary>
    public override IntentResult OnIntent(PlayerId player, PlayerIntent intent, TurnPhaseContext context) => IntentResult.Ok;

    /// <summary>TODO：强制切断所有聊天输入、丢弃草稿；老师仍在私聊输入中则记「未回复」（家长 ANX_P +3）。</summary>
    public override void OnTimeout(TurnPhaseContext context)
    {
    }
}

/// <summary>
/// 阶段 3 · 暗置规划（docs/01 §3.2、docs/02 §1.2）。
/// 骨架：只登记暗置方案，AP 合法性与师资大盘底线尚未校验。
/// </summary>
public sealed class SecretActionPhaseHandler() : TurnPhaseHandler(TurnPhase.SecretAction)
{
    /// <summary>
    /// TODO：校验总消耗不超过可用 AP（孩子 STA &lt; 30 时为 2 AP）、老师至少留 1 AP 给全班大盘，
    /// 以及卡牌是否可用（债务危机封锁耗钱牌等）。校验未实现前一律放行。
    /// </summary>
    public override IntentResult OnIntent(PlayerId player, PlayerIntent intent, TurnPhaseContext context)
    {
        if (intent is LockActions lockActions)
        {
            context.State.SetSecretPlan(new SecretPlan(player, lockActions.Slots, IsLocked: true));
        }

        return IntentResult.Ok;
    }

    /// <summary>
    /// TODO：未点「封存提交」时保留已放卡槽，剩余空 AP 填零大额开销/零创伤基础默认保守牌（D-03：家长日常照料、
    /// 孩子常规自习且 STA &lt; 30 自动补休整、老师首 1 AP 必保 ACT-T01）；断线/AFK 托管才启用 Utility AI。
    /// </summary>
    public override void OnTimeout(TurnPhaseContext context)
    {
    }
}

/// <summary>
/// 阶段 4 · 明置翻牌与冲突结算（docs/01 §4）。
/// 骨架：尚未实现。
/// </summary>
public sealed class RevealPhaseHandler() : TurnPhaseHandler(TurnPhase.RevealAndResolution)
{
    /// <summary>TODO：解封暗置槽位，按 P1→P4 优先级逐张翻牌，执行 ActionResolver 的冲突判定矩阵 C-01–C-08。</summary>
    public override void OnEntered(TurnPhaseContext context)
    {
    }

    /// <summary>TODO：10 秒对质二选一；超时默认「沉默低头」（孩子 SAN -4、TRUST_P -4，家长 ANX_P +5）。</summary>
    public override IntentResult OnIntent(PlayerId player, PlayerIntent intent, TurnPhaseContext context) => IntentResult.Ok;
}

/// <summary>
/// 阶段 5 · 学业/大考结算（docs/03 §3.1–§3.2）。
/// 骨架：尚未实现。
/// </summary>
public sealed class ExamPhaseHandler() : TurnPhaseHandler(TurnPhase.ExamAndRanking)
{
    /// <summary>TODO：按公式结算 ACA / MOD / RANK，打印拟物成绩单；R2/R4/R8/R10–R12 附带重点红笔圈注。</summary>
    public override void OnEntered(TurnPhaseContext context)
    {
    }
}

/// <summary>
/// 阶段 6 · 余韵与认知滤镜更新（docs/01 §3.2、docs/04 §2.1）。
/// 骨架：尚未实现。
/// </summary>
public sealed class AftermathPhaseHandler() : TurnPhaseHandler(TurnPhase.Aftermath)
{
    /// <summary>TODO：重新评估各方下一回合的滤镜等级；检定 SAN = 0 与 FUND &lt; 0K；下发己方可见的内心独白/日记碎片。</summary>
    public override void OnEntered(TurnPhaseContext context)
    {
    }

    /// <summary>TODO：WriteDiary 写入加密日记（0 AP，每回合 1 条），供 R13 真相揭晓复盘调用。</summary>
    public override IntentResult OnIntent(PlayerId player, PlayerIntent intent, TurnPhaseContext context) => IntentResult.Ok;
}

/// <summary>默认的阶段处理器装配。实现某个阶段时，只替换这里对应的那一项。</summary>
public static class TurnPhaseHandlers
{
    /// <summary>按 R1–R12 的 6 个阶段各提供一个处理器。</summary>
    public static IReadOnlyList<ITurnPhaseHandler> CreateDefault() =>
    [
        new SystemPhaseHandler(),
        new CommunicationPhaseHandler(),
        new SecretActionPhaseHandler(),
        new RevealPhaseHandler(),
        new ExamPhaseHandler(),
        new AftermathPhaseHandler(),
    ];
}
