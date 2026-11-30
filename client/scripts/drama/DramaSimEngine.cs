using AFYG.GameCore.Contracts;
using AFYG.GameCore.Projection;
using AFYG.GameCore.State;

namespace AFYG.Client.Drama;

/// <summary>
/// 情景剧单幕状态与规则驱动器：
/// 在客户端原型阶段以本地 R4 典型高压截面运行，严格遵守「零泄露单端独立滤镜」与「仅幕末解锁真相对照」原则，
/// 复用 <see cref="FilterEngine"/> 计算当前视角的 <c>VisualStage (0..3)</c> 与 <c>DistortionWeight (0.00..1.00)</c>。
/// </summary>
public sealed class DramaSimEngine
{
    private readonly FilterEngine _filter = new();

    private IReadOnlyDictionary<string, DramaBeat> _beats = new Dictionary<string, DramaBeat>();

    private DramaStatDeltas _lastDeltas = new();

    private readonly List<DramaReplayEntry> _replayLogs = [];

    private readonly HashSet<string> _loggedRedPenBeatIds = [];

    public Role CurrentRole { get; private set; } = Role.Child;

    public DramaBeat CurrentBeat { get; private set; } = null!;

    public ChildTruth Child { get; private set; } = null!;

    public ParentTruth Parent { get; private set; } = null!;

    public TeacherTruth Teacher { get; private set; } = null!;

    /// <summary>当前端单端独立计算出的视觉异化等级（0–3）。</summary>
    public int VisualStage => _filter.EvaluateVisualStage(CurrentViewerTruth());

    /// <summary>当前端单端独立计算出的归一化压力权重（0.00–1.00）。</summary>
    public double DistortionWeight => _filter.EvaluateDistortionWeight(CurrentViewerTruth());

    /// <summary>幕末可解锁的《剥除滤镜真相对照》记录。</summary>
    public IReadOnlyList<DramaReplayEntry> ReplayLogs => _replayLogs;

    /// <summary>从 R4（高一下期末 · 2017年7月）典型截面初始化某一视角。</summary>
    public void StartRole(Role role)
    {
        CurrentRole = role;
        Child = new ChildTruth {
            Academic = new AcademicTruth { Aca = 528, Rank = 18, Mod = -2 },
            San = 54,
            Self = 52,
            Sta = 44,
            TrustP = 48,
            TrustT = 46,
            Trauma = 1,
        };
        Parent = new ParentTruth {
            FundK = 28m,
            SalaryPerRoundK = 10m,
            AnxP = 64,
            EmpP = 36,
            ExtP = 58,
        };
        Teacher = new TeacherTruth {
            KpiT = 56,
            BurnoutT = 58,
            IdealT = 50,
            AttnT = 3,
        };

        _lastDeltas = new DramaStatDeltas();
        _replayLogs.Clear();
        _loggedRedPenBeatIds.Clear();

        var script = R4StormScript.Build(role);
        _beats = script.ToDictionary(static beat => beat.Id, StringComparer.Ordinal);
        CurrentBeat = script[0];
    }

    /// <summary>当前节拍是否激活了红笔失真转译。</summary>
    public bool IsRedPenActiveOnCurrentBeat() =>
        CurrentBeat.RedPen is { } redPen && VisualStage >= redPen.TriggerMinStage;

    /// <summary>返回当前端合法可见的自身指标列表（绝不包含他方私密数值）。</summary>
    public IReadOnlyList<VisibleStatItem> GetVisibleStats() => CurrentRole switch {
        Role.Child => [
            new("SAN", "心理防线", Child.San, _lastDeltas.San),
            new("SELF", "自我认同", Child.Self, _lastDeltas.Self),
            new("STA", "精力值", Child.Sta, _lastDeltas.Sta),
            new("TRUST_P", "亲子信任", Child.TrustP, _lastDeltas.TrustP),
            new("TRUST_T", "师生信任", Child.TrustT, _lastDeltas.TrustT),
        ],
        Role.Parent => [
            new("FUND", "家庭资金", (int)Parent.FundK, _lastDeltas.FundK, "K"),
            new("ANX_P", "攀比焦虑", Parent.AnxP, _lastDeltas.AnxP),
            new("EMP_P", "愧疚共情", Parent.EmpP, _lastDeltas.EmpP),
            new("EXT_P", "外部压力", Parent.ExtP, _lastDeltas.ExtP),
        ],
        _ => [
            new("KPI_T", "教学绩效", Teacher.KpiT, _lastDeltas.KpiT),
            new("BURNOUT_T", "职业倦怠", Teacher.BurnoutT, _lastDeltas.BurnoutT),
            new("IDEAL_T", "教育初心", Teacher.IdealT, _lastDeltas.IdealT),
        ],
    };

