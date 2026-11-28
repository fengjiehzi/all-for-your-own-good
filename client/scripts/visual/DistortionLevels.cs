using Godot;

namespace AFYG.Client.Visual;

/// <summary>四级视觉异化某一等级的参数（docs/07 §4.2）。</summary>
public readonly record struct DistortionParams(
    double VignetteRadius,
    double VignetteStrength,
    Color VignetteColor,
    double Saturation,
    double NoiseAlpha,
    double TextJitterPixels,
    double JitterHz);

/// <summary>
/// 四级视觉异化参数表（docs/07 §4.2）。等级由权威端下发（<c>visualStage</c> 0–3），
/// 客户端只负责按等级插值渲染，不得自行用他方数值反推（docs/07 §4.1）。
/// </summary>
public static class DistortionLevels
{
    /// <summary>Level 0 日常暖意：极微弱暖棕边缘（#5C4530），保留 2010s 胶片暖色调。</summary>
    public static readonly DistortionParams Level0 = new(0.85, 0.12, Color.FromHtml("#5C4530"), 1.00, 0.03, 0, 0);

    /// <summary>Level 1 轻度紧绷：暗灰边缘（#4A4947）收缩，暖色开始退潮，高焦虑关键词 0.5px 微颤 2Hz。</summary>
    public static readonly DistortionParams Level1 = new(0.72, 0.26, Color.FromHtml("#4A4947"), 0.86, 0.08, 0.5, 2);

    /// <summary>Level 2 中度认知失真：冷灰/暗褐边缘（#333840），局部色彩剥离，段落行高错位 ±1.5px。</summary>
    public static readonly DistortionParams Level2 = new(0.58, 0.45, Color.FromHtml("#333840"), 0.62, 0.18, 1.5, 0);

    /// <summary>Level 3 重度过载与失语：焦黑/深冷灰蓝暗角（#141E2B），近乎黑白，非核心文本漂移 ±2.5px。</summary>
    public static readonly DistortionParams Level3 = new(0.42, 0.68, Color.FromHtml("#141E2B"), 0.28, 0.35, 2.5, 0);

    /// <summary>阶段 6 桌面灯光切换到深夜静谧态的时长。</summary>
    public const double TransitionSeconds = 0.6;

    /// <summary>取某等级的参数；越界时钳位。</summary>
    public static DistortionParams Get(int stage) => stage switch {
        <= 0 => Level0,
        1 => Level1,
        2 => Level2,
        _ => Level3,
    };

    /// <summary>两组参数之间线性插值。<paramref name="weight"/> 是权威端可选下发的微调权重（0.00–1.00）。</summary>
    public static DistortionParams Lerp(in DistortionParams from, in DistortionParams to, double weight) => new(
        Mathf.Lerp(from.VignetteRadius, to.VignetteRadius, weight),
        Mathf.Lerp(from.VignetteStrength, to.VignetteStrength, weight),
        from.VignetteColor.Lerp(to.VignetteColor, (float)weight),
        Mathf.Lerp(from.Saturation, to.Saturation, weight),
        Mathf.Lerp(from.NoiseAlpha, to.NoiseAlpha, weight),
        Mathf.Lerp(from.TextJitterPixels, to.TextJitterPixels, weight),
        Mathf.Lerp(from.JitterHz, to.JitterHz, weight));
}
