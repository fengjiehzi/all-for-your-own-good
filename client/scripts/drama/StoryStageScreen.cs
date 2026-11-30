using System.Text;
using AFYG.Client.App;
using AFYG.Client.Art;
using AFYG.Client.Audio;
using AFYG.Client.Session;
using AFYG.Client.Ui;
using AFYG.Client.Visual;
using AFYG.GameCore.Authority;
using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Endings;
using AFYG.GameCore.Projection;
using Godot;
using AppHost = AFYG.Client.App.App;

namespace AFYG.Client.Drama;

/// <summary>
/// 单人剧情模式舞台（方案 B）：
/// 玩家固定主导一个席位，从 R1 演到 R12；另外两席由 <see cref="StoryCompanion"/> 按角色性格提交真实 Intent。
/// 视角可随时切换观看（只读），每章的 6 个阶段各演一场戏；R13 交给真相复盘。
/// UI 只消费 <see cref="ProjectedView"/>，不持有任何真值。
/// </summary>
public partial class StoryStageScreen : Control
{
    private const float TopBarHeight = 122f;

    private const float DialogueBoxHeight = 236f;

    private const double TypewriterCharsPerSecond = 46.0;

    private readonly DramaDirector _director = new(GameConfig.LoadDefault());

    private readonly StoryCompanion _companion = new(GameConfig.LoadDefault());

    private readonly Dictionary<Role, Button> _roleButtons = [];

    private readonly Dictionary<StageSlot, CharacterActor> _actorViews = [];

    private readonly Queue<string> _chorusLines = new();

    private GameSession _session = null!;

    private StageScene _scene = null!;

    private Role _humanRole;

    private Role _viewRole;

    private bool _storyMode;

    private StageCanvas _stageCanvas = null!;

    private StageVfxLayer _stageVfx = null!;

    private StageTransition _transition = null!;

    private TextureRect? _chapterOverlay;

    private Control _stageRoot = null!;

    private Label _sceneLabel = null!;

    private TextureRect? _eventRibbon;

    private TextureRect? _phaseIcon;

    private Label _phaseLabel = null!;

    private CountdownWidget _countdown = null!;

    private string _countdownKey = string.Empty;

    private TextureRect? _filterIcon;

    private Label _biasLabel = null!;

    private TextureRect? _managedIcon;

    private TextureRect? _chorusIcon;

    private TextureRect? _chorusSticker;

    private Label _chorusLabel = null!;

    private HBoxContainer _statsRow = null!;

    private PanelContainer _propCard = null!;

    private TextureRect? _propArt;

    private TextureRect? _propMark;

    private TextureRect? _propStamp;

    private Label _propTitleLabel = null!;

    private Label _propBodyLabel = null!;

    private PanelContainer _choicesPanel = null!;

    private VBoxContainer _choicesBox = null!;

    private PanelContainer _speakerBadge = null!;

    private Label _speakerLabel = null!;

    private RichTextLabel _lineLabel = null!;

    private Label _subtextLabel = null!;

    private Label _hintLabel = null!;

    private Button _readyButton = null!;

    private Control _endingOverlay = null!;

    private TextureRect? _endingBackdrop;

    private TextureRect? _endingRank;

    private TextureRect? _endingStamp;

    private HBoxContainer _echoRow = null!;

    private Label _endingTitleLabel = null!;

    private Label _endingLabel = null!;

    private HBoxContainer _epilogueActions = null!;

    private HBoxContainer _endingActions = null!;

    private Button _reviewButton = null!;

    private bool _epilogue;

    private DistortionOverlay _distortion = null!;

    private AudioDirector _audio = null!;

    private DramaLocation? _lastLocation;

    private string _lastSceneKey = string.Empty;

    private string _sceneKey = string.Empty;

    private string _usedChoiceKey = string.Empty;

    private string _companionKey = string.Empty;

    private NodeId _lastRound = NodeId.R0;

    private double _chapterClock;

    private bool _captureStory;

    private int _visibleChars;

    private double _typeAccum;

    private bool _typeCompleted;

    private bool _ended;

    /// <summary>当前观看的视角（只读；操作始终属于玩家自己的席位）。</summary>
    public Role ViewRole => _viewRole;

    public override void _Ready()
    {
        var app = AppHost.Instance;
        Theme = UiKit.Theme;
        UiKit.FillParent(this);
        UiKit.ApplyComfortTint(this, app.Settings.LowAnxietyColorMode);
        AddChild(UiKit.PaperBackdrop());

        _audio = new AudioDirector { Name = "AudioDirector" };
        AddChild(_audio);

        BuildLayout();

        _distortion = new DistortionOverlay {
            Name = "DistortionOverlay",
            TextJitterEnabled = app.Settings.TextJitterEnabled,
            FluorescentFlickerEnabled = app.Settings.FluorescentFlickerEnabled,
        };
        AddChild(_distortion);

        _session = app.Session is { } existing && existing.View is { } existingView && existingView.Round is >= NodeId.R1 and <= NodeId.R13
            ? existing
            : app.StartStory(Role.Child);

        _storyMode = !_session.IdleSeatsAutoReady;
        _humanRole = _session.PlayerRole ?? Role.Child;
        _viewRole = _humanRole;

        _session.ViewChanged += OnViewChanged;
        _captureStory = OS.GetCmdlineUserArgs().Contains("--capture-story");
        BindCurrent(immediate: true);

        if (_captureStory)
        {
            _ = RunCaptureAsync();
        }
    }

    public override void _ExitTree() => _session.ViewChanged -= OnViewChanged;

    public override void _Process(double delta)
    {
        if (_chapterOverlay is { Visible: true })
        {
            _chapterClock += delta;
            var alpha = Mathf.Clamp(1f - (float)((_chapterClock - 1.1) / 0.5), 0f, 1f);
            _chapterOverlay.Modulate = new Color(1f, 1f, 1f, alpha);
            if (alpha <= 0f)
            {
                _chapterOverlay.Visible = false;
            }
        }

        if (_ended || _endingOverlay.Visible)
        {
            return;
        }

        UpdateTypewriter(delta);
    }

    public override void _UnhandledInput(InputEvent @event)
    {
        if (_ended || @event is not InputEventKey { Pressed: true, Echo: false } key)
        {
            return;
        }

        if (key.Keycode is Key.Space or Key.Enter or Key.KpEnter)
        {
            if (_typeCompleted && !_readyButton.Disabled)
            {
                SubmitReady();
                GetViewport().SetInputAsHandled();
            }

            return;
        }

        if (!_typeCompleted || _scene.Choices.Count == 0)
        {
            return;
        }

        var index = key.Keycode switch {
            Key.Key1 => 0,
            Key.Key2 => 1,
            Key.Key3 => 2,
            _ => -1,
        };

        if (index >= 0 && index < _scene.Choices.Count)
        {
            SubmitChoice(_scene.Choices[index]);
            GetViewport().SetInputAsHandled();
        }
    }