    /// <summary>仅在进入幕末总结节点后解锁三方完整心理与关键数值摘要（严格遵循 R13/幕末延迟揭示原则）。</summary>
    public string GetEpilogueTruthSummary()
    {
        if (!CurrentBeat.IsEndingSummary)
        {
            return string.Empty;
        }

        var relationTone = (Child.TrustP, Parent.EmpP) switch {
            ( >= 56, >= 46) => "夜灯下留出了一条能重新对话的缝隙",
            ( < 38, _) => "房门彻底锁紧，双方都在用沉默筑墙",
            _ => "表面的晚饭散了，但真正的委屈与恐慌仍留在桌上",
        };

        return $"本幕关系定格：{relationTone}。\n"
            + $"【真值对照解锁】孩子：SAN {Child.San} / SELF {Child.Self} / 亲子信任 {Child.TrustP} ｜ "
            + $"家长：焦虑 {Parent.AnxP} / 共情 {Parent.EmpP} / 外部压力 {Parent.ExtP} ｜ "
            + $"老师：绩效 {Teacher.KpiT} / 倦怠 {Teacher.BurnoutT} / 初心 {Teacher.IdealT}";
    }

    /// <summary>推进没有选项的纯演出节拍。</summary>
    public bool Advance()
    {
        if (CurrentBeat.Choices is { Count: > 0 } || string.IsNullOrEmpty(CurrentBeat.NextBeatId))
        {
            return false;
        }

        RecordCurrentRedPenIfNeeded();
        CurrentBeat = _beats[CurrentBeat.NextBeatId];
        return true;
    }

    /// <summary>选择一个对话或行为选项，结算隐藏数值并进入下一节拍。</summary>
    public bool SelectChoice(int choiceIndex)
    {
        if (CurrentBeat.Choices is not { Count: > 0 } choices || choiceIndex < 0 || choiceIndex >= choices.Count)
        {
            return false;
        }

        RecordCurrentRedPenIfNeeded();

        var choice = choices[choiceIndex];
        ApplyDeltas(choice.Deltas);

        _replayLogs.Add(new DramaReplayEntry(
            CurrentBeat.SceneTitle,
            ActorDisplayName(CurrentRole),
            choice.StyleTag,
            choice.Label,
            RedPenHeard: null,
            UnderlyingTruth: choice.ReplayTruthNote));

        CurrentBeat = _beats[choice.NextBeatId];
        return true;
    }

    /// <summary>角色显示名称。</summary>
    public static string ActorDisplayName(ActorId actor) => actor switch {
        ActorId.Parent => "家长",
        ActorId.Child => "孩子",
        ActorId.Teacher => "班主任",
        _ => "旁白",
    };

    /// <summary>阵营显示名称。</summary>
    public static string ActorDisplayName(Role role) => role switch {
        Role.Parent => "家长视角",
        Role.Child => "孩子视角",
        _ => "老师视角",
    };

    private void RecordCurrentRedPenIfNeeded()
    {
        if (!IsRedPenActiveOnCurrentBeat() || CurrentBeat.RedPen is not { } redPen)
        {
            return;
        }

        if (!_loggedRedPenBeatIds.Add(CurrentBeat.Id))
        {
            return;
        }

        _replayLogs.Add(new DramaReplayEntry(
            CurrentBeat.SceneTitle,
            ActorDisplayName(CurrentBeat.Speaker),
            "认知失真转译",
            CurrentBeat.Line,
            RedPenHeard: $"红笔批注：{redPen.DistortedAnnotation}",
            UnderlyingTruth: CurrentBeat.Subtext ?? "高压情绪下，对方的原话并没有恶意，但滤镜将其放大成了指责。"));
    }

    private void ApplyDeltas(DramaStatDeltas deltas)
    {
        _lastDeltas = deltas;

        Child.San = Math.Clamp(Child.San + deltas.San, 0, 100);
        Child.Self = Math.Clamp(Child.Self + deltas.Self, 0, 100);
        Child.Sta = Math.Clamp(Child.Sta + deltas.Sta, 0, 100);
        Child.TrustP = Math.Clamp(Child.TrustP + deltas.TrustP, 0, 100);
        Child.TrustT = Math.Clamp(Child.TrustT + deltas.TrustT, 0, 100);
        Child.Trauma = Math.Clamp(Child.Trauma + deltas.Trauma, 0, 10);

        Parent.FundK += deltas.FundK;
        Parent.AnxP = Math.Clamp(Parent.AnxP + deltas.AnxP, 0, 100);
        Parent.EmpP = Math.Clamp(Parent.EmpP + deltas.EmpP, 0, 100);
        Parent.ExtP = Math.Clamp(Parent.ExtP + deltas.ExtP, 0, 100);

        Teacher.KpiT = Math.Clamp(Teacher.KpiT + deltas.KpiT, 0, 100);
        Teacher.BurnoutT = Math.Clamp(Teacher.BurnoutT + deltas.BurnoutT, 0, 100);
        Teacher.IdealT = Math.Clamp(Teacher.IdealT + deltas.IdealT, 0, 100);
    }

    private PlayerTruthState CurrentViewerTruth() => CurrentRole switch {
        Role.Parent => new PlayerTruthState {
            Id = new PlayerId(1),
            Role = Role.Parent,
            Family = new FamilyId(1),
            ArchetypeId = "P-01",
            Parent = Parent,
        },
        Role.Child => new PlayerTruthState {
            Id = new PlayerId(2),
            Role = Role.Child,
            Family = new FamilyId(1),
            ArchetypeId = "C-01",
            Child = Child,
        },
        _ => new PlayerTruthState {
            Id = new PlayerId(3),
            Role = Role.Teacher,
            Family = new FamilyId(0),
            ArchetypeId = "T-01",
            Teacher = Teacher,
        },
    };
}
