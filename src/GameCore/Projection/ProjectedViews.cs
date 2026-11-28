using System.Text.Json.Serialization;
using AFYG.GameCore.Authority;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Endings;

namespace AFYG.GameCore.Projection;

/// <summary>
/// 裁剪视图基类（docs/08 §2.2 的 ProjectedView）。属性上的字段名与策划案 JSON 样例逐字一致。
/// <list type="bullet">
/// <item><description>没有出现在这里的字段，客户端永远收不到。</description></item>
/// <item><description>标注为「观察区」的嵌套对象负责承载滤镜后的模糊信息，未经滤镜的原始值不得写入。</description></item>
/// </list>
/// </summary>
[JsonPolymorphic(TypeDiscriminatorPropertyName = "role")]
[JsonDerivedType(typeof(ParentView), "Parent")]
[JsonDerivedType(typeof(ChildView), "Child")]
[JsonDerivedType(typeof(TeacherView), "Teacher")]
public abstract record ProjectedView
{
    /// <summary>当前节点，如 <c>"R4"</c>。</summary>
    [JsonPropertyName("round")]
    public NodeId Round { get; init; }

    /// <summary>当前阶段名，如 <c>"Aftermath"</c>、<c>"Epilogue_Settlement"</c>。</summary>
    [JsonPropertyName("phase")]
    public string Phase { get; init; } = string.Empty;

    /// <summary>本视图所属的玩家编号。</summary>
    [JsonPropertyName("playerId")]
    public int PlayerId { get; init; }

    /// <summary>生成本视图时的状态版本。</summary>
    [JsonPropertyName("revision")]
    public long Revision { get; init; }

    /// <summary>距阶段截止的剩余秒数；无截止时为 null。</summary>
    [JsonPropertyName("phaseEndsInSeconds")]
    public double? PhaseEndsInSeconds { get; init; }

    /// <summary>本视角当前的认知滤镜等级。</summary>
    [JsonPropertyName("biasLevel")]
    public BiasLevel BiasLevel { get; init; }

    /// <summary>本玩家在当前阶段是否已就绪（已点已阅 / 已结束沟通 / 已锁定方案 …）。</summary>
    [JsonPropertyName("isReady")]
    public bool IsReady { get; init; }

    /// <summary>阶段 3 其余玩家的锁定信号；不在阶段 3 时为 null。</summary>
    [JsonPropertyName("lockSignals")]
    public IReadOnlyList<SecretLockSignal>? LockSignals { get; init; }

    /// <summary>R13 终章双层结算视图；进入终章结算前为 null（物理不输出）。</summary>
    [JsonPropertyName("epilogueSettlement")]
    public EndingVerdict? EpilogueSettlement { get; init; }
}

/// <summary>家长端裁剪视图。孩子的 SAN / SELF / TRAUMA、老师的 KPI_T / BURNOUT_T / IDEAL_T / ATTN_T 与 MOD 全部被剔除。</summary>
public sealed record ParentView : ProjectedView
{
    /// <summary>家长自身精确数值。</summary>
    [JsonPropertyName("selfState")]
    public ParentSelfState SelfState { get; init; } = new();

    /// <summary>观察区：经家长滤镜裁剪后的孩子表象。TODO：区间条、失真行为标签、门状态。</summary>
    [JsonPropertyName("childObserved")]
    public ChildObservedByParent? ChildObserved { get; init; }

    /// <summary>观察区：老师的公开通报与未读角标。TODO。</summary>
    [JsonPropertyName("teacherObserved")]
    public TeacherObservedByParent? TeacherObserved { get; init; }
}

/// <summary>家长自身数值。</summary>
public sealed record ParentSelfState
{
    /// <summary>家庭资金（K）。</summary>
    [JsonPropertyName("FUND_K")]
    public decimal FundK { get; init; }

    /// <summary>攀比焦虑。</summary>
    [JsonPropertyName("ANX_P")]
    public int AnxP { get; init; }

    /// <summary>愧疚与共情。</summary>
    [JsonPropertyName("EMP_P")]
    public int EmpP { get; init; }

    /// <summary>外部生存压力。</summary>
    [JsonPropertyName("EXT_P")]
    public int ExtP { get; init; }

    /// <summary>视觉异化等级 0–3（单端独立判定）。</summary>
    [JsonPropertyName("visualStage")]
    public int VisualStage { get; init; }

    /// <summary>归一化压力权重 0.00–1.00（单端独立计算）。</summary>
    [JsonPropertyName("distortionWeight")]
    public double DistortionWeight { get; init; }
}

/// <summary>
/// 家长眼中的孩子。契约注明 <c>sanExact</c> 与 <c>secretItems</c>「物理不输出」，
/// 所以这里根本没有对应属性，而不是置为 null。
/// </summary>
public sealed record ChildObservedByParent
{
    /// <summary>估分区间条，如 <c>"515~540"</c>。阶段 5 结算前为 null。</summary>
    [JsonPropertyName("ACA_Range")]
    public string? AcaRange { get; init; }

