using System.Threading.Tasks;
using AFYG.Client.Art;
using AFYG.Client.Visual;
using Godot;

namespace AFYG.Client.App;

/// <summary>
/// 全局页面转场。用 page_turn 12 帧素材做「合页 → 换场 → 翻回」，
/// 挂在自动加载节点上，因此换场时覆盖层不会随旧场景一起释放。
/// </summary>
public partial class ScreenTransition : CanvasLayer
{
    private const string Kind = "page_turn";

    private const int FrameCount = 12;

    private const double CoverSeconds = 0.26;

    private const double RevealSeconds = 0.28;

    private Control _blocker = null!;

    private TextureRect _frameRect = null!;

    private ColorRect _fallback = null!;

    private bool _playing;

    /// <summary>是否正在播放转场。</summary>
    public bool IsPlaying => _playing;

    /// <summary>当前帧（0–11）。</summary>
    public int Frame { get; private set; }

    public override void _Ready()
    {
        Layer = 150;
        Visible = false;
        ProcessMode = ProcessModeEnum.Always;

        _blocker = new Control { MouseFilter = Control.MouseFilterEnum.Stop };
        _blocker.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect);
        AddChild(_blocker);

        _fallback = new ColorRect {
            Color = Palette.Paper,
            MouseFilter = Control.MouseFilterEnum.Ignore,
        };
        _fallback.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect);
        _blocker.AddChild(_fallback);

        _frameRect = new TextureRect {
            ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize,
            StretchMode = TextureRect.StretchModeEnum.Scale,
            MouseFilter = Control.MouseFilterEnum.Ignore,
        };
        _frameRect.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect);
        _blocker.AddChild(_frameRect);

        SetFrame(0);
    }

    public override void _Input(InputEvent @event)
    {
        if (_playing)
        {
            GetViewport().SetInputAsHandled();
        }
    }

    /// <summary>播放转场；已有转场在播时返回 false，调用方应忽略本次切换。</summary>
    public bool Play(Action swap)
    {
        if (_playing)
        {
            return false;
        }

        _playing = true;
        Visible = true;
        SetFrame(0);
        _ = RunAsync(swap);
        return true;
    }

    private async Task RunAsync(Action swap)
    {
        try
        {
            await PlayFramesAsync(0, FrameCount - 1, CoverSeconds);

            var tree = GetTree();
            var changed = ToSignal(tree, SceneTree.SignalName.SceneChanged);
            swap();
            await changed;
            await ToSignal(tree, SceneTree.SignalName.ProcessFrame);

            await PlayFramesAsync(FrameCount - 1, 0, RevealSeconds);
        }
        finally
        {
            _playing = false;
            Visible = false;
            SetFrame(0);
            _frameRect.Texture = null;
        }
    }

    private SignalAwaiter PlayFramesAsync(int from, int to, double seconds)
    {
        var tween = CreateTween();
        tween.TweenMethod(
                Callable.From<double>(progress => SetFrame((int)Math.Round(from + ((to - from) * progress)))),
                0.0,
                1.0,
                seconds)
            .SetTrans(Tween.TransitionType.Sine)
            .SetEase(Tween.EaseType.InOut);
        return ToSignal(tween, Tween.SignalName.Finished);
    }

    private void SetFrame(int frame)
    {
        Frame = Math.Clamp(frame, 0, FrameCount - 1);
        if (ArtCatalog.Transition(Kind, Frame) is { } texture)
        {
            _frameRect.Texture = texture;
            _frameRect.Visible = true;
            _fallback.Visible = false;
            return;
        }

        _frameRect.Visible = false;
        _fallback.Visible = true;
        _fallback.Modulate = new Color(1f, 1f, 1f, Frame / (float)(FrameCount - 1));
    }
}
