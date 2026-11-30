using System.Text.Json.Serialization;
using AFYG.GameCore.Authority;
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
/// </summary>
public sealed class EndingResolver : IEpilogueResolver
{
    /// <inheritdoc />
    public EndingVerdict? Resolve(AuthoritativeGameState state, VolunteerOutcome outcome)
    {
        ArgumentNullException.ThrowIfNull(state);
        ArgumentNullException.ThrowIfNull(outcome);

        var family = state.PrimaryFamily;
        var child = state.FindFamilyMember(family, Role.Child)?.Child;
        var parent = state.FindFamilyMember(family, Role.Parent)?.Parent;
        var teacher = state.GetTeacher().Teacher;
        if (child is null || parent is null || teacher is null)
        {
            return null;
        }

        var dropped = state.EarlyCollapse || state.IsFamilyDropout(family);
        var score = dropped ? 0 : state.ScoreGaokao ?? 0;

        // 第一层：三方独立胜负（docs/06 §2.1）。
        var winChild = !dropped
            && child.San >= Rules.WinConditions.ChildWinSanAt
            && child.Self >= Rules.WinConditions.ChildWinSelfAt
            && child.Trauma <= Rules.WinConditions.ChildWinTraumaMax
            && (score >= Rules.ScoreLines.FirstTier || (outcome.OptionSelfSubmitted && !outcome.ParentForceLocked));

        var track = ParentWinTrack.None;
        if (!dropped && parent.FundK >= Rules.Parent.FundDebtBelow)
        {
            if (score >= Rules.ScoreLines.FirstTier
                && child.TrustP >= Rules.WinConditions.ParentTrack2TrustAt
                && parent.EmpP >= Rules.WinConditions.ParentTrack2EmpAt
                && !outcome.ParentForceLocked)
            {
                track = ParentWinTrack.P2_FamilyAwakening;
            }
            else if (score >= Rules.ScoreLines.C985)
            {
                track = ParentWinTrack.P1_PrestigeScore;
            }
        }

        var winParent = track != ParentWinTrack.None;
        var winTeacher = !dropped && teacher.KpiT >= Rules.Teacher.KpiWinAt;

        // 第二层：格内光谱细分（docs/06 §2.2、§2.3）。
        var combination = EndingCatalog.ToWinCombination(winChild, winParent, winTeacher);
        var ending = combination switch {
            WinCombination.Comb1_AllWin => track == ParentWinTrack.P2_FamilyAwakening ? EndingId.END_1 : EndingId.END_6B,
            WinCombination.Comb2_AllLose => dropped
                ? EndingId.END_2A
                : parent.FundK < Rules.Parent.FundDebtBelow ? EndingId.END_2B : EndingId.END_2C,
            WinCombination.Comb3_ChildOnly => EndingId.END_3,
            WinCombination.Comb4_ParentOnly => EndingId.END_4,
            WinCombination.Comb5_TeacherOnly => teacher.KpiT >= Rules.Teacher.KpiHighPerfAt && teacher.IdealT <= Rules.Teacher.IdealLowAt
                ? EndingId.END_5A
                : EndingId.END_5B,
            WinCombination.Comb6_ParentTeacher => score >= Rules.ScoreLines.Top2
                && (child.Self <= Rules.WinConditions.HollowSelfAt
                    || child.San < Rules.Child.SanAphasiaBelow
                    || child.Trauma >= Rules.WinConditions.HollowTraumaAt)
                    ? EndingId.END_6A
                    : EndingId.END_6B,
            WinCombination.Comb7_ChildParent => EndingId.END_7,
            _ => EndingId.END_8,
        };

        return new EndingVerdict(
            NodeId.R13,
            "Epilogue_Settlement",
            score,
            new EndingVerdicts(winChild, winParent, track, winTeacher),
            combination,
            ending.Get().Spectrum,
            ending,
            TruthTimelineUnlocked: false);
    }
}