    /// <summary>班级排名。延迟揭示：阶段 5 结算后才公布。</summary>
    [JsonPropertyName("RANK")]
    public int? Rank { get; init; }

    /// <summary>失真行为标签，如「态度散漫、回避眼神交流」。</summary>
    [JsonPropertyName("behaviorTag")]
    public string? BehaviorTag { get; init; }

    /// <summary>房门状态，如 <c>"Ajar"</c>。</summary>
    [JsonPropertyName("doorState")]
    public string? DoorState { get; init; }
}

/// <summary>家长眼中的老师。</summary>
public sealed record TeacherObservedByParent
{
    /// <summary>班级群公开通知。</summary>
    [JsonPropertyName("publicNotice")]
    public string? PublicNotice { get; init; }

    /// <summary>微信未读数。</summary>
    [JsonPropertyName("wechatUnreadCount")]
    public int? WechatUnreadCount { get; init; }
}

/// <summary>孩子端裁剪视图。家长的 FUND / ANX_P / EMP_P / EXT_P 与老师的 KPI_T / BURNOUT_T / IDEAL_T 全部被剔除。</summary>
public sealed record ChildView : ProjectedView
{
    /// <summary>孩子自身精确数值。</summary>
    [JsonPropertyName("selfState")]
    public ChildSelfState SelfState { get; init; } = new();

    /// <summary>观察区：孩子滤镜下的家长印象。TODO。</summary>
    [JsonPropertyName("parentObserved")]
    public ParentObservedByChild? ParentObserved { get; init; }

    /// <summary>观察区：孩子对老师关注分配的主观体感（ATTN_T BlurredTagged）。</summary>
    [JsonPropertyName("teacherObserved")]
    public TeacherObservedByChild? TeacherObserved { get; init; }

    /// <summary>考后公开前五榜单（含学霸标杆林思远）；阶段 5 结算前为 null。</summary>
    [JsonPropertyName("topFiveBoard")]
    public IReadOnlyList<TopFiveBoardEntry>? TopFiveBoard { get; init; }

    /// <summary>轨道 C：带锁抽屉里的暗箱物品。</summary>
    [JsonPropertyName("secretDrawer")]
    public SecretDrawerView? SecretDrawer { get; init; }
}

/// <summary>孩子自身数值。</summary>
public sealed record ChildSelfState
{
    /// <summary>心理防线。</summary>
    [JsonPropertyName("SAN")]
    public int San { get; init; }

    /// <summary>自我认同。</summary>
    [JsonPropertyName("SELF")]
    public int Self { get; init; }

    /// <summary>精力值。</summary>
    [JsonPropertyName("STA")]
    public int Sta { get; init; }

    /// <summary>本回合可用行动点：STA &lt; 30 时为 2，否则为 3。</summary>
    [JsonPropertyName("MAX_AP")]
    public int MaxAp { get; init; }

    /// <summary>亲子信任。</summary>
    [JsonPropertyName("TRUST_P")]
    public int TrustP { get; init; }

    /// <summary>师生信任。</summary>
    [JsonPropertyName("TRUST_T")]
    public int TrustT { get; init; }

    /// <summary>创伤烙印层数。</summary>
    [JsonPropertyName("TRAUMA")]
    public int Trauma { get; init; }

    /// <summary>考后成绩估分区间条（ACA BlurredTagged），如 <c>"515~540"</c>；阶段 5 结算前为 null。</summary>
    [JsonPropertyName("ACA_Range")]
    public string? AcaRange { get; init; }

    /// <summary>班级排名（RANK Delayed）；阶段 5 结算后才公布。</summary>
    [JsonPropertyName("RANK")]
    public int? Rank { get; init; }

    /// <summary>考场手感提示。孩子对 MOD 只有模糊体感，TODO。</summary>
    [JsonPropertyName("ACA_FeelTag")]
    public string? AcaFeelTag { get; init; }

    /// <summary>视觉异化等级 0–3（单端独立判定）。</summary>
    [JsonPropertyName("visualStage")]
    public int VisualStage { get; init; }

    /// <summary>归一化压力权重 0.00–1.00（单端独立计算）。</summary>
    [JsonPropertyName("distortionWeight")]
    public double DistortionWeight { get; init; }
}

/// <summary>孩子眼中的家长。</summary>
public sealed record ParentObservedByChild
{
    /// <summary>感知到的语气。</summary>
    [JsonPropertyName("perceivedTone")]
    public string? PerceivedTone { get; init; }

    /// <summary>是否有敲门预警。</summary>
    [JsonPropertyName("doorKnockWarning")]
    public bool DoorKnockWarning { get; init; }
}