    /// <summary>切换观看视角（只读，不改变玩家自己的席位）。</summary>
    public void SwitchPerspective(Role role)
    {
        if (_viewRole == role)
        {
            return;
        }

        _viewRole = role;
        _sceneKey = string.Empty;
        _usedChoiceKey = string.Empty;
        BindCurrent(immediate: true);
    }

    /// <summary>以指定视角重新开始（剧情模式从 R1 起；样片模式从 R4 起）。</summary>
    public void ReplayAs(Role role)
    {
        _session.ViewChanged -= OnViewChanged;
        _session = _storyMode ? AppHost.Instance.StartStory(role) : AppHost.Instance.StartR4Sample(role);
        _session.ViewChanged += OnViewChanged;

        _storyMode = !_session.IdleSeatsAutoReady;
        _humanRole = role;
        _viewRole = role;
        _sceneKey = string.Empty;
        _usedChoiceKey = string.Empty;
        _companionKey = string.Empty;
        _lastSceneKey = string.Empty;
        _lastLocation = null;
        _lastRound = NodeId.R0;
        if (_chapterOverlay is not null)
        {
            _chapterOverlay.Visible = false;
        }

        _chorusLines.Clear();
        _ended = false;
        _epilogue = false;
        _countdownKey = string.Empty;
        _countdown.Stop();
        _endingOverlay.Visible = false;
        BindCurrent(immediate: true);
    }

    private void BuildLayout()
    {
        var rootColumn = UiKit.Column(0);
        UiKit.FillParent(rootColumn);
        AddChild(rootColumn);

        rootColumn.AddChild(BuildTopBar());

        _stageRoot = new Control {
            SizeFlagsVertical = SizeFlags.ExpandFill,
            ClipContents = true,
        };
        rootColumn.AddChild(_stageRoot);

        _stageCanvas = new StageCanvas();
        UiKit.FillParent(_stageCanvas);
        _stageRoot.AddChild(_stageCanvas);

        _stageVfx = new StageVfxLayer();
        UiKit.FillParent(_stageVfx);
        _stageRoot.AddChild(_stageVfx);

        _chapterOverlay = new TextureRect {
            ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize,
            StretchMode = TextureRect.StretchModeEnum.KeepAspectCovered,
            MouseFilter = MouseFilterEnum.Ignore,
            Visible = false,
        };
        UiKit.FillParent(_chapterOverlay);
        _stageRoot.AddChild(_chapterOverlay);

        BuildActors();
        BuildPropCard();
        BuildChoicesLayer();
        BuildDialogueBox();
        BuildEndingOverlay();

        _transition = new StageTransition();
        UiKit.FillParent(_transition);
        _stageRoot.AddChild(_transition);
    }

    private Control BuildTopBar()
    {
        var bar = new PanelContainer { CustomMinimumSize = new Vector2(0, TopBarHeight) };
        bar.AddThemeStyleboxOverride("panel", MakeBox(new Color(0.95f, 0.93f, 0.89f, 0.96f), Palette.Kraft, 1, 18, 6));

        var column = UiKit.Column(6);
        bar.AddChild(column);

        var topRow = UiKit.Row(14);
        column.AddChild(topRow);

        _sceneLabel = UiKit.Label(string.Empty, UiTheme.BodyFontSize, Palette.Ink);
        _sceneLabel.SizeFlagsHorizontal = SizeFlags.ExpandFill;
        _sceneLabel.SizeFlagsVertical = SizeFlags.ShrinkCenter;
        topRow.AddChild(_sceneLabel);

        _phaseIcon = ArtUi.AddImage(topRow, ArtCatalog.Icon("phase_notice"), new Vector2(28, 28));
        _phaseLabel = UiKit.Label(string.Empty, UiTheme.CaptionFontSize, Palette.RedDeep);
        _phaseLabel.SizeFlagsVertical = SizeFlags.ShrinkCenter;
        topRow.AddChild(_phaseLabel);

        _countdown = new CountdownWidget { SizeFlagsVertical = SizeFlags.ShrinkCenter };
        topRow.AddChild(_countdown);

        _filterIcon = ArtUi.AddImage(topRow, ArtCatalog.Icon("status_filter_l0"), new Vector2(24, 24));
        _biasLabel = UiKit.Label(string.Empty, UiTheme.CaptionFontSize, Palette.Walnut);
        _biasLabel.SizeFlagsVertical = SizeFlags.ShrinkCenter;
        topRow.AddChild(_biasLabel);

        _eventRibbon = new TextureRect {
            CustomMinimumSize = new Vector2(132, 74),
            ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize,
            StretchMode = TextureRect.StretchModeEnum.KeepAspectCovered,
            SizeFlagsVertical = SizeFlags.ShrinkCenter,
            MouseFilter = MouseFilterEnum.Ignore,
        };
        topRow.AddChild(_eventRibbon);

        var bottomRow = UiKit.Row(12);
        column.AddChild(bottomRow);

        foreach (var (role, text) in new[] { (Role.Child, "孩子视角"), (Role.Parent, "家长视角"), (Role.Teacher, "老师视角") })
        {
            var button = UiKit.CompactButton(text);
            var actor = role switch {
                Role.Child => ActorId.Child,
                Role.Parent => ActorId.Parent,
                _ => ActorId.Teacher,
            };
            ArtUi.AddButtonIcon(button, ArtCatalog.Portrait(actor, NodeId.R1), 30);
            button.Pressed += () => SwitchPerspective(role);
            bottomRow.AddChild(button);
            _roleButtons[role] = button;
        }

        _managedIcon = ArtUi.AddImage(bottomRow, ArtCatalog.Icon("solo_managed"), new Vector2(26, 26));

        _statsRow = UiKit.Row(10);
        _statsRow.SizeFlagsHorizontal = SizeFlags.ExpandFill;
        _statsRow.Alignment = BoxContainer.AlignmentMode.Center;
        bottomRow.AddChild(_statsRow);

        var replay = UiKit.CompactButton("以当前视角重演");
        replay.SizeFlagsVertical = SizeFlags.ShrinkCenter;
        replay.Pressed += () => ReplayAs(_viewRole);
        bottomRow.AddChild(replay);

        var menu = UiKit.CompactButton("主菜单");
        menu.SizeFlagsVertical = SizeFlags.ShrinkCenter;
        menu.Pressed += () => AppHost.Instance.Router.GoTo(Route.MainMenu);
        bottomRow.AddChild(menu);

        return bar;
    }

