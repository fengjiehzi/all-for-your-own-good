using AFYG.GameCore.Contracts;

namespace AFYG.Client.Drama;

/// <summary>情景剧生活场景地点。</summary>
public enum DramaLocation
{
    /// <summary>高一教室 · 家长会散场与走廊。</summary>
    Classroom = 0,

    /// <summary>客厅餐桌 · 晚饭摊牌与成绩单。</summary>
    LivingRoom = 1,

    /// <summary>深夜卧室 · 台灯书桌与带锁抽屉。</summary>
    BedroomNight = 2,

    /// <summary>夜晚教师办公室 · 红笔花名册与工作手机。</summary>
    TeacherOffice = 3,
}

/// <summary>在场说话或站位角色。</summary>
public enum ActorId
{
    None = 0,
    Parent = 1,
    Child = 2,
    Teacher = 3,
}

/// <summary>人物情绪神态，驱动立绘表情与肢体细节。</summary>
public enum ActorMood
{
    Calm = 0,
    Tense = 1,
    Hurt = 2,
    Exhausted = 3,
    Warm = 4,
}

/// <summary>舞台站位槽位。</summary>
public enum StageSlot
{
    Left = 0,
    Center = 1,
    Right = 2,
}

/// <summary>舞台上单个角色的出场配置。</summary>
public sealed record ActorPlacement(
    ActorId Actor,
    StageSlot Slot,
    ActorMood Mood,
    bool IsSpeaking = false);

/// <summary>
/// 红笔失真动态转译配置（对应 docs/04 §4.3 与 docs/07 §3.1）：
/// 当本端视觉异化等级达到 <see cref="TriggerMinStage"/> 时，先正常打出原话，
/// 短暂停顿后把 <see cref="OriginalSegment"/> 以红笔删除线划掉，并叠出 <see cref="DistortedAnnotation"/>。
/// </summary>
public sealed record DramaRedPenOverlay(
    int TriggerMinStage,
    string OriginalSegment,
    string DistortedAnnotation);

/// <summary>三方隐藏指标与状态增量（绝不直接暴露给对手端UI）。</summary>
public sealed record DramaStatDeltas(
    int San = 0,
    int Self = 0,
    int Sta = 0,
    int TrustP = 0,
    int TrustT = 0,
    int Trauma = 0,
    int FundK = 0,
    int AnxP = 0,
    int EmpP = 0,
    int ExtP = 0,
    int KpiT = 0,
    int BurnoutT = 0,
    int IdealT = 0);

/// <summary>玩家可选择的对话或行动分支。</summary>
public sealed record DramaChoice(
    string Id,
    string StyleTag,
    string Label,
    string SubHint,
    DramaStatDeltas Deltas,
    string NextBeatId,
    string ReplayTruthNote,
    string SfxId = "sfx_paper_flip_card");

/// <summary>情景剧的单个演出节拍（Scene Beat）。</summary>
public sealed record DramaBeat(
    string Id,
    string SceneTitle,
    DramaLocation Location,
    IReadOnlyList<ActorPlacement> Actors,
    ActorId Speaker,
    string Line,
    string? Subtext = null,
    DramaRedPenOverlay? RedPen = null,
    string? PropCardTitle = null,
    string? PropCardBody = null,
    IReadOnlyList<DramaChoice>? Choices = null,
    string? NextBeatId = null,
    bool IsEndingSummary = false,
    string? SfxId = null);

/// <summary>当前端合法可见的自身单端指标条目（严禁包含他方真值）。</summary>
public sealed record VisibleStatItem(
    string Code,
    string Name,
    int Value,
    int LastDelta,
    string Suffix = "");

/// <summary>幕末《剥除滤镜真相对照》记录项。</summary>
public sealed record DramaReplayEntry(
    string SceneTitle,
    string SpeakerName,
    string ChoiceStyle,
    string SpokenOrHeardLine,
    string? RedPenHeard,
    string UnderlyingTruth);
