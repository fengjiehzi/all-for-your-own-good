using Godot;

namespace AFYG.Client.Visual;

/// <summary>
/// 核心 Hex 色板（docs/07 §5.1）。界面取色只从这里拿，不在各屏幕里散写色值。
/// </summary>
public static class Palette
{
    /// <summary>主纸面底。</summary>
    public static readonly Color Paper = Color.FromHtml("#F2EDE2");

    /// <summary>旧试卷阴影。</summary>
    public static readonly Color PaperShadow = Color.FromHtml("#E3DCCB");

    /// <summary>牛皮纸信封。</summary>
    public static readonly Color Kraft = Color.FromHtml("#C8BEA8");

    /// <summary>钢笔深灰黑，正文色。</summary>
    public static readonly Color Ink = Color.FromHtml("#2C2A29");

    /// <summary>深胡桃餐桌。</summary>
    public static readonly Color Walnut = Color.FromHtml("#5C4B3B");

    /// <summary>教室黑板绿。</summary>
    public static readonly Color Blackboard = Color.FromHtml("#4A6B5D");

    /// <summary>红笔批改主色。</summary>
    public static readonly Color RedPen = Color.FromHtml("#C93B3B");

    /// <summary>重度覆写深红。</summary>
    public static readonly Color RedDeep = Color.FromHtml("#8F1D1D");

    /// <summary>红头文件底。</summary>
    public static readonly Color RedDocument = Color.FromHtml("#FDE8E8");

    /// <summary>深夜窗外夜色。</summary>
    public static readonly Color Night = Color.FromHtml("#1E293B");

    /// <summary>台灯冷光边缘。</summary>
    public static readonly Color LampEdge = Color.FromHtml("#647D96");

    /// <summary>情绪冷却高光。</summary>
    public static readonly Color CoolHighlight = Color.FromHtml("#A8C5DB");

    /// <summary>微信发送绿。</summary>
    public static readonly Color WechatGreen = Color.FromHtml("#95EC69");

    /// <summary>微信接收白气泡。</summary>
    public static readonly Color BubbleWhite = Colors.White;

    /// <summary>旧台灯初段暖光。</summary>
    public static readonly Color WarmLamp = Color.FromHtml("#F5B700");

    /// <summary>创伤涂改液白。</summary>
    public static readonly Color CorrectionWhite = Color.FromHtml("#FAF9F6");

    /// <summary>正文在纸面上的对比度必须大于 4.5:1（WCAG AA）。</summary>
    public static double InkOnPaperContrast => ContrastRatio(Ink, Paper);

    private static double RelativeLuminance(Color color)
    {
        static double Linear(double channel) => channel <= 0.03928 ? channel / 12.92 : Math.Pow((channel + 0.055) / 1.055, 2.4);

        return 0.2126 * Linear(color.R) + 0.7152 * Linear(color.G) + 0.0722 * Linear(color.B);
    }

    private static double ContrastRatio(Color first, Color second)
    {
        var lighter = Math.Max(RelativeLuminance(first), RelativeLuminance(second));
        var darker = Math.Min(RelativeLuminance(first), RelativeLuminance(second));
        return (lighter + 0.05) / (darker + 0.05);
    }
}
