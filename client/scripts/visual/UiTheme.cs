using AFYG.Client.Art;
using Godot;

namespace AFYG.Client.Visual;

/// <summary>
/// 全局主题。字号以 1920×1080 基准为准（docs/07 §2.1、§5.2）：
/// 正文与小节字号均不低于 20px（在 1280×720 最小窗口下等效约 13.33px &gt;= 13px），行距约 1.45；
/// 小号警示红字使用 <see cref="Palette.RedDeep"/>（对比度 &gt; 7:1），未激活/禁用文字使用深棕灰 <see cref="Palette.Walnut"/>。
/// 字体暂用引擎默认字体（系统回退可显示中文）；思源黑体 Noto Sans SC 资源到位后替换。
/// </summary>
public static class UiTheme
{
    /// <summary>1080p 基准下的最小允许字号（720p 等效约 13.33px &gt;= 13px）。</summary>
    public const int MinFontSize = 20;

    /// <summary>正文字号。</summary>
    public const int BodyFontSize = 20;

    /// <summary>大标题字号。</summary>
    public const int TitleFontSize = 56;

    /// <summary>面板标题字号。</summary>
    public const int HeadingFontSize = 28;

    /// <summary>小节标题字号（保持 &gt;= 20px 以守住 720p 等效 &gt;= 13px 底线）。</summary>
    public const int CaptionFontSize = 20;

    /// <summary>按钮字号。</summary>
    public const int ButtonFontSize = 21;

    /// <summary>正文 20px 对应行距 1.45 的额外行间距（px）。</summary>
    public const int BodyLineSpacing = 9;

    /// <summary>构建主题。</summary>
    public static Theme Build()
    {
        var font = new SystemFont {
            FontNames = ["Noto Sans SC", "Microsoft YaHei UI", "SimHei"],
            Antialiasing = TextServer.FontAntialiasing.Gray,
            MultichannelSignedDistanceField = false,
        };

        var theme = new Theme { DefaultFont = font, DefaultFontSize = BodyFontSize };

        theme.SetColor("font_color", "Label", Palette.Ink);
        theme.SetFontSize("font_size", "Label", BodyFontSize);
        theme.SetConstant("line_spacing", "Label", BodyLineSpacing);

        theme.SetColor("default_color", "RichTextLabel", Palette.Ink);
        theme.SetFontSize("normal_font_size", "RichTextLabel", BodyFontSize);
        theme.SetFontSize("bold_font_size", "RichTextLabel", BodyFontSize);
        theme.SetConstant("line_separation", "RichTextLabel", BodyLineSpacing);

        theme.SetColor("font_color", "Button", Palette.Ink);
        theme.SetColor("font_hover_color", "Button", Palette.RedDeep);
        theme.SetColor("font_pressed_color", "Button", Palette.RedDeep);
        theme.SetColor("font_focus_color", "Button", Palette.Ink);
        // 禁用态文字使用高对比度深棕灰，避免 Kraft(#C8BEA8) 在纸面上仅 1.57:1
        theme.SetColor("font_disabled_color", "Button", Palette.Walnut);
        theme.SetFontSize("font_size", "Button", ButtonFontSize);
        theme.SetStylebox("normal", "Button", (StyleBox?)ArtUi.Box("button_normal", contentH: 18, contentV: 12) ?? Box(Palette.Paper, Palette.Kraft));
        theme.SetStylebox("hover", "Button", (StyleBox?)ArtUi.Box("button_hover", contentH: 18, contentV: 12) ?? Box(Palette.RedDocument, Palette.RedDeep));
        theme.SetStylebox("pressed", "Button", (StyleBox?)ArtUi.Box("button_pressed", contentH: 18, contentV: 12) ?? Box(Palette.PaperShadow, Palette.RedDeep));
        theme.SetStylebox("disabled", "Button", (StyleBox?)ArtUi.Box("button_disabled", contentH: 18, contentV: 12) ?? Box(Palette.PaperShadow, Palette.Kraft));
        // 焦点态用深红描边标出键盘 / 手柄当前落点，避免只能靠 hover 颜色判断
        var focusBox = Box(Colors.Transparent, Palette.RedDeep, borderWidth: 2);
        theme.SetStylebox("focus", "Button", focusBox);

        theme.SetStylebox("panel", "PanelContainer", (StyleBox?)ArtUi.Box("option_panel_normal", patch: 16, contentH: 16, contentV: 12) ?? Box(Palette.Paper, Palette.Kraft));
        theme.SetStylebox("panel", "Panel", (StyleBox?)ArtUi.Box("option_panel_normal", patch: 16, contentH: 16, contentV: 12) ?? Box(Palette.PaperShadow, Palette.PaperShadow));

        foreach (var type in new[] { "CheckBox", "CheckButton", "OptionButton", "HSlider", "Label" })
        {
            theme.SetColor("font_color", type, Palette.Ink);
            theme.SetColor("font_hover_color", type, Palette.RedDeep);
            theme.SetColor("font_pressed_color", type, Palette.RedDeep);
            theme.SetColor("font_disabled_color", type, Palette.Walnut);
            theme.SetFontSize("font_size", type, BodyFontSize);
        }

        theme.SetStylebox("normal", "OptionButton", Box(Palette.Paper, Palette.Kraft));
        theme.SetStylebox("hover", "OptionButton", Box(Palette.RedDocument, Palette.RedDeep));
        theme.SetStylebox("pressed", "OptionButton", Box(Palette.PaperShadow, Palette.RedDeep));
        theme.SetStylebox("disabled", "OptionButton", Box(Palette.PaperShadow, Palette.Kraft));
        theme.SetStylebox("focus", "OptionButton", focusBox);

        theme.SetStylebox("panel", "PopupMenu", Box(Palette.Paper, Palette.Kraft));
        theme.SetColor("font_color", "PopupMenu", Palette.Ink);
        theme.SetColor("font_disabled_color", "PopupMenu", Palette.Walnut);
        theme.SetFontSize("font_size", "PopupMenu", BodyFontSize);
        return theme;
    }

    /// <summary>构造统一圆角样式盒；按钮、弹窗与倒计时共用同一套描边和圆角。</summary>
    public static StyleBoxFlat Box(Color background, Color border, int borderWidth = 1, int padH = 16, int padV = 12)
    {
        var box = new StyleBoxFlat {
            BgColor = background,
            BorderColor = border,
            CornerRadiusTopLeft = 6,
            CornerRadiusTopRight = 6,
            CornerRadiusBottomRight = 6,
            CornerRadiusBottomLeft = 6,
            ContentMarginLeft = padH,
            ContentMarginRight = padH,
            ContentMarginTop = padV,
            ContentMarginBottom = padV,
        };
        box.SetBorderWidthAll(borderWidth);
        return box;
    }
}
