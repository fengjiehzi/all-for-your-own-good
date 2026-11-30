using AFYG.Client.App;
using AFYG.Client.Art;
using AFYG.Client.Audio;
using AFYG.Client.Session;
using AFYG.Client.Ui;
using AFYG.Client.Visual;
using AFYG.GameCore.Actions;
using AFYG.GameCore.Authority;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Projection;
using Godot;
using AppHost = AFYG.Client.App.App;

namespace AFYG.Client.Game;

/// <summary>
/// 对局画面：三层空间锚点（docs/07 §2.1）——
/// 顶部全局秩序带 88px、中央主桌案区（按阵营加载工作台）、底部行动卡槽与沟通抽屉 260px（左 65% / 右 35%）。
/// </summary>
public partial class GameScreen : Control
{
    /// <summary>顶部秩序带高度（docs/07 §2.1）。</summary>
    public const float TopBandHeight = 88;

    /// <summary>底部行动区高度（docs/07 §2.1）。</summary>
    public const float BottomBarHeight = 260;

    /// <summary>底部行动槽占比（docs/07 §2.1）。</summary>
    public const float ActionSlotRatio = 65;

    /// <summary>底部沟通抽屉占比（docs/07 §2.1）。</summary>
    public const float CommunicationRatio = 35;

    // docs/07 §2.2 线框图里的阶段进度标尺简称
    private static readonly string[] PhaseMarks = ["1.通报", "2.沟通", "3.暗置", "4.翻牌", "5.大考", "6.余韵"];

    private static readonly IReadOnlyDictionary<Role, string> WorkbenchPaths = new Dictionary<Role, string> {
        [Role.Parent] = "res://scenes/game/parent_workbench.tscn",
        [Role.Child] = "res://scenes/game/child_workbench.tscn",
        [Role.Teacher] = "res://scenes/game/teacher_workbench.tscn",
    };

    private Label _nodeLabel = null!;

    private PanelContainer[] _phaseBadges = [];

    private Label[] _phaseLabels = [];

    private TextureRect?[] _phaseIcons = [];

    private StyleBoxFlat _activePhaseBox = null!;

    private StyleBoxFlat _inactivePhaseBox = null!;

    private CountdownWidget _countdown = null!;

    private string _countdownKey = string.Empty;

    private Label _biasLabel = null!;

    private Label _hintLabel = null!;

    private Button _actionButton = null!;

    private Control _desk = null!;

    private Workbench? _workbench;

    private DistortionOverlay _overlay = null!;

    private AudioDirector _audio = null!;

    public override void _Ready()
    {
        var app = AppHost.Instance;
        if (app.Session is null)
        {
            throw new InvalidOperationException("请先在大厅开始对局。");
        }

        Theme = UiKit.Theme;
        UiKit.FillParent(this);
        UiKit.ApplyComfortTint(this, app.Settings.LowAnxietyColorMode);
        AddChild(UiKit.PaperBackdrop());
        _audio = new AudioDirector { Name = "AudioDirector" };
        AddChild(_audio);

        var column = UiKit.Column(0);
        UiKit.FillParent(column);
        AddChild(column);
        column.AddChild(BuildTopBand());
        _desk = new Control { SizeFlagsVertical = Control.SizeFlags.ExpandFill };
        column.AddChild(_desk);
        column.AddChild(BuildBottomBar());

        // 视觉异化叠加层：对下方全部界面生效，不拦截鼠标
        _overlay = new DistortionOverlay {
            Name = "DistortionOverlay",
            TextJitterEnabled = app.Settings.TextJitterEnabled,
            FluorescentFlickerEnabled = app.Settings.FluorescentFlickerEnabled,
        };
        AddChild(_overlay);

        app.Session.ViewChanged += OnViewChanged;
        if (app.Session.View is { } view)
        {
            OnViewChanged(view);
        }
    }