    private void BuildActors()
    {
        foreach (var (slot, leftRatio, rightRatio) in new[] {
            (StageSlot.Left, 0.07f, 0.29f),
            (StageSlot.Center, 0.39f, 0.61f),
            (StageSlot.Right, 0.71f, 0.93f),
        })
        {
            var actor = new CharacterActor {
                Draggable = true,
                AnchorLeft = leftRatio,
                AnchorRight = rightRatio,
                AnchorTop = 1f,
                AnchorBottom = 1f,
                OffsetTop = -(DialogueBoxHeight + 468f),
                OffsetBottom = -DialogueBoxHeight,
            };
            _stageRoot.AddChild(actor);
            _actorViews[slot] = actor;
        }
    }

    private void BuildPropCard()
    {
        _propCard = new PanelContainer {
            AnchorLeft = 0.29f,
            AnchorRight = 0.71f,
            AnchorTop = 0.025f,
            AnchorBottom = 0.025f,
            SizeFlagsVertical = SizeFlags.ShrinkBegin,
            Visible = false,
            MouseFilter = MouseFilterEnum.Ignore,
        };
        _propCard.AddThemeStyleboxOverride("panel", MakeBox(new Color(0.99f, 0.96f, 0.94f, 0.95f), Palette.RedPen, 2, 18, 8));
        ArtUi.ApplyPanel(_propCard, "prop_panel_normal", patch: 18, contentH: 22, contentV: 12);

        var row = UiKit.Row(12);
        _propArt = new TextureRect {
            CustomMinimumSize = new Vector2(92, 92),
            ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize,
            StretchMode = TextureRect.StretchModeEnum.KeepAspectCentered,
            MouseFilter = MouseFilterEnum.Ignore,
            Visible = false,
        };
        row.AddChild(_propArt);

        var column = UiKit.Column(4);
        column.SizeFlagsHorizontal = SizeFlags.ExpandFill;
        _propTitleLabel = UiKit.Label(string.Empty, UiTheme.BodyFontSize, Palette.RedDeep);
        _propBodyLabel = UiKit.Body(string.Empty);
        column.AddChild(_propTitleLabel);
        column.AddChild(_propBodyLabel);
        row.AddChild(column);
        _propCard.AddChild(row);

        _propMark = new TextureRect {
            ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize,
            StretchMode = TextureRect.StretchModeEnum.KeepAspectCentered,
            MouseFilter = MouseFilterEnum.Ignore,
            AnchorLeft = 0.72f,
            AnchorRight = 0.98f,
            AnchorTop = -0.04f,
            AnchorBottom = 0.26f,
            Modulate = new Color(1f, 1f, 1f, 0.35f),
        };
        _propCard.AddChild(_propMark);

        _propStamp = new TextureRect {
            ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize,
            StretchMode = TextureRect.StretchModeEnum.KeepAspectCentered,
            MouseFilter = MouseFilterEnum.Ignore,
            AnchorLeft = 0.84f,
            AnchorRight = 0.99f,
            AnchorTop = 0.62f,
            AnchorBottom = 0.98f,
            Visible = false,
            Modulate = new Color(1f, 0.92f, 0.9f, 0.85f),
        };
        _propCard.AddChild(_propStamp);
        _stageRoot.AddChild(_propCard);
    }

    private void BuildChoicesLayer()
    {
        _choicesPanel = new PanelContainer {
            AnchorLeft = 0.29f,
            AnchorRight = 0.71f,
            AnchorTop = 1f,
            AnchorBottom = 1f,
            OffsetTop = -(DialogueBoxHeight + 356f),
            OffsetBottom = -(DialogueBoxHeight + 16f),
            Visible = false,
        };
        _choicesPanel.AddThemeStyleboxOverride("panel", new StyleBoxEmpty());

        _choicesBox = UiKit.Column(12);
        _choicesBox.Alignment = BoxContainer.AlignmentMode.End;
        _choicesPanel.AddChild(_choicesBox);
        _stageRoot.AddChild(_choicesPanel);
    }

    private void BuildDialogueBox()
    {
        var panel = new PanelContainer {
            AnchorLeft = 0.03f,
            AnchorRight = 0.97f,
            AnchorTop = 1f,
            AnchorBottom = 1f,
            OffsetTop = -(DialogueBoxHeight + 12f),
            OffsetBottom = -12f,
            MouseFilter = MouseFilterEnum.Stop,
        };
        panel.AddThemeStyleboxOverride("panel", MakeBox(new Color(0.96f, 0.94f, 0.89f, 0.96f), Palette.Walnut, 2, 28, 14));
        ArtUi.ApplyPanel(panel, "dialogue_normal", patch: 16, contentH: 30, contentV: 16);

        var column = UiKit.Column(8);
        panel.AddChild(column);

        var headerRow = UiKit.Row(12);
        _speakerBadge = new PanelContainer();
        _speakerBadge.AddThemeStyleboxOverride("panel", MakeBox(Palette.Walnut, Palette.Walnut, 1, 14, 4));
        _speakerLabel = UiKit.Label(string.Empty, UiTheme.BodyFontSize, Colors.White);
        _speakerBadge.AddChild(_speakerLabel);
        headerRow.AddChild(_speakerBadge);

        _chorusIcon = ArtUi.AddImage(headerRow, ArtCatalog.Vfx("message_typing"), new Vector2(24, 24));
        var chorusBar = new PanelContainer { SizeFlagsHorizontal = SizeFlags.ExpandFill };
        ArtUi.ApplyPanel(chorusBar, "solo_recent_line", patch: 12, contentH: 12, contentV: 4);
        _chorusLabel = UiKit.Label("拖动立绘可调整站位 · 双击立绘可切换神态", UiTheme.CaptionFontSize, Palette.Walnut);
        _chorusLabel.SizeFlagsHorizontal = SizeFlags.ExpandFill;
        _chorusLabel.SizeFlagsVertical = SizeFlags.ShrinkCenter;
        chorusBar.AddChild(_chorusLabel);
        headerRow.AddChild(chorusBar);

        _chorusSticker = ArtUi.AddImage(headerRow, ArtCatalog.Sticker("listen"), new Vector2(34, 34), keepAspect: false);
        column.AddChild(headerRow);

        _lineLabel = new RichTextLabel {
            BbcodeEnabled = true,
            FitContent = false,
            ScrollActive = false,
            SizeFlagsVertical = SizeFlags.ExpandFill,
            MouseFilter = MouseFilterEnum.Ignore,
        };
        _lineLabel.AddThemeFontSizeOverride("normal_font_size", 25);
        _lineLabel.AddThemeFontSizeOverride("bold_font_size", 25);
        _lineLabel.AddThemeColorOverride("default_color", Palette.Ink);
        _lineLabel.AddThemeConstantOverride("line_separation", 8);
        column.AddChild(_lineLabel);

        var footerRow = UiKit.Row(12);
        _subtextLabel = UiKit.Body(string.Empty);
        _subtextLabel.SizeFlagsHorizontal = SizeFlags.ExpandFill;
        footerRow.AddChild(_subtextLabel);

        _hintLabel = UiKit.Label(string.Empty, UiTheme.CaptionFontSize, Palette.RedDeep);
        _hintLabel.SizeFlagsVertical = SizeFlags.ShrinkEnd;
        footerRow.AddChild(_hintLabel);

        _readyButton = UiKit.Button(string.Empty);
        _readyButton.SizeFlagsVertical = SizeFlags.ShrinkEnd;
        _readyButton.Pressed += SubmitReady;
        footerRow.AddChild(_readyButton);
        column.AddChild(footerRow);

        _stageRoot.AddChild(panel);
    }