/// <summary>
/// R13 终章流程（docs/06 §1）：成绩放榜与底线核定 → 60 秒志愿填报锁死博弈 → 双层结局判定 → 真相揭晓复盘 → 十年后回响。
/// 权威端只按子阶段推进与结算，演出时长由 <see cref="Advance"/> 携带的权威时钟驱动；
/// 超时兜底按 50–60s 放手门槛决定孩子草稿是否成立。
/// </summary>
public static class EpilogueFlow
{
    private const int VolunteerLockInSeconds = 60;

    private const int SettlementSeconds = 8;

    private const int TruthReviewSeconds = 30;

    private const int DefaultLetGoThreshold = 55;

    private const int EndorsedLetGoThreshold = 45;

    /// <summary>受理终章意图：提交志愿倾向、强改锁死、老师背书。</summary>
    public static IntentResult Submit(AuthoritativeGameState state, IEpilogueResolver resolver, PlayerId player, PlayerIntent intent)
    {
        ArgumentNullException.ThrowIfNull(state);
        ArgumentNullException.ThrowIfNull(resolver);
        ArgumentNullException.ThrowIfNull(intent);

        if (state.Node != NodeId.R13)
        {
            return IntentResult.Reject($"当前不在 R13 终章（{state.Node}）。");
        }

        if (state.EpilogueStage != EpilogueStage.VolunteerLockIn)
        {
            return IntentResult.Reject($"终章当前处于 {state.EpilogueStage}，不接受志愿博弈意图。");
        }

        if (state.FindPlayer(player) is not { } truth)
        {
            return IntentResult.Reject($"对局中不存在玩家 {player}。");
        }

        if (state.IsPlayerFrozen(player))
        {
            return IntentResult.Reject("该家庭已停摆冻结，不再参与志愿博弈。");
        }

        return intent switch {
            SubmitVolunteerOption option => HandleSubmitOption(state, truth, option),
            ForceLockVolunteer => HandleForceLock(state, truth),
            EndorseVolunteer endorsement => HandleEndorse(state, truth, endorsement),
            _ => IntentResult.Reject($"{intent.GetType().Name} 不是 R13 志愿博弈的合法意图。"),
        };
    }

    /// <summary>推进终章时钟，按三段式与超时兜底流转子阶段。</summary>
    public static void Advance(AuthoritativeGameState state, IEpilogueResolver resolver, TimeSpan delta)
    {
        ArgumentNullException.ThrowIfNull(state);
        ArgumentNullException.ThrowIfNull(resolver);

        if (state.Node != NodeId.R13 || delta <= TimeSpan.Zero)
        {
            return;
        }

        state.GameTime += delta;

        // 一次大步长可以连续越过多个演出子阶段；下一阶段的截止时刻从上一截止时刻顺延，
        // 否则大步长会把后续子阶段的起点一起推到“现在”。上限只是防御性护栏。
        for (var guard = 0; guard < 8; guard++)
        {
            if (state.EpilogueStage is not { } stage || stage == EpilogueStage.Echo || state.PhaseDeadline is not { } deadline || state.GameTime < deadline)
            {
                return;
            }

            switch (stage)
            {
                case EpilogueStage.ScoreReveal:
                    Enter(state, EpilogueStage.VolunteerLockIn, VolunteerLockInSeconds, deadline);
                    break;

                case EpilogueStage.VolunteerLockIn:
                    Settle(state, resolver);
                    Enter(state, EpilogueStage.Settlement, SettlementSeconds, deadline);
                    break;

                case EpilogueStage.Settlement:
                    Enter(state, EpilogueStage.TruthReview, TruthReviewSeconds, deadline);
                    break;

                default:
                    Enter(state, EpilogueStage.Echo, seconds: null, deadline);
                    break;
            }
        }
    }

