using System.Text;
using AFYG.Client.App;
using AFYG.Client.Audio;
using AFYG.Client.Session;
using AFYG.Client.Ui;
using AFYG.Client.Visual;
using AFYG.GameCore.Authority;
using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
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

    private Control _stageRoot = null!;

    private Label _sceneLabel = null!;

    private Label _phaseLabel = null!;

    private Label _timerLabel = null!;

    private Label _biasLabel = null!;

    private Label _chorusLabel = null!;

    private HBoxContainer _statsRow = null!;

    private PanelContainer _propCard = null!;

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

    private PanelContainer _endingOverlay = null!;

    private Label _endingTitleLabel = null!;

    private Label _endingLabel = null!;

    private HBoxContainer _epilogueActions = null!;

    private HBoxContainer _endingActions = null!;

    private Button _reviewButton = null!;

    private bool _epilogue;

    private DistortionOverlay _distortion = null!;

    private AudioDirector _audio = null!;

    private DramaLocation? _lastLocation;

    private string _sceneKey = string.Empty;

    private string _usedChoiceKey = string.Empty;

    private string _companionKey = string.Empty;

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
        BindCurrent(immediate: true);

        if (OS.GetCmdlineUserArgs().Contains("--capture-story"))
        {
            _ = RunCaptureAsync();
        }
    }

    public override void _ExitTree() => _session.ViewChanged -= OnViewChanged;

    public override void _Process(double delta)
    {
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
        _chorusLines.Clear();
        _ended = false;
        _epilogue = false;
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

        BuildActors();
        BuildPropCard();
        BuildChoicesLayer();
        BuildDialogueBox();
        BuildEndingOverlay();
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

        _phaseLabel = UiKit.Label(string.Empty, UiTheme.CaptionFontSize, Palette.RedDeep);
        _phaseLabel.SizeFlagsVertical = SizeFlags.ShrinkCenter;
        topRow.AddChild(_phaseLabel);

        _timerLabel = UiKit.Label(string.Empty, UiTheme.HeadingFontSize, Palette.RedDeep);
        _timerLabel.SizeFlagsVertical = SizeFlags.ShrinkCenter;
        topRow.AddChild(_timerLabel);

        _biasLabel = UiKit.Label(string.Empty, UiTheme.CaptionFontSize, Palette.Walnut);
        _biasLabel.SizeFlagsVertical = SizeFlags.ShrinkCenter;
        topRow.AddChild(_biasLabel);

        var bottomRow = UiKit.Row(12);
        column.AddChild(bottomRow);

        foreach (var (role, text) in new[] { (Role.Child, "孩子视角"), (Role.Parent, "家长视角"), (Role.Teacher, "老师视角") })
        {
            var button = MakeCompactButton(text);
            button.Pressed += () => SwitchPerspective(role);
            bottomRow.AddChild(button);
            _roleButtons[role] = button;
        }

        _statsRow = UiKit.Row(10);
        _statsRow.SizeFlagsHorizontal = SizeFlags.ExpandFill;
        _statsRow.Alignment = BoxContainer.AlignmentMode.Center;
        bottomRow.AddChild(_statsRow);

        var replay = MakeCompactButton("以当前视角重演");
        replay.SizeFlagsVertical = SizeFlags.ShrinkCenter;
        replay.Pressed += () => ReplayAs(_viewRole);
        bottomRow.AddChild(replay);

        var menu = MakeCompactButton("主菜单");
        menu.SizeFlagsVertical = SizeFlags.ShrinkCenter;
        menu.Pressed += () => AppHost.Instance.Router.GoTo(Route.MainMenu);
        bottomRow.AddChild(menu);

        return bar;
    }

    private static Button MakeCompactButton(string text)
    {
        var button = UiKit.Button(text, UiTheme.CaptionFontSize);
        button.AddThemeStyleboxOverride("normal", MakeBox(Palette.Paper, Palette.Kraft, 1, 12, 3));
        button.AddThemeStyleboxOverride("hover", MakeBox(Palette.RedDocument, Palette.RedDeep, 1, 12, 3));
        button.AddThemeStyleboxOverride("pressed", MakeBox(Palette.PaperShadow, Palette.RedDeep, 1, 12, 3));
        return button;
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

        var column = UiKit.Column(4);
        _propTitleLabel = UiKit.Label(string.Empty, UiTheme.BodyFontSize, Palette.RedDeep);
        _propBodyLabel = UiKit.Body(string.Empty);
        column.AddChild(_propTitleLabel);
        column.AddChild(_propBodyLabel);
        _propCard.AddChild(column);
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

        _choicesBox = UiKit.Column(10);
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

        var column = UiKit.Column(8);
        panel.AddChild(column);

        var headerRow = UiKit.Row(12);
        _speakerBadge = new PanelContainer();
        _speakerBadge.AddThemeStyleboxOverride("panel", MakeBox(Palette.Walnut, Palette.Walnut, 1, 14, 4));
        _speakerLabel = UiKit.Label(string.Empty, UiTheme.BodyFontSize, Colors.White);
        _speakerBadge.AddChild(_speakerLabel);
        headerRow.AddChild(_speakerBadge);

        _chorusLabel = UiKit.Label("拖动立绘可调整站位 · 双击立绘可切换神态", UiTheme.CaptionFontSize, Palette.Walnut);
        _chorusLabel.SizeFlagsHorizontal = SizeFlags.ExpandFill;
        _chorusLabel.SizeFlagsVertical = SizeFlags.ShrinkCenter;
        headerRow.AddChild(_chorusLabel);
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
        _endingOverlay = new PanelContainer {
            Visible = false,
            MouseFilter = MouseFilterEnum.Stop,
        };
        UiKit.FillParent(_endingOverlay);
        _endingOverlay.AddThemeStyleboxOverride("panel", MakeBox(new Color(0.14f, 0.13f, 0.12f, 0.72f), Palette.Night, 0, 140, 56));

        var card = new PanelContainer();
        card.AddThemeStyleboxOverride("panel", MakeBox(Palette.Paper, Palette.Walnut, 2, 32, 26));
        _endingOverlay.AddChild(card);

        var column = UiKit.Column(16);
        card.AddChild(column);

        _endingTitleLabel = UiKit.Label("R1–R12 已演完", UiTheme.HeadingFontSize, Palette.Ink);
        column.AddChild(_endingTitleLabel);
        _endingLabel = UiKit.Body(string.Empty);
        _endingLabel.AddThemeColorOverride("font_color", Palette.RedDeep);
        column.AddChild(_endingLabel);
        column.AddChild(UiKit.Body("剥除滤镜的真相时间轴此时才会解锁：三个人在同一回合里，各自承受的不是同一件事。"));

        _endingActions = UiKit.Row(12);
        column.AddChild(_endingActions);

        _reviewButton = UiKit.Button("查看真相复盘");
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

        _stageRoot.AddChild(_endingOverlay);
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
    }

    private void RenderScene(StageScene scene, ProjectedView view, ProjectedView humanView, bool immediate)
    {
        if (_lastLocation != scene.Location)
        {
            _stageCanvas.SetLocation(scene.Location, immediate || _lastLocation is null);
            _lastLocation = scene.Location;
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

        _timerLabel.Text = view.PhaseEndsInSeconds is { } remaining ? $"剩余 {Math.Max(0, remaining):0}s" : "—";
        var stage = VisualStageOf(view);
        var biasName = view.BiasLevel switch {
            BiasLevel.Moderate => "中度失真",
            BiasLevel.Severe => "重度失真",
            _ => "轻度滤镜",
        };
        _biasLabel.Text = $"认知滤镜 {biasName} · 视觉异化 Lv.{stage}";

        RefreshStatsBar(view);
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

        foreach (var (name, value) in VisibleStatsOf(view))
        {
            var pill = new PanelContainer();
            pill.AddThemeStyleboxOverride("panel", MakeBox(Palette.PaperShadow, Palette.Kraft, 1, 10, 4));
            pill.AddChild(UiKit.Label($"{name} {value}", UiTheme.CaptionFontSize, Palette.Ink));
            _statsRow.AddChild(pill);
        }
    }

    // 只展示当前视角自身的指标；他方数值在视图类型层面就不存在
    private static IReadOnlyList<(string Name, string Value)> VisibleStatsOf(ProjectedView view) => view switch {
        ChildView child => [
            ("心理防线", child.SelfState.San.ToString()),
            ("自我认同", child.SelfState.Self.ToString()),
            ("精力值", child.SelfState.Sta.ToString()),
            ("亲子信任", child.SelfState.TrustP.ToString()),
            ("师生信任", child.SelfState.TrustT.ToString()),
        ],
        ParentView parent => [
            ("家庭资金", $"{parent.SelfState.FundK:0}K"),
            ("攀比焦虑", parent.SelfState.AnxP.ToString()),
            ("愧疚共情", parent.SelfState.EmpP.ToString()),
            ("外部压力", parent.SelfState.ExtP.ToString()),
        ],
        TeacherView teacher => [
            ("教学绩效", teacher.SelfState.KpiT.ToString()),
            ("职业倦怠", teacher.SelfState.BurnoutT.ToString()),
            ("教育初心", teacher.SelfState.IdealT.ToString()),
            ("关注配额", teacher.SelfState.AttnT.ToString()),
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
        foreach (var (role, button) in _roleButtons)
        {
            var isActive = role == active;
            button.Modulate = isActive ? Colors.White : new Color(1f, 1f, 1f, 0.72f);
            button.AddThemeColorOverride("font_color", isActive ? Palette.RedDeep : Palette.Ink);
        }
    }

    private void RefreshActors(StageScene scene, bool immediate)
    {
        foreach (var actor in _actorViews.Values)
        {
            actor.Configure(ActorId.None, ActorMood.Calm, isSpeaking: false, immediate);
        }

        // 独角戏且带选项时，把 Centre 让到左侧，避免选项面板遮住面部
        var hasChoices = scene.Choices.Count > 0;
        var soloCenter = hasChoices && scene.Actors.Count == 1 && scene.Actors[0].Slot == StageSlot.Center;

        foreach (var placement in scene.Actors)
        {
            var slot = soloCenter ? StageSlot.Left : placement.Slot;
            if (_actorViews.TryGetValue(slot, out var actor))
            {
                actor.Configure(placement.Actor, placement.Mood, placement.IsSpeaking, immediate);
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
            var button = new Button {
                Text = $"[{index + 1}]  {choice.Label}\n    {choice.Hint}",
                Alignment = HorizontalAlignment.Left,
                AutowrapMode = TextServer.AutowrapMode.WordSmart,
            };
            button.AddThemeFontSizeOverride("font_size", UiTheme.BodyFontSize);
            button.AddThemeStyleboxOverride("normal", MakeBox(new Color(0.98f, 0.96f, 0.92f, 0.97f), Palette.Walnut, 2, 16, 10));
            button.AddThemeStyleboxOverride("hover", MakeBox(Palette.RedDocument, Palette.RedDeep, 2, 16, 10));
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

        var choiceUsed = _usedChoiceKey == _sceneKey;
        var choicesBlocked = !canAct || humanView.IsReady || choiceUsed;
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
        _choicesPanel.Visible = false;
        _hintLabel.Text = string.Empty;
        _epilogueActions.Visible = false;

        var sampleOnly = _session.IdleSeatsAutoReady;
        _endingTitleLabel.Text = sampleOnly ? "R4 样片 · 本回合结束" : "R1–R12 已演完";
        _reviewButton.Visible = !sampleOnly;
        _endingLabel.Text = sampleOnly
            ? $"权威端已进入 {view.Round} · {view.Round.GetStandardName()}。本样片只演 R4，可换视角重演。"
            : $"权威端已进入 {view.Round} · {view.Round.GetStandardName()}。";
        _endingOverlay.Visible = true;
    }

    // R13 终章：志愿博弈由玩家自己选，之后按规则结算；真相复盘在结算完成后解锁
    private void ShowEpilogue(ProjectedView view)
    {
        _epilogue = true;
        _choicesPanel.Visible = false;
        _hintLabel.Text = string.Empty;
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
