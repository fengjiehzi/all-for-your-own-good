using AFYG.Client.Art;
using AFYG.Client.Visual;
using Godot;

namespace AFYG.Client.Ui;

/// <summary>界面搭建小工具。所有屏幕用代码拼装 Control，不手写节点树。</summary>
public static class UiKit
{
    private static Theme? _theme;

    /// <summary>全局主题，首次访问时按色板构建。</summary>
    public static Theme Theme => _theme ??= UiTheme.Build();

    /// <summary>让控件铺满父节点。</summary>
    public static void FillParent(Control control) => control.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect);

    /// <summary>纵向容器。</summary>
    public static VBoxContainer Column(int separation = 16) => Create<VBoxContainer>(separation);

    /// <summary>横向容器。</summary>
    public static HBoxContainer Row(int separation = 12) => Create<HBoxContainer>(separation);

    /// <summary>铺满父节点的纸面底色。</summary>
    public static ColorRect PaperBackdrop()
    {
        var rect = new ColorRect { Color = Palette.Paper, MouseFilter = Control.MouseFilterEnum.Ignore };
        rect.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect);
        return rect;
    }

    /// <summary>文本。字号自动钳位不低于 <see cref="UiTheme.MinFontSize"/>，确保 720p 等效 &gt;= 13px。</summary>
    public static Label Label(string text, int fontSize, Color? color = null)
    {
        var label = new Label { Text = text };
        label.AddThemeFontSizeOverride("font_size", Math.Max(fontSize, UiTheme.MinFontSize));
        if (color is { } tint)
        {
            label.AddThemeColorOverride("font_color", tint);
        }

        return label;
    }

    /// <summary>正文。</summary>
    public static Label Body(string text) => Wrap(Label(text, UiTheme.BodyFontSize));

    /// <summary>面板标题。</summary>
    public static Label Heading(string text) => Label(text, UiTheme.HeadingFontSize, Palette.Walnut);

    /// <summary>面板内的小节标题。</summary>
    public static Label Caption(string text) => Label(text, UiTheme.CaptionFontSize, Palette.Walnut);

    /// <summary>按钮。</summary>
    public static Button Button(string text, int fontSize = UiTheme.ButtonFontSize)
    {
        var button = new Button { Text = text };
        button.AddThemeFontSizeOverride("font_size", Math.Max(fontSize, UiTheme.MinFontSize));
        return button;
    }

    /// <summary>带标题的卡片面板。</summary>
    public static PanelContainer Card(string title, Control content)
    {
        var panel = new PanelContainer();
        var column = Column(10);
        column.AddChild(Caption(title));
        column.AddChild(content);
        panel.AddChild(column);
        return panel;
    }

    /// <summary>一行指标：<c>代号　名称　数值</c>，返回数值标签以便刷新。小号警示红字统一用高对比度 <see cref="Palette.RedDeep"/>。</summary>
    public static Label StatLine(Control parent, string code, string name)
    {
        var row = Row(8);
        ArtUi.AddImage(row, ArtCatalog.Icon(ArtCatalog.StatIcon(code)), new Vector2(24, 24));
        row.AddChild(Label(code, UiTheme.BodyFontSize, Palette.RedDeep));
        row.AddChild(Label(name, UiTheme.BodyFontSize));
        var value = Label(string.Empty, UiTheme.BodyFontSize, Palette.Ink);
        row.AddChild(value);
        parent.AddChild(row);
        return value;
    }

    /// <summary>占位说明：标明该区域对应的策划案条目尚未实现。</summary>
    public static Label Placeholder(Control parent, string text) => Wrap(Label(text, UiTheme.CaptionFontSize, Palette.Walnut));

    /// <summary>占满剩余空间。</summary>
    public static Control Spacer() => new() { SizeFlagsVertical = Control.SizeFlags.ExpandFill };

    /// <summary>低焦虑色彩缓和模式（docs/00 §6.3）：给整屏叠一层很淡的暖色。</summary>
    public static void ApplyComfortTint(Control root, bool lowAnxietyColorMode) =>
        root.Modulate = lowAnxietyColorMode ? new Color(1f, 0.965f, 0.915f) : Colors.White;

    private static T Create<T>(int separation) where T : BoxContainer, new()
    {
        var container = new T();
        container.AddThemeConstantOverride("separation", separation);
        return container;
    }

    private static Label Wrap(Label label)
    {
        label.AutowrapMode = TextServer.AutowrapMode.WordSmart;
        return label;
    }
}
