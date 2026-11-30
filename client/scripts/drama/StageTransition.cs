using AFYG.Client.Art;
using Godot;

namespace AFYG.Client.Drama;

/// <summary>
/// 12 帧序列转场：page_turn / lights_out / corridor / time_passage。
/// 只在场景切换时播放一次，播完自动隐藏。
/// </summary>
public partial class StageTransition : Control
{
    private const double FrameSeconds = 0.03;

    private string _kind = string.Empty;

    private double _clock;

    private bool _playing;

    /// <summary>当前帧（0–11）。</summary>
    public int Frame { get; private set; }

    public override void _Ready()
    {
        MouseFilter = MouseFilterEnum.Ignore;
        Visible = false;
    }

    /// <summary>播放一种转场。</summary>
    public void Play(string kind)
    {
        if (string.IsNullOrEmpty(kind))
        {
            return;
        }

        _kind = kind;
        _clock = 0;
        Frame = 0;
        _playing = true;
        Visible = true;
        QueueRedraw();
    }

    public override void _Process(double delta)
    {
        if (!_playing)
        {
            return;
        }

        _clock += delta;
        var frame = (int)(_clock / FrameSeconds);
        if (frame >= 12)
        {
            _playing = false;
            Visible = false;
            return;
        }

        if (frame != Frame)
        {
            Frame = frame;
            QueueRedraw();
        }
    }

    public override void _Draw()
    {
        if (!_playing || Size.X <= 4f || Size.Y <= 4f)
        {
            return;
        }

        if (ArtCatalog.Transition(_kind, Frame) is { } texture)
        {
            DrawTextureRect(texture, new Rect2(Vector2.Zero, Size), tile: false);
        }
    }
}