    private void BuildEndingOverlay()
    {
        _endingOverlay = new Control {
            Visible = false,
            MouseFilter = MouseFilterEnum.Stop,
        };
        UiKit.FillParent(_endingOverlay);

        var dim = new ColorRect { Color = new Color(0.10f, 0.10f, 0.11f, 0.58f), MouseFilter = MouseFilterEnum.Ignore };
        UiKit.FillParent(dim);
        _endingOverlay.AddChild(dim);

        _endingBackdrop = new TextureRect {
            ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize,
            StretchMode = TextureRect.StretchModeEnum.KeepAspectCovered,
            MouseFilter = MouseFilterEnum.Ignore,
            Modulate = new Color(1f, 1f, 1f, 0.85f),
        };
        UiKit.FillParent(_endingBackdrop);
        _endingOverlay.AddChild(_endingBackdrop);

        var center = new CenterContainer();
        UiKit.FillParent(center);
        _endingOverlay.AddChild(center);

        var card = new PanelContainer();
        card.CustomMinimumSize = new Vector2(820, 0);
        card.AddThemeStyleboxOverride("panel", MakeBox(Palette.Paper, Palette.Walnut, 2, 32, 26));
        ArtUi.ApplyPanel(card, "review_panel_normal", patch: 18, contentH: 36, contentV: 26);
        center.AddChild(card);

        // 复盘面板贴图中心是半透明的，先垫一层不透明纸面，避免结局图透上来影响阅读
        var paper = new ColorRect { Color = new Color(0.96f, 0.94f, 0.89f, 0.97f), MouseFilter = MouseFilterEnum.Ignore };
        card.AddChild(paper);

        var column = UiKit.Column(16);
        card.AddChild(column);

        var titleRow = UiKit.Row(12);
        _endingTitleLabel = UiKit.Label("R1–R12 已演完", UiTheme.HeadingFontSize, Palette.Ink);
        _endingTitleLabel.SizeFlagsHorizontal = SizeFlags.ExpandFill;
        titleRow.AddChild(_endingTitleLabel);
        _endingRank = new TextureRect {
            CustomMinimumSize = new Vector2(64, 64),
            ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize,
            StretchMode = TextureRect.StretchModeEnum.KeepAspectCentered,
            MouseFilter = MouseFilterEnum.Ignore,
            Visible = false,
        };
        titleRow.AddChild(_endingRank);
        _endingStamp = ArtUi.AddImage(titleRow, ArtCatalog.Vfx("stamp_ending"), new Vector2(64, 64));
        column.AddChild(titleRow);

        _endingLabel = UiKit.Body(string.Empty);
        _endingLabel.AddThemeColorOverride("font_color", Palette.RedDeep);
        column.AddChild(_endingLabel);
        column.AddChild(UiKit.Body("剥除滤镜的真相时间轴此时才会解锁：三个人在同一回合里，各自承受的不是同一件事。"));

        _echoRow = UiKit.Row(10);
        _echoRow.Alignment = BoxContainer.AlignmentMode.Center;
        column.AddChild(_echoRow);

        _endingActions = UiKit.Row(12);
        column.AddChild(_endingActions);

        _reviewButton = UiKit.Button("查看真相复盘");
        ArtUi.AddButtonIcon(_reviewButton, ArtCatalog.Panel("review_timeline_node"), 24);
        _reviewButton.Pressed += () => AppHost.Instance.Router.GoTo(Route.TruthReview);
        _endingActions.AddChild(_reviewButton);

        _epilogueActions = UiKit.Row(12);
        column.AddChild(_epilogueActions);

        foreach (var (role, text) in new[] { (Role.Child, "以孩子视角重演"), (Role.Parent, "以家长视角重演"), (Role.Teacher, "以老师视角重演") })
        {
            var button = UiKit.Button(text, UiTheme.CaptionFontSize);
            button.Pressed += () => ReplayAs(role);
            _endingActions.AddChild(button);
        }

        var menu = UiKit.Button("返回主菜单", UiTheme.CaptionFontSize);
        menu.Pressed += () => AppHost.Instance.Router.GoTo(Route.MainMenu);
        _endingActions.AddChild(menu);

        // 结局层独立挂到高层 CanvasLayer：覆盖顶栏与视觉异化叠加层，避免被舞台裁剪或底层按钮穿透
        var layer = new CanvasLayer { Name = "EndingLayer", Layer = 120 };
        AddChild(layer);
        _endingOverlay.Theme = UiKit.Theme;
        layer.AddChild(_endingOverlay);
    }

    private void OnViewChanged(ProjectedView _) => BindCurrent();