/// <summary>孩子眼中的老师关注度（对应 ATTN_T 的 BlurredTagged 可见性）。</summary>
public sealed record TeacherObservedByChild
{
    /// <summary>主观感受到的老师关注标签，如「课堂点名两次，课后未约谈」。</summary>
    [JsonPropertyName("attentionFeelTag")]
    public string? AttentionFeelTag { get; init; }
}

/// <summary>考后公开前五榜单条目（孩子端视图，docs/08 §2.2）。</summary>
public sealed record TopFiveBoardEntry
{
    /// <summary>学生姓名（如「林思远」）。</summary>
    [JsonPropertyName("name")]
    public string Name { get; init; } = string.Empty;

    /// <summary>班级排名。</summary>
    [JsonPropertyName("RANK")]
    public int Rank { get; init; }

    /// <summary>模糊分数区间，如 <c>"585~600"</c>。</summary>
    [JsonPropertyName("ACA_Range")]
    public string? AcaRange { get; init; }
}

/// <summary>暗箱抽屉。</summary>
public sealed record SecretDrawerView
{
    /// <summary>藏匿物编号。</summary>
    [JsonPropertyName("items")]
    public IReadOnlyList<string> Items { get; init; } = [];
}

/// <summary>老师端裁剪视图。家庭账本与孩子内心状态全部被剔除。</summary>
public sealed record TeacherView : ProjectedView
{
    /// <summary>老师自身精确数值。</summary>
    [JsonPropertyName("selfState")]
    public TeacherSelfState SelfState { get; init; } = new();

    /// <summary>观察区：全班花名册。老师对 ACA / RANK 完全透明。TODO。</summary>
    [JsonPropertyName("classRoster")]
    public ClassRosterView? ClassRoster { get; init; }
}

/// <summary>老师自身数值。</summary>
public sealed record TeacherSelfState
{
    /// <summary>教学绩效。</summary>
    [JsonPropertyName("KPI_T")]
    public int KpiT { get; init; }

    /// <summary>职业倦怠。</summary>
    [JsonPropertyName("BURNOUT_T")]
    public int BurnoutT { get; init; }

    /// <summary>教育初心。</summary>
    [JsonPropertyName("IDEAL_T")]
    public int IdealT { get; init; }

    /// <summary>关注配额（AP）。</summary>
    [JsonPropertyName("ATTN_T")]
    public int AttnT { get; init; }

    /// <summary>视觉异化等级 0–3（单端独立判定）。</summary>
    [JsonPropertyName("visualStage")]
    public int VisualStage { get; init; }

    /// <summary>归一化压力权重 0.00–1.00（单端独立计算）。</summary>
    [JsonPropertyName("distortionWeight")]
    public double DistortionWeight { get; init; }
}

/// <summary>老师眼中的班级。</summary>
public sealed record ClassRosterView
{
    /// <summary>NPC 同桌学霸（5 人局中作为年级/班级前五标杆保留）。</summary>
    [JsonPropertyName("linSiyuan")]
    public RosterEntry? LinSiyuan { get; init; }

    /// <summary>标准 3 人局主角条目。</summary>
    [JsonPropertyName("protagonist")]
    public ProtagonistRosterEntry? Protagonist { get; init; }

    /// <summary>5 人双家庭扩展模式下的多名主角条目；3 人局为 null（物理不输出）。</summary>
    [JsonPropertyName("protagonists")]
    public IReadOnlyList<ProtagonistRosterEntry>? Protagonists { get; init; }
}

/// <summary>NPC 同桌学霸在花名册中的一行。</summary>
public sealed record RosterEntry
{
    /// <summary>学业实力。</summary>
    [JsonPropertyName("ACA")]
    public int Aca { get; init; }

    /// <summary>班级排名。</summary>
    [JsonPropertyName("RANK")]
    public int Rank { get; init; }
}

/// <summary>主角在花名册中的一行。</summary>
public sealed record ProtagonistRosterEntry
{
    /// <summary>所属家庭标识（如 <c>"A"</c>/<c>"B"</c>，5 人局使用，3 人局为 null）。</summary>
    [JsonPropertyName("family")]
    public string? Family { get; init; }

    /// <summary>学业实力。老师对 ACA 完全透明。</summary>
    [JsonPropertyName("ACA")]
    public int Aca { get; init; }

    /// <summary>班级排名。</summary>
    [JsonPropertyName("RANK")]
    public int Rank { get; init; }

    /// <summary>较上一大考的名次变动趋势（正数上升、负数下滑，如 <c>-4</c>，docs/08 §2.2）。</summary>
    [JsonPropertyName("trend")]
    public int? Trend { get; init; }

    /// <summary>老师滤镜下的观测标签。</summary>
    [JsonPropertyName("teacherFilterTag")]
    public string? TeacherFilterTag { get; init; }
}
