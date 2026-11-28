using AFYG.Client.Ui;
using Godot;

namespace AFYG.Client.Visual;

/// <summary>
/// 全屏视觉异化叠加层。挂在 <see cref="Layer"/> 层，对下方的全部界面做暗角、褪色与涂改液噪点。
/// 等级只能来自权威端下发的 <c>visualStage</c>。
/// </summary>
public sealed partial class DistortionOverlay : CanvasLayer
{
    private const int DistortionLayer = 100;

    private ShaderMaterial? _material;

    private DistortionParams _from = DistortionLevels.Level0;

    private DistortionParams _to = DistortionLevels.Level0;

    private double _blend = 1;

    private bool _textJitterEnabled = true;

    private bool _fluorescentFlickerEnabled = true;

    /// <summary>无障碍开关：关闭后文字错位抖动幅度与频率立即强制归零（docs/07 §5.2）。</summary>
    public bool TextJitterEnabled
    {
        get => _textJitterEnabled;
        set
        {
            if (_textJitterEnabled == value)
            {
                return;
            }

            _textJitterEnabled = value;
            Apply(CurrentParams());
        }
    }

    /// <summary>无障碍开关：关闭后老师端日光灯频闪改为静态冷色调边框渐暗。</summary>
    public bool FluorescentFlickerEnabled
    {
        get => _fluorescentFlickerEnabled;
        set
        {
            if (_fluorescentFlickerEnabled == value)
            {
                return;
            }

            _fluorescentFlickerEnabled = value;
            Apply(CurrentParams());
        }
    }

    /// <summary>当前等级。</summary>
    public int Stage { get; private set; }

    /// <summary>当前文字错位抖动幅度（px），供 UI 文本层读取。</summary>
    public double CurrentJitterPixels { get; private set; }

    /// <summary>当前文字抖动频率（Hz），供 UI 文本层读取。</summary>
    public double CurrentJitterHz { get; private set; }

    public override void _Ready()
    {
        Layer = DistortionLayer;
        AddChild(new BackBufferCopy { CopyMode = BackBufferCopy.CopyModeEnum.Viewport });

        var rect = new ColorRect { MouseFilter = Control.MouseFilterEnum.Ignore, Color = Colors.White };
        UiKit.FillParent(rect);
        _material = new ShaderMaterial { Shader = GD.Load<Shader>("res://shaders/visual_distortion.gdshader") };
        rect.Material = _material;
        AddChild(rect);

        Apply(CurrentParams());
    }

    public override void _Process(double delta)
    {
        if (_blend >= 1)
        {
            return;
        }

        _blend = Math.Min(1, _blend + delta / DistortionLevels.TransitionSeconds);
        Apply(CurrentParams());
    }

    /// <summary>切到某个视觉异化等级（0–3），在 <see cref="DistortionLevels.TransitionSeconds"/> 内平滑过渡。</summary>
    public void SetStage(int stage)
    {
        stage = Mathf.Clamp(stage, 0, 3);
        if (stage == Stage)
        {
            return;
        }

        Stage = stage;
        _from = CurrentParams();
        _to = DistortionLevels.Get(stage);
        _blend = 0;
        Apply(CurrentParams());
    }

    private DistortionParams CurrentParams() =>
        _blend >= 1 ? _to : DistortionLevels.Lerp(_from, _to, _blend);

    private void Apply(in DistortionParams parameters)
    {
        // 文字抖动作用在 UI 文本层：关闭无障碍开关时幅度与频率同步强制归零
        CurrentJitterPixels = _textJitterEnabled ? parameters.TextJitterPixels : 0;
        CurrentJitterHz = _textJitterEnabled ? parameters.JitterHz : 0;

        if (_material is null)
        {
            return;
        }

        var vignetteColor = parameters.VignetteColor;
        _material.SetShaderParameter("vignette_radius", (float)parameters.VignetteRadius);
        _material.SetShaderParameter("vignette_strength", (float)parameters.VignetteStrength);
        _material.SetShaderParameter("vignette_color", new Vector3(vignetteColor.R, vignetteColor.G, vignetteColor.B));
        _material.SetShaderParameter("saturation", (float)parameters.Saturation);
        _material.SetShaderParameter("noise_alpha", (float)parameters.NoiseAlpha);
    }
}