    public override void _ExitTree()
    {
        if (AppHost.CurrentOrNull?.Session is { } session)
        {
            session.ViewChanged -= OnViewChanged;
        }
    }

    private Control BuildTopBand()
    {
        var band = new PanelContainer { CustomMinimumSize = new Vector2(0, TopBandHeight) };
        var row = UiKit.Row(24);
        band.AddChild(row);

        _nodeLabel = UiKit.Label(string.Empty, UiTheme.BodyFontSize, Palette.Ink);
        row.AddChild(_nodeLabel);

        _activePhaseBox = CreatePhaseStyleBox(Palette.RedDocument, Palette.RedDeep, borderWidth: 2);
        _inactivePhaseBox = CreatePhaseStyleBox(Palette.Paper, Palette.Kraft, borderWidth: 1);

        var phaseRow = UiKit.Row(8);
        _phaseBadges = new PanelContainer[PhaseMarks.Length];
        _phaseLabels = new Label[PhaseMarks.Length];
        _phaseIcons = new TextureRect?[PhaseMarks.Length];
        var phaseKeys = new[] { "phase_notice", "phase_talk", "phase_commit", "phase_reveal", "phase_exam", "phase_echo" };
        for (var index = 0; index < PhaseMarks.Length; index++)
        {
            var badge = new PanelContainer();
            badge.AddThemeStyleboxOverride("panel", _inactivePhaseBox);

            var content = UiKit.Row(4);
            var icon = ArtUi.AddImage(content, ArtCatalog.Icon(phaseKeys[index]), new Vector2(20, 20));
            // 未激活文字使用高对比度深棕灰（Palette.Walnut），禁止在纸面上使用低对比度 Kraft
            var label = UiKit.Label(PhaseMarks[index], UiTheme.CaptionFontSize, Palette.Walnut);
            content.AddChild(label);
            badge.AddChild(content);
            phaseRow.AddChild(badge);
            _phaseBadges[index] = badge;
            _phaseLabels[index] = label;
            _phaseIcons[index] = icon;
        }

        row.AddChild(phaseRow);

        _countdown = new CountdownWidget { SizeFlagsVertical = Control.SizeFlags.ShrinkCenter };
        row.AddChild(_countdown);

        _biasLabel = UiKit.Label(string.Empty, UiTheme.CaptionFontSize, Palette.Walnut);
        row.AddChild(_biasLabel);

        var review = UiKit.Button("真相复盘", UiTheme.CaptionFontSize);
        ArtUi.AddButtonIcon(review, ArtCatalog.Panel("review_timeline_node"), 24);
        review.Pressed += () => AppHost.Instance.Router.GoTo(Route.TruthReview);
        row.AddChild(review);
        return band;
    }

