using AFYG.Client.Art;
using AFYG.Client.Visual;
using Godot;

namespace AFYG.Client.Ui;

/// <summary>
/// 场景化倒计时组件。默认隐藏且不参与逐帧处理；只有剧情明确要求限时选择时，
/// 由调用方 <see cref="Configure"/> + <see cref="StartCountdown"/> 显式启用。
/// 时长、结束回调与手动控制（开始 / 暂停 / 继续 / 停止 / 重置）全部保留在组件内。
/// </summary>
public partial class CountdownWidget : PanelContainer
{
    /// <summary>进入紧迫配色的剩余秒数。</summary>
    private const double UrgentThresholdSeconds = 10;

    private Label _label = null!;

    private Action? _onFinished;

    private double _duration;

    private double _remaining;

    private bool _running;

    private bool _finished;

    /// <summary>倒计时归零时触发一次。</summary>
    [Signal]
    public delegate void FinishedEventHandler();

    /// <summary>是否正在走时。</summary>
    public bool IsRunning => _running;

    /// <summary>配置的总时长（秒）。</summary>
    public double DurationSeconds => _duration;

    /// <summary>当前剩余秒数。</summary>
    public double RemainingSeconds => _remaining;

    public override void _Ready()
    {
        Visible = false;
        MouseFilter = MouseFilterEnum.Ignore;
        AddThemeStyleboxOverride("panel", UiTheme.Box(Palette.PaperShadow, Palette.Kraft, 1, 10, 4));

        var row = UiKit.Row(6);
        row.Alignment = BoxContainer.AlignmentMode.Center;
        ArtUi.AddImage(row, ArtCatalog.Vfx("countdown_ring"), new Vector2(26, 26));
        _label = UiKit.Label("0:00", UiTheme.HeadingFontSize, Palette.Ink);
        _label.SizeFlagsVertical = Control.SizeFlags.ShrinkCenter;
        row.AddChild(_label);
        AddChild(row);

        SetProcess(false);
    }

    public override void _Process(double delta)
    {
        if (!_running)
        {
            return;
        }

        _remaining -= delta;
        if (_remaining > 0)
        {
            RefreshLabel();
            return;
        }

        _remaining = 0;
        _running = false;
        SetProcess(false);
        RefreshLabel();
        if (_finished)
        {
            return;
        }

        _finished = true;
        EmitSignal(SignalName.Finished);
        _onFinished?.Invoke();
    }

    /// <summary>配置时长与结束回调；只重置数值，不改变可见性。</summary>
    public void Configure(double durationSeconds, Action? onFinished = null)
    {
        _duration = Math.Max(0, durationSeconds);
        _remaining = _duration;
        _onFinished = onFinished;
        _finished = false;
        RefreshLabel();
    }

    /// <summary>调整时长配置；已配置的剩余时间会被钳制到新时长内。</summary>
    public void SetDuration(double durationSeconds)
    {
        _duration = Math.Max(0, durationSeconds);
        _remaining = Math.Min(_remaining, _duration);
        RefreshLabel();
    }

    /// <summary>开始走时。可传入起始剩余秒数，用于从中途加入的场景对齐权威时限。</summary>
    public void StartCountdown(double? startAtSeconds = null)
    {
        if (startAtSeconds is { } start)
        {
            _remaining = Math.Clamp(start, 0, Math.Max(_duration, start));
        }

        _finished = false;
        _running = _remaining > 0;
        Visible = true;
        SetProcess(_running);
        RefreshLabel();
    }

    /// <summary>暂停走时，保持当前可见数值。</summary>
    public void Pause() => SetRunning(false);

    /// <summary>从暂停处继续走时。</summary>
    public void Resume() => SetRunning(_remaining > 0);

    /// <summary>停止并隐藏整个倒计时模块。</summary>
    public void Stop()
    {
        SetRunning(false);
        Visible = false;
    }

    /// <summary>回到配置时长，不改变可见性。</summary>
    public void ResetCountdown()
    {
        _remaining = _duration;
        _finished = false;
        RefreshLabel();
    }

    private void SetRunning(bool running)
    {
        _running = running;
        SetProcess(running);
    }

    private void RefreshLabel()
    {
        var seconds = (int)Math.Ceiling(Math.Max(0, _remaining));
        _label.Text = $"{seconds / 60}:{seconds % 60:00}";
        _label.AddThemeColorOverride(
            "font_color",
            _remaining <= UrgentThresholdSeconds ? Palette.RedDeep : Palette.Ink);
    }
}