    private static IntentResult HandleSubmitOption(AuthoritativeGameState state, PlayerTruthState truth, SubmitVolunteerOption option)
    {
        if (truth.Role != Role.Child)
        {
            return IntentResult.Reject("只有孩子可以提交志愿草稿。");
        }

        if (state.VolunteerDraftSelf is not null)
        {
            return IntentResult.Reject("本局志愿草稿已提交，不能重复提交。");
        }

        // SELF = 0 的空心工具人面板自动锁死为顺从方向（docs/06 §1.2）。
        state.VolunteerDraftSelf = option.OptionSelf && truth.Child!.Self > 0;
        state.Touch();
        return IntentResult.Ok;
    }

    private static IntentResult HandleForceLock(AuthoritativeGameState state, PlayerTruthState truth)
    {
        if (truth.Role != Role.Parent)
        {
            return IntentResult.Reject("只有家长可以发动强改锁死志愿。");
        }

        if (state.VolunteerForceLocked)
        {
            return IntentResult.Reject("强改锁死已经发动过。");
        }

        if (state.VolunteerDraftSelf != true)
        {
            return IntentResult.Reject("孩子尚未提交自主志愿，无法强改锁死。");
        }

        var child = state.FindFamilyMember(truth.Family, Role.Child)?.Child;
        if (child is null)
        {
            return IntentResult.Reject("该家长所属家庭没有孩子。");
        }

        child.Trauma = Math.Clamp(child.Trauma + 2, 0, 10);
        child.TrustP = Math.Clamp(child.TrustP - 30, 0, 100);
        child.Self = Math.Clamp(child.Self - 20, 0, 100);
        child.San = Math.Max(1, child.San - 15);

        state.VolunteerForceLocked = true;
        state.Touch();
        return IntentResult.Ok;
    }

    private static IntentResult HandleEndorse(AuthoritativeGameState state, PlayerTruthState truth, EndorseVolunteer endorsement)
    {
        if (truth.Role != Role.Teacher)
        {
            return IntentResult.Reject("只有老师可以背书志愿建议。");
        }

        if (state.TeacherEndorsedRespect is not null)
        {
            return IntentResult.Reject("本局背书已经打出，不能重复选择。");
        }

        if (endorsement.RespectStudent)
        {
            if (truth.Teacher!.IdealT < Rules.Teacher.EndorseRespectIdealAt)
            {
                return IntentResult.Reject($"IDEAL_T 低于 {Rules.Teacher.EndorseRespectIdealAt}，无法打出《尊重学生志向背书》。");
            }
        }
        else
        {
            truth.Teacher!.KpiT = Math.Clamp(truth.Teacher.KpiT + Rules.Teacher.EndorseRateKpiGain, 0, 100);
        }

        state.TeacherEndorsedRespect = endorsement.RespectStudent;
        state.Touch();
        return IntentResult.Ok;
    }

    private static void Settle(AuthoritativeGameState state, IEpilogueResolver resolver)
    {
        var outcome = BuildOutcome(state);
        var verdict = resolver.Resolve(state, outcome);
        state.Volunteer = outcome;
        if (verdict is null)
        {
            return;
        }

        state.Verdict = verdict;
        state.EndingId = verdict.EndingId;
        state.EchoCardIds = [
            EchoCardPicker.Pick(EchoCardSubject.Child, verdict.EndingId, state),
            EchoCardPicker.Pick(EchoCardSubject.Parent, verdict.EndingId, state),
            EchoCardPicker.Pick(EchoCardSubject.Teacher, verdict.EndingId, state),
        ];
    }