    private Control BuildBottomBar()
    {
        var bar = new PanelContainer { CustomMinimumSize = new Vector2(0, BottomBarHeight) };
        var row = UiKit.Row(20);
        bar.AddChild(row);

        var role = AppHost.Instance.Session?.PlayerRole ?? Role.Child;
        var roleKey = role switch {
            Role.Child => "child",
            Role.Parent => "parent",
            _ => "teacher",
        };

        var slots = UiKit.Column(10);
        slots.SizeFlagsHorizontal = Control.SizeFlags.ExpandFill;
        slots.SizeFlagsStretchRatio = ActionSlotRatio;
        slots.AddChild(UiKit.Caption("行动规划卡槽"));
        var cardRow = UiKit.Row(8);
        for (var index = 0; index < 3; index++)
        {
            ArtUi.AddImage(cardRow, ArtCatalog.CardTemplate($"action_{roleKey}_frame"), new Vector2(48, 64), keepAspect: false);
        }

        ArtUi.AddImage(cardRow, ArtCatalog.Icon("status_ap"), new Vector2(24, 24));
        cardRow.AddChild(UiKit.Caption("AP"));
        slots.AddChild(cardRow);
        slots.AddChild(UiKit.Placeholder(slots, "AP 指示物与行动牌放置槽（支持拖拽与点选两种出牌）待实现。"));
        row.AddChild(slots);

        var communication = UiKit.Column(10);
        communication.SizeFlagsHorizontal = Control.SizeFlags.ExpandFill;
        communication.SizeFlagsStretchRatio = CommunicationRatio;
        communication.AddChild(UiKit.Caption("双轨沟通与话术卡"));
        var trackRow = UiKit.Row(6);
        ArtUi.AddImage(trackRow, ArtCatalog.Icon("track_a"), new Vector2(22, 22));
        trackRow.AddChild(UiKit.Label("公屏", UiTheme.CaptionFontSize, Palette.Walnut));
        ArtUi.AddImage(trackRow, ArtCatalog.Icon("track_b"), new Vector2(22, 22));
        trackRow.AddChild(UiKit.Label("私聊", UiTheme.CaptionFontSize, Palette.Walnut));
        foreach (var tone in new[] { "ATK", "GUILT", "COMP", "DEF", "ICE_BREAK" })
        {
            ArtUi.AddImage(trackRow, ArtCatalog.CardTemplate($"script_{tone}_base"), new Vector2(34, 46), keepAspect: false);
        }

        communication.AddChild(trackRow);
        communication.AddChild(UiKit.Placeholder(communication, "微信窗 / 客厅公屏 / 暗箱抽屉的快捷入口与话术卡快速发送栏待实现。"));
        _hintLabel = UiKit.Label(string.Empty, UiTheme.CaptionFontSize, Palette.RedDeep);
        communication.AddChild(_hintLabel);
        _actionButton = UiKit.Button(string.Empty);
        _actionButton.Pressed += SubmitPhaseAction;
        communication.AddChild(_actionButton);
        row.AddChild(communication);
        return bar;
    }

    private void OnViewChanged(ProjectedView view)
    {
        if (AppHost.Instance.Session?.PlayerRole is { } role)
        {
            EnsureWorkbench(role);
        }

        _nodeLabel.Text = $"{view.Round} · {view.Round.GetStandardName()} · {view.Round.GetAct().GetActName()}";

        var activeIndex = Enum.TryParse<TurnPhase>(view.Phase, out var phase) ? (int)phase - 1 : -1;
        for (var index = 0; index < _phaseLabels.Length; index++)
        {
            var isActive = index == activeIndex;
            // 无障碍形状/边框编码：激活项除深红外叠加 ●[...] 前缀与 2px 深红边框，避免仅靠颜色区分
            _phaseLabels[index].Text = isActive ? $"● [{PhaseMarks[index]}]" : PhaseMarks[index];
            _phaseLabels[index].AddThemeColorOverride("font_color", isActive ? Palette.RedDeep : Palette.Walnut);
            _phaseBadges[index].AddThemeStyleboxOverride("panel", isActive ? _activePhaseBox : _inactivePhaseBox);
            if (_phaseIcons[index] is { } icon)
            {
                icon.Modulate = isActive ? Colors.White : new Color(1f, 1f, 1f, 0.55f);
            }
        }

        UpdateCountdown(view);
        var visualStage = Workbench.VisualStageOf(view);
        _biasLabel.Text = $"认知滤镜 {view.BiasLevel} · 视觉异化 Level {visualStage}";
        if (AppHost.Instance.Session?.PlayerRole is { } playerRole)
        {
            var actor = playerRole switch {
                Role.Child => AFYG.Client.Drama.ActorId.Child,
                Role.Parent => AFYG.Client.Drama.ActorId.Parent,
                _ => AFYG.Client.Drama.ActorId.Teacher,
            };
            ArtUi.AddButtonIcon(_actionButton, ArtCatalog.Portrait(actor, view.Round), 26);
        }

        _workbench?.Bind(view);
        _overlay.SetStage(visualStage);
        _audio.UpdatePsychologicalFilter(view);

        _actionButton.Text = ActionFor(view).Text;
        _actionButton.Disabled = view.Round == NodeId.R13 || view.IsReady;
    }