    private void BindCurrent(bool immediate = false)
    {
        if (_ended)
        {
            return;
        }

        if (_epilogue)
        {
            if (_session.View is { } epilogueView)
            {
                UpdateEpilogue(epilogueView);
            }

            return;
        }

        PlayCompanions();

        if (_session.View is not { } humanView)
        {
            return;
        }

        var view = _session.ViewFor(_viewRole) ?? humanView;
        RefreshRoleButtons(_viewRole);
        RefreshChrome(view);

        if (view.Round == NodeId.R13 || (_session.IdleSeatsAutoReady && view.Round > NodeId.R4))
        {
            if (view.Round == NodeId.R13)
            {
                ShowEpilogue(view);
            }
            else
            {
                ShowEnding(view);
            }

            return;
        }

        var scene = _director.DirectionFor(_viewRole, view);
        var key = $"{_viewRole}|{view.Round}|{view.Phase}|{scene.SceneTitle}|{scene.Line}";
        if (key == _sceneKey)
        {
            if (immediate && !_typeCompleted)
            {
                _typeCompleted = true;
                _visibleChars = scene.Line.Length;
                RenderLine();
                _choicesPanel.Visible = scene.Choices.Count > 0 && !_ended;
            }

            RefreshInteraction(scene, view, humanView);
            return;
        }

        _scene = scene;
        _sceneKey = key;
        _usedChoiceKey = string.Empty;
        RenderScene(scene, view, humanView, immediate);
    }

    private void PlayCompanions()
    {
        if (!_storyMode)
        {
            return;
        }

        // 阶段可能在提交过程中连续推进；这里逐段补齐两席托管，最多 6 段
        for (var guard = 0; guard < 6; guard++)
        {
            if (_session.View is not { } view || view.Round == NodeId.R13)
            {
                return;
            }

            var key = $"{view.Round}|{view.Phase}";
            if (key == _companionKey)
            {
                return;
            }

            _companionKey = key;
            foreach (var role in new[] { Role.Child, Role.Parent, Role.Teacher })
            {
                if (role == _humanRole || _session.ViewFor(role) is not { } seatView)
                {
                    continue;
                }

                var beats = _companion.Plan(role, seatView);
                foreach (var beat in beats)
                {
                    _ = _session.SubmitAs(role, beat.Intent);
                }

                var line = beats.FirstOrDefault(beat => beat.VisibleLine is not null)?.VisibleLine;
                if (line is not null)
                {
                    PushChorus($"{RoleName(role)}：{line}");
                }
            }

            RefreshChorus();
        }
    }

    private void PushChorus(string line)
    {
        _chorusLines.Enqueue(line);
        while (_chorusLines.Count > 3)
        {
            _ = _chorusLines.Dequeue();
        }
    }

    private void RefreshChorus()
    {
        _chorusLabel.Text = _chorusLines.Count == 0
            ? "拖动立绘可调整站位 · 双击立绘可切换神态"
            : string.Join("　｜　", _chorusLines);

        if (_chorusIcon is not null)
        {
            _chorusIcon.Texture = ArtCatalog.Vfx(_chorusLines.Count == 0 ? "message_typing" : "message_unread");
        }

        if (_chorusSticker is not null)
        {
            _chorusSticker.Texture = ArtCatalog.Sticker(StickerFor(_session.View?.Round ?? NodeId.R1));
        }
    }

    private static string StickerFor(NodeId round) => round switch {
        NodeId.R1 => "listen",
        NodeId.R2 => "tense",
        NodeId.R3 => "thinking",
        NodeId.R4 => "sad",
        NodeId.R5 => "tired",
        NodeId.R6 => "wait",
        NodeId.R7 => "surprised",
        NodeId.R8 => "thanks",
        NodeId.R9 => "breathe",
        NodeId.R10 => "okay",
        NodeId.R11 => "apology",
        _ => "warm",
    };

    private static Texture2D? ChoiceTexture(StageChoice choice) => choice.ArtKind switch {
        StageChoiceArt.ActionCard => ArtCatalog.ActionCard(choice.ArtId ?? string.Empty),
        StageChoiceArt.ScriptCard => ArtCatalog.ScriptCard(choice.ArtId ?? string.Empty),
        StageChoiceArt.Event => ArtCatalog.Event(choice.ArtId ?? string.Empty),
        _ => null,
    };

    private void RenderScene(StageScene scene, ProjectedView view, ProjectedView humanView, bool immediate)
    {
        var sceneChanged = _lastLocation != scene.Location || _lastSceneKey != scene.SceneKey;
        if (sceneChanged)
        {
            _stageCanvas.SetScene(scene.SceneKey, scene.Location, immediate);
            if (!immediate)
            {
                _transition.Play(TransitionKindFor(scene.SceneKey));
            }

            _lastLocation = scene.Location;
            _lastSceneKey = scene.SceneKey;
        }

        if (_lastRound != view.Round)
        {
            _lastRound = view.Round;
            ShowChapterTitle(view.Round);
        }

        if (_eventRibbon is not null && scene.EventArtId is { } eventId)
        {
            _eventRibbon.Texture = ArtCatalog.Event(eventId);
        }

        _sceneLabel.Text = $"{view.Round} · {view.Round.GetStandardName()}　｜　{scene.SceneTitle}";

        var speakerColor = scene.Speaker switch {
            ActorId.Parent => Palette.Walnut,
            ActorId.Child => Color.FromHtml("#3C5F8A"),
            ActorId.Teacher => Palette.Blackboard,
            _ => Color.FromHtml("#5B544B"),
        };
        _speakerBadge.AddThemeStyleboxOverride("panel", MakeBox(speakerColor, speakerColor, 1, 14, 4));
        _speakerLabel.Text = DramaSimEngine.ActorDisplayName(scene.Speaker);

        _subtextLabel.Text = scene.Subtext;
        _visibleChars = immediate ? scene.Line.Length : 0;
        _typeAccum = 0;
        _typeCompleted = immediate;
        RenderLine();
        RefreshActors(scene, immediate);
        RefreshProp(scene);
        BuildChoiceButtons(scene);
        RefreshInteraction(scene, view, humanView);

        if (immediate)
        {
            _choicesPanel.Visible = scene.Choices.Count > 0 && !_ended;
        }
    }

    private void RefreshChrome(ProjectedView view)
    {
        if (Enum.TryParse<TurnPhase>(view.Phase, out var phase))
        {
            var rule = PhaseRules.Get(phase);
            _phaseLabel.Text = $"阶段 {(int)phase}/6 · {rule.ChineseName}";
        }
        else
        {
            _phaseLabel.Text = view.Phase;
        }

        if (_phaseIcon is not null)
        {
            _phaseIcon.Texture = ArtCatalog.Icon(ArtCatalog.PhaseIcon(view.Phase));
        }

        UpdateCountdown(view);
        var stage = VisualStageOf(view);
        var biasName = view.BiasLevel switch {
            BiasLevel.Moderate => "中度失真",
            BiasLevel.Severe => "重度失真",
            _ => "轻度滤镜",
        };
        _biasLabel.Text = $"认知滤镜 {biasName} · 视觉异化 Lv.{stage}";
        if (_filterIcon is not null)
        {
            _filterIcon.Texture = ArtCatalog.Icon($"status_filter_l{stage}");
        }

        RefreshStatsBar(view);
        _stageVfx.SetStage(stage);
        _distortion.SetStage(stage);
        _audio.UpdatePsychologicalFilter(view);
    }