    /// <summary>50–60s 超时兜底：满足放手门槛则按孩子草稿提交，否则滑档为顺从方向。</summary>
    private static VolunteerOutcome BuildOutcome(AuthoritativeGameState state)
    {
        if (state.EarlyCollapse)
        {
            return new VolunteerOutcome(EarlyCollapse: true, OptionSelfSubmitted: false, ParentForceLocked: state.VolunteerForceLocked);
        }

        if (state.VolunteerForceLocked)
        {
            return new VolunteerOutcome(EarlyCollapse: false, OptionSelfSubmitted: false, ParentForceLocked: true);
        }

        var family = state.PrimaryFamily;
        var child = state.FindFamilyMember(family, Role.Child)?.Child;
        var parent = state.FindFamilyMember(family, Role.Parent)?.Parent;
        if (state.VolunteerDraftSelf is not true || child is null || parent is null)
        {
            return new VolunteerOutcome(EarlyCollapse: false, OptionSelfSubmitted: false, ParentForceLocked: false);
        }

        var threshold = state.TeacherEndorsedRespect == true ? EndorsedLetGoThreshold : DefaultLetGoThreshold;
        var letGo = child.TrustP >= threshold && parent.EmpP >= threshold;
        return new VolunteerOutcome(EarlyCollapse: false, OptionSelfSubmitted: letGo, ParentForceLocked: false);
    }

    private static void Enter(AuthoritativeGameState state, EpilogueStage stage, int? seconds, TimeSpan startedAt)
    {
        state.EpilogueStage = stage;
        state.PhaseDeadline = seconds is { } value ? startedAt + TimeSpan.FromSeconds(value) : null;
        state.ClearReady();
        state.Touch();
    }
}

/// <summary>回响卡的适用主体。</summary>
public enum EchoCardSubject
{
    /// <summary>孩子：ECHO-K01–K03。</summary>
    Child = 0,

    /// <summary>家长：ECHO-P01–P03。</summary>
    Parent = 1,

    /// <summary>老师：ECHO-T01–T03。</summary>
    Teacher = 2,
}

/// <summary>十年后代际回响卡片（docs/06 §6）。每个主体各抽 1 张，共 3 张。</summary>
public static class EchoCardPicker
{
    /// <summary>按终局结局与终局数值，为某个主体抽取 1 张回响卡编号。</summary>
    public static string Pick(EchoCardSubject subject, EndingId ending, AuthoritativeGameState state)
    {
        ArgumentNullException.ThrowIfNull(state);

        var family = state.PrimaryFamily;
        var child = state.FindFamilyMember(family, Role.Child)?.Child;
        var parent = state.FindFamilyMember(family, Role.Parent)?.Parent;
        var teacher = state.GetTeacher().Teacher;
        var verdicts = state.Verdict?.Verdicts;

        return subject switch {
            EchoCardSubject.Child => PickChild(ending, child, verdicts),
            EchoCardSubject.Parent => PickParent(ending, parent),
            _ => PickTeacher(ending, child, teacher, verdicts),
        };
    }

    private static string PickChild(EndingId ending, ChildTruth? child, EndingVerdicts? verdicts)
    {
        var trauma = child?.Trauma ?? 0;
        var self = child?.Self ?? 0;
        if (ending is EndingId.END_6A or EndingId.END_6B || (trauma >= 4 && self <= 35))
        {
            return "ECHO-K01";
        }

        return verdicts?.WinChild == true ? "ECHO-K03" : "ECHO-K02";
    }

    private static string PickParent(EndingId ending, ParentTruth? parent)
    {
        var emp = parent?.EmpP ?? 0;
        if (ending is EndingId.END_1 or EndingId.END_7 && emp >= Rules.WinConditions.ParentTrack2EmpAt)
        {
            return "ECHO-P03";
        }

        return ending is EndingId.END_4 or EndingId.END_5A or EndingId.END_5B or EndingId.END_6A or EndingId.END_6B
            ? "ECHO-P02"
            : "ECHO-P01";
    }

    private static string PickTeacher(EndingId ending, ChildTruth? child, TeacherTruth? teacher, EndingVerdicts? verdicts)
    {
        if (ending is EndingId.END_5A or EndingId.END_6A || (teacher?.IdealT ?? 0) <= Rules.Teacher.IdealLowAt)
        {
            return "ECHO-T01";
        }

        if (ending is EndingId.END_1 or EndingId.END_8 || (verdicts?.WinTeacher == true && (child?.TrustT ?? 0) >= 70))
        {
            return "ECHO-T03";
        }

        return verdicts?.WinTeacher == false ? "ECHO-T02" : "ECHO-T01";
    }
}