    // 倒计时只在逼玩家做选择的剧情场景出现；普通阶段整块隐藏并停止计时。
    private void UpdateCountdown(ProjectedView view)
    {
        if (!CountdownPolicy.TryGetDuration(view, out var duration))
        {
            _countdownKey = string.Empty;
            _countdown.Stop();
            return;
        }

        var key = $"{view.Round}|{view.Phase}";
        if (key == _countdownKey)
        {
            return;
        }

        _countdownKey = key;
        _countdown.Configure(duration, OnCountdownFinished);
        var remaining = view.PhaseEndsInSeconds is { } seconds && seconds > 0
            ? Math.Min(seconds, duration)
            : duration;
        _countdown.StartCountdown(remaining);
    }

    private void OnCountdownFinished()
    {
        _hintLabel.Text = "限时已到：请立即做出本轮选择。";
        _audio.PlaySfx(SfxCatalog.ClockTickUrgent);
    }

    private static StyleBoxFlat CreatePhaseStyleBox(Color background, Color border, int borderWidth)
    {
        var box = new StyleBoxFlat {
            BgColor = background,
            BorderColor = border,
            CornerRadiusTopLeft = 4,
            CornerRadiusTopRight = 4,
            CornerRadiusBottomRight = 4,
            CornerRadiusBottomLeft = 4,
            ContentMarginLeft = 8,
            ContentMarginRight = 8,
            ContentMarginTop = 4,
            ContentMarginBottom = 4,
        };
        box.SetBorderWidthAll(borderWidth);
        return box;
    }

    // 工作台随阵营而定；首个视图到达后才知道阵营，所以在这里按需加载
    private void EnsureWorkbench(Role role)
    {
        if (_workbench is not null && _workbench.ForRole == role)
        {
            return;
        }

        _workbench?.QueueFree();
        _workbench = GD.Load<PackedScene>(WorkbenchPaths[role]).Instantiate<Workbench>();
        UiKit.FillParent(_workbench);
        _desk.AddChild(_workbench);
    }

    private void SubmitPhaseAction()
    {
        if (AppHost.Instance.Session is not { } session || session.View is not { } view)
        {
            return;
        }

        var (_, intent) = ActionFor(view);
        if (intent is null)
        {
            return;
        }

        var result = session.Submit(intent);
        _hintLabel.Text = result.IsAccepted ? string.Empty : result.Reason ?? "意图被拒绝。";
        if (result.IsAccepted)
        {
            _audio.PlaySfx(SfxFor(view));
        }
    }

    // 当前阶段的主操作：文字与对应的意图
    private static (string Text, PlayerIntent? Intent) ActionFor(ProjectedView view) => view.Round switch {
        NodeId.R0 => ("确认建卡，进入 R1", new Acknowledge()),
        NodeId.R13 => ("终章流程尚未实现（骨架阶段）", null),
        _ => view.Phase switch {
            "System" => ("已阅", new Acknowledge()),
            "Communication" => ("结束沟通，进入行动规划", new EndCommunication()),
            "SecretAction" => ("封存提交（空方案）", new LockActions([])),
            "RevealAndResolution" => ("跳过演示", new SkipPlayback()),
            "ExamAndRanking" => ("收起成绩单", new DismissReport()),
            "Aftermath" => ("进入下一节点", new ProceedToNextNode()),
            _ => (string.Empty, null),
        },
    };

    // docs/07 §6.2 中与阶段操作对应的拟物音效编号
    private static string SfxFor(ProjectedView view) => view.Phase switch {
        "System" => "sfx_lamp_switch_buzz",
        "Communication" => "sfx_wechat_send",
        "SecretAction" => "sfx_stamp_seal",
        "RevealAndResolution" or "ExamAndRanking" => "sfx_paper_flip_card",
        _ => "sfx_school_bell_distant",
    };
}
