using AFYG.GameCore.Contracts;
using AFYG.GameCore.Projection;
using Godot;

namespace AFYG.Client.Audio;

/// <summary>
/// 三层混音总线与实时参数（docs/07 §6.1）：
/// <c>Ambience_Bus</c>（三方专属环境音底，路由至 <c>Psychological_Filter_Bus</c>）、
/// <c>Foley_SFX_Bus</c>（24 条拟物音效，直连 <c>Master</c>）、
/// <c>Psychological_Filter_Bus</c>（心理滤波与时间压迫）。总线定义见 <c>default_bus_layout.tres</c>。
/// 骨架阶段已实现：总线寻址、SFX 播放、挂钟 BPM 与音效分档、心理总线单端低通滤波。
/// 尚未实现：挂钟滴答的节拍调度、320–480Hz 耳鸣纯音层、按阶段切换环境音底。
/// </summary>
public sealed partial class AudioDirector : Node
{
    /// <summary>环境音总线（路由至 <see cref="PsychologicalFilterBus"/>）。</summary>
    public const string AmbienceBus = "Ambience_Bus";

    /// <summary>拟物音效总线。</summary>
    public const string FoleySfxBus = "Foley_SFX_Bus";

    /// <summary>心理滤波总线。</summary>
    public const string PsychologicalFilterBus = "Psychological_Filter_Bus";

    /// <summary>挂钟进入急促档（90 BPM / SFX-02）的剩余秒数阈值。</summary>
    public const double ClockUrgentThresholdSeconds = 20;

    /// <summary>挂钟进入危机档（120 BPM / SFX-02）的剩余秒数阈值。</summary>
    public const double ClockCriticalThresholdSeconds = 10;

    /// <summary>剩余 &gt; 20s 时挂钟平稳走时（SFX-01）。</summary>
    public const double ClockBpmNormal = 60;

    /// <summary>剩余 &lt;= 20s 时挂钟急促走时（SFX-02）。</summary>
    public const double ClockBpmUrgent = 90;

    /// <summary>剩余 &lt;= 10s 时挂钟高频急促走时（SFX-02）。</summary>
    public const double ClockBpmCritical = 120;

    /// <summary>低通完全打开时的截止频率。</summary>
    public const float LowPassOpenHz = 20000f;

    /// <summary>双耳闷堵隔膜感的截止频率。</summary>
    public const float LowPassClosedHz = 1400f;

    /// <summary>耳鸣纯音下限频率。</summary>
    public const float TinnitusMinHz = 320f;

    /// <summary>耳鸣纯音上限频率。</summary>
    public const float TinnitusMaxHz = 480f;

    /// <summary>冲刺期（R10–R12）叠加本端中度异化（visualStage &gt;= 2）时的默认心理压迫度。</summary>
    public const double SprintModeratePressure = 0.65;

    private AudioEffectLowPassFilter? _lowPass;

    /// <summary>挂钟节拍（BPM）：剩余 &gt; 20s 为 60（SFX-01），&lt;= 20s 为 90（SFX-02），&lt;= 10s 为 120（SFX-02）。</summary>
    public static double ClockBpmFor(double secondsRemaining) => secondsRemaining switch {
        <= ClockCriticalThresholdSeconds => ClockBpmCritical,
        <= ClockUrgentThresholdSeconds => ClockBpmUrgent,
        _ => ClockBpmNormal,
    };

    /// <summary>按剩余秒数选择挂钟音效 ID：&gt; 20s 用 SFX-01，&lt;= 20s（含 &lt;= 10s）用 SFX-02。</summary>
    public static string ClockSfxFor(double secondsRemaining) =>
        secondsRemaining <= ClockUrgentThresholdSeconds ? SfxCatalog.ClockTickUrgent : SfxCatalog.ClockTickNormal;

    /// <summary>同时返回当前剩余秒数对应的挂钟音效 ID 与 BPM。</summary>
    public static (string SfxId, double Bpm) ClockStateFor(double secondsRemaining) =>
        (ClockSfxFor(secondsRemaining), ClockBpmFor(secondsRemaining));