    private void RefreshStatsBar(ProjectedView view)
    {
        foreach (var child in _statsRow.GetChildren())
        {
            _statsRow.RemoveChild(child);
            child.QueueFree();
        }

        foreach (var (code, name, value) in VisibleStatsOf(view))
        {
            var pill = new PanelContainer();
            pill.AddThemeStyleboxOverride("panel", MakeBox(Palette.PaperShadow, Palette.Kraft, 1, 8, 3));
            var row = UiKit.Row(4);
            ArtUi.AddImage(row, ArtCatalog.Icon(ArtCatalog.StatIcon(code)), new Vector2(20, 20));
            row.AddChild(UiKit.Label($"{name} {value}", UiTheme.CaptionFontSize, Palette.Ink));
            pill.AddChild(row);
            _statsRow.AddChild(pill);
        }
    }

    // 倒计时仅在世界观要求限时抉择的关键剧情场景出现，普通阶段默认隐藏。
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
        _hintLabel.Text = "限时已到：请立即做出这一轮选择。";
        _audio.PlaySfx(SfxCatalog.ClockTickUrgent);
    }

    // 只展示当前视角自身的指标；他方数值在视图类型层面就不存在
    private static IReadOnlyList<(string Code, string Name, string Value)> VisibleStatsOf(ProjectedView view) => view switch {
        ChildView child => [
            ("SAN", "心理防线", child.SelfState.San.ToString()),
            ("SELF", "自我认同", child.SelfState.Self.ToString()),
            ("STA", "精力值", child.SelfState.Sta.ToString()),
            ("TRUST_P", "亲子信任", child.SelfState.TrustP.ToString()),
            ("TRUST_T", "师生信任", child.SelfState.TrustT.ToString()),
        ],
        ParentView parent => [
            ("FUND", "家庭资金", $"{parent.SelfState.FundK:0}K"),
            ("ANX_P", "攀比焦虑", parent.SelfState.AnxP.ToString()),
            ("EMP_P", "愧疚共情", parent.SelfState.EmpP.ToString()),
            ("EXT_P", "外部压力", parent.SelfState.ExtP.ToString()),
        ],
        TeacherView teacher => [
            ("KPI_T", "教学绩效", teacher.SelfState.KpiT.ToString()),
            ("BURNOUT_T", "职业倦怠", teacher.SelfState.BurnoutT.ToString()),
            ("IDEAL_T", "教育初心", teacher.SelfState.IdealT.ToString()),
            ("ATTN_T", "关注配额", teacher.SelfState.AttnT.ToString()),
        ],
        _ => [],
    };

    private static int VisualStageOf(ProjectedView view) => view switch {
        ParentView parent => parent.SelfState.VisualStage,
        ChildView child => child.SelfState.VisualStage,
        TeacherView teacher => teacher.SelfState.VisualStage,
        _ => 0,
    };

    private void RefreshRoleButtons(Role active)
    {
        var round = _session.View?.Round ?? NodeId.R1;
        foreach (var (role, button) in _roleButtons)
        {
            var isActive = role == active;
            button.Modulate = isActive ? Colors.White : new Color(1f, 1f, 1f, 0.72f);
            button.AddThemeColorOverride("font_color", isActive ? Palette.RedDeep : Palette.Ink);
            var actor = role switch {
                Role.Child => ActorId.Child,
                Role.Parent => ActorId.Parent,
                _ => ActorId.Teacher,
            };
            button.Icon = isActive
                ? ArtCatalog.Portrait(actor, round)
                : ArtCatalog.Icon(ArtCatalog.RoleIcon(role));
        }

        if (_managedIcon is not null)
        {
            _managedIcon.Visible = _storyMode;
        }
    }

    private void RefreshActors(StageScene scene, bool immediate)
    {
        var round = _session.View?.Round ?? NodeId.R1;
        var echo = round == NodeId.R13;
        foreach (var actor in _actorViews.Values)
        {
            actor.Configure(ActorId.None, ActorMood.Calm, isSpeaking: false, immediate, round, echo);
        }

        // 独角戏且带选项时，把 Centre 让到左侧，避免选项面板遮住面部
        var hasChoices = scene.Choices.Count > 0;
        var soloCenter = hasChoices && scene.Actors.Count == 1 && scene.Actors[0].Slot == StageSlot.Center;

        foreach (var placement in scene.Actors)
        {
            var slot = soloCenter ? StageSlot.Left : placement.Slot;
            if (_actorViews.TryGetValue(slot, out var actor))
            {
                actor.Configure(placement.Actor, placement.Mood, placement.IsSpeaking, immediate, round, echo);
            }
        }
    }

    private void RefreshProp(StageScene scene)
    {
        if (scene.Prop is not { } prop)
        {
            _propCard.Visible = false;
            return;
        }

        _propTitleLabel.Text = prop.Title;
        _propBodyLabel.Text = prop.Body;
        _propCard.Visible = true;

        if (_propArt is not null)
        {
            _propArt.Texture = ArtCatalog.Prop(scene.PropArtId) ?? ArtCatalog.Event(scene.EventArtId);
            _propArt.Visible = _propArt.Texture is not null;
        }

        if (_propMark is not null)
        {
            var round = _session.View?.Round ?? NodeId.R1;
            var index = ((int)round + (int)(_session.View?.Phase?.Length ?? 0)) % 8 + 1;
            _propMark.Texture = ArtCatalog.Vfx($"paper_mark_{index:00}");
        }
    }

    private void BuildChoiceButtons(StageScene scene)
    {
        foreach (var child in _choicesBox.GetChildren())
        {
            _choicesBox.RemoveChild(child);
            child.QueueFree();
        }

        for (var index = 0; index < scene.Choices.Count; index++)
        {
            var choice = scene.Choices[index];
            var button = UiKit.ChoiceButton($"[{index + 1}]  {choice.Label}\n    {choice.Hint}");
            ArtUi.ApplyButton(button, "choice_normal", "choice_key", "choice_final");
            if (ChoiceTexture(choice) is { } texture)
            {
                button.Icon = texture;
                button.ExpandIcon = true;
                button.AddThemeConstantOverride("icon_max_width", 56);
            }

            button.Pressed += () => SubmitChoice(choice);
            _choicesBox.AddChild(button);
        }

        _choicesPanel.Visible = false;
    }

    private void RefreshInteraction(StageScene scene, ProjectedView view, ProjectedView humanView)
    {
        var canAct = _viewRole == _humanRole;
        _readyButton.Text = scene.ReadyText;
        _readyButton.Disabled = !canAct || humanView.IsReady;
        _readyButton.Modulate = _readyButton.Disabled ? new Color(1f, 1f, 1f, 0.55f) : Colors.White;
        ArtUi.AddButtonIcon(_readyButton, ArtCatalog.Icon("status_ready"), 20);

        var choiceUsed = _usedChoiceKey == _sceneKey;
        var choicesBlocked = !canAct || humanView.IsReady || choiceUsed;
        if (_propStamp is not null)
        {
            _propStamp.Texture = ArtCatalog.Vfx(humanView.IsReady ? "stamp_read" : "stamp_locked");
            _propStamp.Visible = _propCard.Visible && (humanView.IsReady || choiceUsed);
        }
        foreach (var child in _choicesBox.GetChildren())
        {
            if (child is Button button)
            {
                button.Disabled = choicesBlocked;
                button.Modulate = choicesBlocked ? new Color(1f, 1f, 1f, 0.55f) : Colors.White;
            }
        }

        _hintLabel.Text = !canAct
            ? $"正在观看{RoleName(_viewRole)}视角；切回{RoleName(_humanRole)}才能操作。"
            : humanView.IsReady
                ? "本阶段你已就绪；另外两席由剧情托管推进。"
                : choiceUsed ? "选择已提交，等待该阶段结算。" : string.Empty;
    }

    private void UpdateTypewriter(double delta)
    {
        if (_typeCompleted)
        {
            return;
        }

        _typeAccum += delta * TypewriterCharsPerSecond;
        var nextChars = Math.Min(_scene.Line.Length, (int)_typeAccum);
        if (nextChars != _visibleChars)
        {
            _visibleChars = nextChars;
            RenderLine();
        }

        if (_visibleChars < _scene.Line.Length)
        {
            return;
        }

        _typeCompleted = true;
        RenderLine();
        _choicesPanel.Visible = _scene.Choices.Count > 0 && !_ended;
        if (_session.View is { } humanView && _session.ViewFor(_viewRole) is { } view)
        {
            RefreshInteraction(_scene, view, humanView);
        }
    }

    private void RenderLine()
    {
        var line = _scene.Line;
        var slice = _visibleChars >= line.Length ? line : line[.._visibleChars];
        _lineLabel.Text = EscapeBbcode(slice);
    }

    private void SubmitChoice(StageChoice choice)
    {
        if (_ended || _viewRole != _humanRole || _session.View is not { } humanView || humanView.IsReady)
        {
            return;
        }

        _usedChoiceKey = _sceneKey;
        var result = _session.Submit(choice.Intent);
        if (!result.IsAccepted)
        {
            _usedChoiceKey = string.Empty;
            _hintLabel.Text = result.Reason ?? "该选择被权威端拒绝。";
            RefreshInteraction(_scene, _session.ViewFor(_viewRole) ?? humanView, humanView);
            return;
        }

        _audio.PlaySfx(choice.SfxId);
        _hintLabel.Text = "已提交，等待该阶段结算。";
    }

    private void SubmitReady()
    {
        if (_ended || _viewRole != _humanRole || _readyButton.Disabled)
        {
            return;
        }

        var result = _session.Submit(_scene.ReadyIntent);
        if (!result.IsAccepted)
        {
            _hintLabel.Text = result.Reason ?? "该操作被权威端拒绝。";
            return;
        }

        _audio.PlaySfx("sfx_stamp_seal");
    }

    private void ShowEnding(ProjectedView view)
    {
        _ended = true;
        _countdownKey = string.Empty;
        _countdown.Stop();
        _choicesPanel.Visible = false;
        _hintLabel.Text = string.Empty;
        _epilogueActions.Visible = false;
        _stageVfx.SetStage(0);
        _distortion.SetStage(0);

        var sampleOnly = _session.IdleSeatsAutoReady;
        _endingTitleLabel.Text = sampleOnly ? "R4 样片 · 本回合结束" : "R1–R12 已演完";
        _reviewButton.Visible = !sampleOnly;
        _endingLabel.Text = sampleOnly
            ? $"权威端已进入 {view.Round} · {view.Round.GetStandardName()}。本样片只演 R4，可换视角重演。"
            : $"权威端已进入 {view.Round} · {view.Round.GetStandardName()}。";
        if (_endingBackdrop is not null)
        {
            _endingBackdrop.Texture = ArtCatalog.Event(view.Round.ToString()) ?? ArtCatalog.Scene("admissions_desk_day");
        }

        if (_endingRank is not null)
        {
            _endingRank.Visible = false;
        }

        ClearChildren(_echoRow);
        _endingOverlay.Visible = true;
    }

    // R13 终章：志愿博弈由玩家自己选，之后按规则结算；真相复盘在结算完成后解锁
    private void ShowEpilogue(ProjectedView view)
    {
        _epilogue = true;
        _countdownKey = string.Empty;
        _countdown.Stop();
        _choicesPanel.Visible = false;
        _hintLabel.Text = string.Empty;
        _sceneLabel.Text = "R13 · 终章 · 高考放榜与志愿博弈";
        _biasLabel.Text = "认知滤镜已剥除";
        if (_filterIcon is not null)
        {
            _filterIcon.Texture = ArtCatalog.Icon("status_filter_l0");
        }

        _stageVfx.SetStage(0);
        _distortion.SetStage(0);
        _endingOverlay.Visible = true;
        UpdateEpilogue(view);
    }

    private void UpdateEpilogue(ProjectedView view)
    {
        var stage = EpilogueStageName(view.Phase);
        _endingTitleLabel.Text = $"终章 · {stage}";

        var unlocked = _session.TryGetTruthTimeline() is not null;
        _reviewButton.Visible = unlocked;
        _reviewButton.Disabled = !unlocked;
        _epilogueActions.Visible = !unlocked;

        if (view.EpilogueSettlement is { } verdict)
        {
            if (_endingBackdrop is not null)
            {
                _endingBackdrop.Texture = ArtCatalog.Ending(verdict.EndingId);
            }

            if (_endingRank is not null)
            {
                _endingRank.Texture = ArtCatalog.RankBadge(verdict.EndingSpectrum.ToString());
                _endingRank.Visible = true;
            }

            UpdateEchoRow(verdict);
        }
        else if (_endingBackdrop is not null)
        {
            _endingBackdrop.Texture = ArtCatalog.Scene("admissions_desk_day");
        }

        foreach (var child in _epilogueActions.GetChildren())
        {
            _epilogueActions.RemoveChild(child);
            child.QueueFree();
        }

        if (!unlocked)
        {
            if (view.Phase.Contains("Volunteer", StringComparison.Ordinal))
            {
                foreach (var (label, intent) in VolunteerChoices())
                {
                    var button = UiKit.Button(label, UiTheme.CaptionFontSize);
                    button.Pressed += () => _ = _session.Submit(intent);
                    _epilogueActions.AddChild(button);
                }
            }

            var fastForward = UiKit.Button("快进结算", UiTheme.CaptionFontSize);
            ArtUi.AddButtonIcon(fastForward, ArtCatalog.Icon("solo_fast_forward"), 20);
            fastForward.Pressed += FastForwardEpilogue;
            _epilogueActions.AddChild(fastForward);
        }

        _endingLabel.Text = unlocked
            ? "结算完成，真相时间轴已解锁：同一回合里，三个人各自承受的不是同一件事。"
            : $"{stage} · 剩余 {view.PhaseEndsInSeconds:0}s。终章按规则结算，也可以快进。";
    }

    private IReadOnlyList<(string Label, PlayerIntent Intent)> VolunteerChoices() => _humanRole switch {
        Role.Child => [
            ("填自己真正想去的", new SubmitVolunteerOption(true)),
            ("按家长的意思来", new SubmitVolunteerOption(false)),
        ],
        Role.Parent => [("强改锁死志愿", new ForceLockVolunteer())],
        _ => [
            ("背书尊重学生志向", new EndorseVolunteer(true)),
            ("不背书", new EndorseVolunteer(false)),
        ],
    };

    private void FastForwardEpilogue()
    {
        for (var index = 0; index < 8; index++)
        {
            if (_session.TryGetTruthTimeline() is not null)
            {
                break;
            }

            _session.Tick(30);
        }

        if (_session.View is { } view)
        {
            UpdateEpilogue(view);
        }
    }

    private void UpdateEchoRow(EndingVerdict verdict)
    {
        ClearChildren(_echoRow);
        foreach (var role in new[] { Role.Child, Role.Parent, Role.Teacher })
        {
            var index = ArtCatalog.EchoIndex(role, verdict.EndingId, verdict);
            var card = UiKit.Column(4);
            card.Alignment = BoxContainer.AlignmentMode.Center;
            var image = new TextureRect {
                Texture = ArtCatalog.Echo(role, index),
                CustomMinimumSize = new Vector2(196, 110),
                ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize,
                StretchMode = TextureRect.StretchModeEnum.KeepAspectCovered,
                MouseFilter = MouseFilterEnum.Ignore,
            };
            card.AddChild(image);
            card.AddChild(UiKit.Label($"{RoleName(role)} · 十年后回响", UiTheme.CaptionFontSize, Palette.Walnut));
            _echoRow.AddChild(card);
        }

        _echoRow.Visible = true;
    }

    private void ShowChapterTitle(NodeId round)
    {
        if (_chapterOverlay is null || _captureStory || ArtCatalog.ChapterTitle(round) is not { } title)
        {
            return;
        }

        _chapterOverlay.Texture = title;
        _chapterOverlay.Modulate = Colors.White;
        _chapterOverlay.Visible = true;
        _chapterClock = 0;
    }

    private static string TransitionKindFor(string sceneKey)
    {
        if (sceneKey.Contains("night", StringComparison.Ordinal))
        {
            return "lights_out";
        }

        if (sceneKey.Contains("corridor", StringComparison.Ordinal))
        {
            return "corridor";
        }

        return sceneKey.Contains("rally", StringComparison.Ordinal) || sceneKey.Contains("banquet", StringComparison.Ordinal)
            ? "time_passage"
            : "page_turn";
    }

    private static void ClearChildren(Control control)
    {
        foreach (var child in control.GetChildren())
        {
            control.RemoveChild(child);
            child.QueueFree();
        }
    }

    private static string EpilogueStageName(string phase) => phase switch {
        "ScoreReveal" => "成绩放榜",
        "VolunteerLockIn" => "志愿填报锁死博弈",
        "Settlement" or "Epilogue_Settlement" => "双层结局判定",
        "TruthReview" or "R13_Epilogue_Review" => "真相揭晓复盘",
        "Echo" => "十年后回响",
        _ => phase,
    };

    private static string RoleName(Role role) => role switch {
        Role.Parent => "家长",
        Role.Child => "孩子",
        _ => "老师",
    };

    // 图形界面验收：三视角各截一张，再截一张带选项的阶段 2
    private async Task RunCaptureAsync()
    {
        var shotDirectory = ProjectSettings.GlobalizePath("res://../.screenshots");
        Directory.CreateDirectory(shotDirectory);

        foreach (var (role, fileName) in new[] {
            (Role.Child, "story_stage_child.png"),
            (Role.Parent, "story_stage_parent.png"),
            (Role.Teacher, "story_stage_teacher.png"),
        })
        {
            SwitchPerspective(role);
            BindCurrent(immediate: true);
            await WaitFramesAsync(30);
            await SaveShotAsync(Path.Combine(shotDirectory, fileName));
        }

        SwitchPerspective(Role.Child);
        _ = _session.Submit(new Acknowledge());
        BindCurrent(immediate: true);
        await WaitFramesAsync(30);
        await SaveShotAsync(Path.Combine(shotDirectory, "story_stage_choices.png"));

        GetTree().Quit(0);
    }

    private async Task WaitFramesAsync(int count)
    {
        for (var index = 0; index < count; index++)
        {
            await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
        }
    }

    private async Task SaveShotAsync(string path)
    {
        await ToSignal(RenderingServer.Singleton, RenderingServer.SignalName.FramePostDraw);
        var image = GetViewport().GetTexture().GetImage();
        image.SavePng(path);
        GD.Print($"[Capture] 已保存截图：{path}");
    }

    private static string EscapeBbcode(string text)
    {
        if (string.IsNullOrEmpty(text))
        {
            return string.Empty;
        }

        var builder = new StringBuilder(text.Length + 8);
        foreach (var ch in text)
        {
            if (ch == '[')
            {
                builder.Append("[lb]");
            }
            else if (ch == ']')
            {
                builder.Append("[rb]");
            }
            else
            {
                builder.Append(ch);
            }
        }

        return builder.ToString();
    }

    private static StyleBoxFlat MakeBox(Color background, Color border, int borderWidth, int padH, int padV)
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
