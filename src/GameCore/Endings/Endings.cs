using System.Text.Json.Serialization;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.State;

namespace AFYG.GameCore.Endings;

/// <summary>三方独立胜负与家长胜利轨道。</summary>
public sealed record EndingVerdicts(
    [property: JsonPropertyName("WIN_C")] bool WinChild,
    [property: JsonPropertyName("WIN_P")] bool WinParent,
    [property: JsonPropertyName("parentWinTrack")] ParentWinTrack ParentWinTrack,
    [property: JsonPropertyName("WIN_T")] bool WinTeacher);

/// <summary>双层终局结算视图（docs/08 §2.3 的 JSON 样例）。</summary>
public sealed record EndingVerdict(
    [property: JsonPropertyName("round")] NodeId Round,
    [property: JsonPropertyName("phase")] string Phase,
    [property: JsonPropertyName("scoreGaokao")] int ScoreGaokao,
    [property: JsonPropertyName("verdicts")] EndingVerdicts Verdicts,
    [property: JsonPropertyName("winCombination")] WinCombination WinCombination,
    [property: JsonPropertyName("endingSpectrum")] EndingSpectrum EndingSpectrum,
    [property: JsonPropertyName("endingId")] EndingId EndingId,
    [property: JsonPropertyName("truthTimelineUnlocked")] bool TruthTimelineUnlocked);

/// <summary>志愿锁死博弈的结局，供结局判定使用。</summary>
/// <param name="EarlyCollapse">是否因 SAN = 0 提前熔断（缺考，Score_gaokao = 0，跳过志愿博弈）。</param>
/// <param name="OptionSelfSubmitted">孩子是否成功提交自主志愿 Option_Self。</param>
/// <param name="ParentForceLocked">家长是否发动强改锁死。</param>
public sealed record VolunteerOutcome(bool EarlyCollapse, bool OptionSelfSubmitted, bool ParentForceLocked);

/// <summary>双层结局判定器的抽象，便于宿主在实现落地前以空实现装配整条流水线。</summary>
public interface IEpilogueResolver
{
    /// <summary>按 docs/06 §2 判定双层结局。无法判定时返回 null。</summary>
    EndingVerdict? Resolve(AuthoritativeGameState state, VolunteerOutcome outcome);
}

/// <summary>
/// 双层结局判定（docs/06 §2、README §4.4）。
/// 第一层：WIN_C / WIN_P / WIN_T → 1–8 阵营胜负归属；第二层：格内细分 → 12 个标准结局。
/// docs/06 §6.3 给出了 12 个结局各自的「典型数值可行域锚点」，可直接作为验收测试用例。
/// 骨架：尚未实现。
/// </summary>
public sealed class EndingResolver : IEpilogueResolver
{
    /// <inheritdoc />
    public EndingVerdict? Resolve(AuthoritativeGameState state, VolunteerOutcome outcome) => throw new NotImplementedException();
}

/// <summary>
/// R13 终章流程（docs/06 §1）：成绩放榜与底线核定 → 60 秒志愿填报锁死博弈 → 双层结局判定 → 真相揭晓复盘 → 十年后回响。
/// 三段式：0–25s 意见亮牌、25–50s 签字或强改锁死、50–60s 超时兜底。
/// 骨架：尚未实现。落地前 <see cref="Authority.GameAuthority"/> 对 R13 的全部意图一律拒绝，真相时间轴保持锁定。
/// </summary>
public static class EpilogueFlow
{
    /// <summary>受理终章意图：提交志愿倾向、强改锁死、老师背书。</summary>
    public static Authority.IntentResult Submit(AuthoritativeGameState state, IEpilogueResolver resolver, PlayerId player, Authority.PlayerIntent intent) => throw new NotImplementedException();

    /// <summary>推进终章时钟，按三段式与超时兜底流转子阶段。</summary>
    public static void Advance(AuthoritativeGameState state, IEpilogueResolver resolver, TimeSpan delta) => throw new NotImplementedException();
}

/// <summary>回响卡的适用主体。</summary>
public enum EchoCardSubject
{
    /// <summary>孩子：ECHO-K01–K03。</summary>
    Child = 0,

    /// <summary>家长：ECHO-P01–P03。</summary>
    Parent = 1,

    /// <summary>老师：ECHO-T01–T03。</summary>
}

/// <summary>十年后代际回响卡片（docs/06 §6）。每个主体各抽 1 张，共 3 张。骨架：尚未实现。</summary>
public static class EchoCardPicker
{
    /// <summary>按终局结局与终局数值，为某个主体抽取 1 张回响卡编号。</summary>
    public static string Pick(EchoCardSubject subject, EndingId ending, AuthoritativeGameState state) => throw new NotImplementedException();
}