    /// <summary>
    /// 心理压迫程度（0–1）→ 低通截止频率：0 时全开 20kHz，1 时压到 1.4kHz。
    /// 严格遵循单端独立零泄露原则：仅由本端自身状态与节点换算传入，绝不读取他方数值。
    /// </summary>
    public static float LowPassCutoffFor(double pressure) =>
        Mathf.Lerp(LowPassOpenHz, LowPassClosedHz, Mathf.Clamp((float)pressure, 0f, 1f));

    /// <summary>
    /// 按本端 <paramref name="visualStage"/> 与当前节点 <paramref name="round"/> 独立计算心理压迫度（0–1）。
    /// 不依赖任何他方数值：Level 3 为满压 1.0；R10–R12 冲刺期且本端 visualStage &gt;= 2 为中高压；其余为 0。
    /// </summary>
    public static double PsychologicalPressureFor(int visualStage, NodeId round)
    {
        if (visualStage >= 3)
        {
            return 1.0;
        }

        if (IsSprintNode(round) && visualStage >= 2)
        {
            return SprintModeratePressure;
        }

        return 0.0;
    }

    /// <summary>
    /// 严格依据本端裁剪视图 <paramref name="view"/> 的自身指标与节点计算心理压迫度（docs/07 §6.1）：
    /// 家长端 ANX_P &gt;= 80、孩子端 SAN &lt; 25、老师端 BURNOUT_T &gt;= 75，或进入 R10–R12 且本端 visualStage &gt;= 2。
    /// 绝不读取任何他方观察区或跨端数值。
    /// </summary>
    public static double PsychologicalPressureFor(ProjectedView view)
    {
        var (selfCritical, visualStage) = view switch {
            ParentView parent => (parent.SelfState.AnxP >= 80, parent.SelfState.VisualStage),
            ChildView child => (child.SelfState.San < 25, child.SelfState.VisualStage),
            TeacherView teacher => (teacher.SelfState.BurnoutT >= 75, teacher.SelfState.VisualStage),
            _ => (false, 0),
        };

        return selfCritical ? 1.0 : PsychologicalPressureFor(visualStage, view.Round);
    }

    /// <summary>按本端裁剪视图独立刷新心理低通滤波器。</summary>
    public void UpdatePsychologicalFilter(ProjectedView view) =>
        SetPsychologicalLowPass(LowPassCutoffFor(PsychologicalPressureFor(view)));

    /// <summary>播放一条拟物音效。资源尚未制作时返回 false。</summary>
    public bool PlaySfx(string sfxId)
    {
        var path = SfxCatalog.ResourcePath(sfxId);
        if (!ResourceLoader.Exists(path))
        {
            return false;
        }

        var player = new AudioStreamPlayer { Stream = GD.Load<AudioStream>(path), Bus = FoleySfxBus };
        AddChild(player);
        player.Play();
        player.Finished += player.QueueFree;
        return true;
    }

    /// <summary>设置心理滤波总线的低通截止频率（Hz），直接操作缓存的 <see cref="AudioEffectLowPassFilter"/> 引用。</summary>
    public void SetPsychologicalLowPass(float cutoffHz)
    {
        var filter = EnsureLowPassFilter();
        if (filter is null)
        {
            return;
        }

        filter.CutoffHz = Mathf.Max(cutoffHz, 10f);
    }

    private AudioEffectLowPassFilter? EnsureLowPassFilter()
    {
        if (_lowPass is not null)
        {
            return _lowPass;
        }

        var busIndex = AudioServer.GetBusIndex(PsychologicalFilterBus);
        if (busIndex < 0)
        {
            return null;
        }

        // 优先复用总线上已挂载的低通滤波器，避免重复叠加或误改最后一个 Effect 索引
        var effectCount = AudioServer.GetBusEffectCount(busIndex);
        for (var index = 0; index < effectCount; index++)
        {
            if (AudioServer.GetBusEffect(busIndex, index) is AudioEffectLowPassFilter existing)
            {
                _lowPass = existing;
                return _lowPass;
            }
        }

        _lowPass = new AudioEffectLowPassFilter { CutoffHz = LowPassOpenHz };
        AudioServer.AddBusEffect(busIndex, _lowPass);
        return _lowPass;
    }

    private static bool IsSprintNode(NodeId round) => round is NodeId.R10 or NodeId.R11 or NodeId.R12;
}
