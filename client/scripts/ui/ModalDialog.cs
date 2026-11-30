using AFYG.Client.Visual;
using Godot;

namespace AFYG.Client.Ui;

/// <summary>弹窗操作按钮。点击后弹窗先关闭，再执行回调。</summary>
/// <param name="Text">按钮文案。</param>
/// <param name="OnPressed">关闭弹窗后执行的动作。</param>
public readonly record struct DialogAction(string Text, Action OnPressed);

/// <summary>
/// 统一弹窗组件：全屏遮罩 + 居中纸面卡片 + 可滚动内容区 + 自动换行的操作按钮区。
/// 默认关闭；打开时播放淡入与轻微缩放动画，并拦截下层点击。
/// </summary>
public partial class ModalDialog : Control
{
    private PanelContainer _card = null!;

    private Label _titleLabel = null!;

    private Label _summaryLabel = null!;

    private VBoxContainer _bodyBox = null!;

    private HFlowContainer _actionsRow = null!;

    private Tween? _tween;

    /// <summary>弹窗关闭后触发。</summary>
    [Signal]
    public delegate void ClosedEventHandler();

    /// <summary>当前是否处于打开状态。</summary>
    public bool IsOpen => Visible;

    public override void _Ready()
    {
        Theme = UiKit.Theme;
        Visible = false;
        MouseFilter = MouseFilterEnum.Stop;
        SetAnchorsAndOffsetsPreset(LayoutPreset.FullRect);

        var dim = new ColorRect {
            Color = new Color(0.10f, 0.10f, 0.11f, 0.62f),
            MouseFilter = MouseFilterEnum.Stop,
        };
        dim.SetAnchorsAndOffsetsPreset(LayoutPreset.FullRect);
        AddChild(dim);

        var margin = new MarginContainer();
        margin.AddThemeConstantOverride("margin_left", 48);
        margin.AddThemeConstantOverride("margin_right", 48);
        margin.AddThemeConstantOverride("margin_top", 40);
        margin.AddThemeConstantOverride("margin_bottom", 40);
        margin.SetAnchorsAndOffsetsPreset(LayoutPreset.FullRect);
        AddChild(margin);

        var center = new CenterContainer();
        margin.AddChild(center);

        _card = new PanelContainer { CustomMinimumSize = new Vector2(880, 600) };
        _card.AddThemeStyleboxOverride("panel", UiTheme.Box(Palette.Paper, Palette.Walnut, 2, 32, 26));
        _card.Resized += () => _card.PivotOffset = _card.Size / 2f;
        center.AddChild(_card);

        var column = UiKit.Column(14);
        _card.AddChild(column);

        _titleLabel = UiKit.Heading(string.Empty);
        column.AddChild(_titleLabel);

        _summaryLabel = UiKit.Body(string.Empty);
        _summaryLabel.AddThemeColorOverride("font_color", Palette.RedDeep);
        column.AddChild(_summaryLabel);

        var scroll = new ScrollContainer {
            SizeFlagsVertical = SizeFlags.ExpandFill,
            HorizontalScrollMode = ScrollContainer.ScrollMode.Disabled,
        };
        _bodyBox = UiKit.Column(12);
        _bodyBox.SizeFlagsHorizontal = SizeFlags.ExpandFill;
        scroll.AddChild(_bodyBox);
        column.AddChild(scroll);

        _actionsRow = new HFlowContainer {
            SizeFlagsHorizontal = SizeFlags.ExpandFill,
        };
        _actionsRow.AddThemeConstantOverride("h_separation", 12);
        _actionsRow.AddThemeConstantOverride("v_separation", 12);
        column.AddChild(_actionsRow);
    }

    /// <summary>打开弹窗并填充内容与操作按钮。</summary>
    /// <param name="title">标题。</param>
    /// <param name="summary">摘要；为空时隐藏。</param>
    /// <param name="populateBody">填充滚动内容区的回调。</param>
    /// <param name="actions">操作按钮；点击后先关闭弹窗再执行回调。</param>
    /// <param name="animate">是否播放打开动画；截图或自动化场景可关闭。</param>
    public void Open(
        string title,
        string summary,
        Action<VBoxContainer>? populateBody,
        IReadOnlyList<DialogAction> actions,
        bool animate = true)
    {
        _titleLabel.Text = title;
        _summaryLabel.Text = summary;
        _summaryLabel.Visible = !string.IsNullOrWhiteSpace(summary);

        ClearChildren(_bodyBox);
        populateBody?.Invoke(_bodyBox);

        ClearChildren(_actionsRow);
        foreach (var action in actions)
        {
            var captured = action;
            var button = UiKit.Button(captured.Text, UiTheme.CaptionFontSize);
            button.Pressed += () =>
            {
                Close();
                captured.OnPressed();
            };
            _actionsRow.AddChild(button);
        }

        _actionsRow.Visible = actions.Count > 0;
        Visible = true;
        _tween?.Kill();
        _tween = null;

        if (!animate)
        {
            Modulate = Colors.White;
            _card.Scale = Vector2.One;
            return;
        }

        Modulate = new Color(1f, 1f, 1f, 0f);
        _card.Scale = new Vector2(0.97f, 0.97f);
        _card.PivotOffset = _card.Size / 2f;
        _tween = CreateTween().SetParallel(true);
        _tween.TweenProperty(this, "modulate:a", 1f, 0.16).SetTrans(Tween.TransitionType.Sine);
        _tween.TweenProperty(_card, "scale", Vector2.One, 0.2)
            .SetTrans(Tween.TransitionType.Back)
            .SetEase(Tween.EaseType.Out);
    }

    /// <summary>关闭弹窗并恢复到无遮罩状态。</summary>
    public void Close()
    {
        if (!Visible)
        {
            return;
        }

        _tween?.Kill();
        _tween = null;
        Visible = false;
        Modulate = Colors.White;
        _card.Scale = Vector2.One;
        EmitSignal(SignalName.Closed);
    }

    private static void ClearChildren(Node parent)
    {
        foreach (var child in parent.GetChildren())
        {
            parent.RemoveChild(child);
            child.QueueFree();
        }
    }
}
