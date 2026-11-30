using System.Text;
using AFYG.Client.App;
using AFYG.Client.Audio;
using AFYG.Client.Ui;
using AFYG.Client.Visual;
using AFYG.GameCore.Contracts;
using Godot;
using AppHost = AFYG.Client.App.App;

namespace AFYG.Client.Drama;

/// <summary>
/// 互动情景剧主舞台（R4 · 第一次家长会风暴原型）：
/// 以生活场景演出与带分支选项的多轮对话为核心，保留单端独立指标、四级视觉异化、红笔失真划删转译与幕末真相对照。
/// </summary>
public partial class DramaStageScreen : Control
{
    private const float TopBarHeight = 92f;

    private const float DialogueBoxHeight = 244f;

    private const double TypewriterCharsPerSecond = 42.0;

    private const double RedPenDelaySeconds = 0.36;

    private readonly DramaSimEngine _engine = new();

    private readonly Dictionary<Role, Button> _roleButtons = [];

    private readonly Dictionary<StageSlot, CharacterActor> _actorViews = [];

    private StageCanvas _stageCanvas = null!;

    private Control _stageRoot = null!;

    private Label _sceneTitleLabel = null!;

    private HBoxContainer _statsRow = null!;

    private Label _biasBadge = null!;

    private PanelContainer _propCard = null!;

    private Label _propTitleLabel = null!;

    private Label _propBodyLabel = null!;

    private PanelContainer _choicesPanel = null!;

    private VBoxContainer _choicesBox = null!;

    private PanelContainer _dialoguePanel = null!;

    private PanelContainer _speakerBadge = null!;

    private Label _speakerLabel = null!;

    private Label _redPenTag = null!;

    private RichTextLabel _lineLabel = null!;

    private Label _subtextLabel = null!;

    private Label _continueHint = null!;

    private PanelContainer _overlayModal = null!;

    private Label _modalTitleLabel = null!;

    private Label _modalSummaryLabel = null!;

    private VBoxContainer _modalListBox = null!;

    private HBoxContainer _modalActionsRow = null!;

    private DistortionOverlay _distortion = null!;

    private AudioDirector _audio = null!;

    private DramaLocation? _lastLocation;

    private int _visibleChars;

    private double _typeAccum;

    private bool _typeCompleted;

    private double _redPenTimer;

    private bool _redPenApplied;

    private bool _isCapturing;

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

        StartPerspective(Role.Child, immediate: true);

        if (OS.GetCmdlineUserArgs().Contains("--capture-drama"))
        {
            _isCapturing = true;
            _ = RunCaptureSequenceAsync();
        }
    }

    public override void _Process(double delta)
    {
        if (_isCapturing || _overlayModal.Visible)
        {
            return;
        }

        UpdateDialogueAnimation(delta);
    }

    public override void _UnhandledInput(InputEvent @event)
    {
        if (_isCapturing || @event is not InputEventKey { Pressed: true, Echo: false } key)
        {
            return;
        }

        if (_overlayModal.Visible)
        {
            if (key.Keycode == Key.Escape)
            {
                _overlayModal.Visible = false;
                GetViewport().SetInputAsHandled();
            }

            return;
        }

        if (key.Keycode is Key.Space or Key.Enter or Key.KpEnter)
        {
            HandleDialogueClick();
            GetViewport().SetInputAsHandled();
            return;
        }

        if (_typeCompleted && _engine.CurrentBeat.Choices is { Count: > 0 } choices)
        {
            var index = key.Keycode switch {
                Key.Key1 => 0,
                Key.Key2 => 1,
                Key.Key3 => 2,
                _ => -1,
            };
            if (index >= 0 && index < choices.Count)
            {
                ChooseOption(index);
                GetViewport().SetInputAsHandled();
            }
        }
    }

    private void BuildLayout()
    {
        var rootCol = UiKit.Column(0);
        UiKit.FillParent(rootCol);
        AddChild(rootCol);

        rootCol.AddChild(BuildTopBar());

        _stageRoot = new Control {
            SizeFlagsVertical = SizeFlags.ExpandFill,
            ClipContents = true,
        };
        rootCol.AddChild(_stageRoot);

        _stageCanvas = new StageCanvas();
        UiKit.FillParent(_stageCanvas);
        _stageRoot.AddChild(_stageCanvas);

        BuildActorsOnStage();
        BuildPropCard();
        BuildChoicesLayer();
        BuildDialogueBox();
        BuildOverlayModal();
    }

    private Control BuildTopBar()
    {
        var bar = new PanelContainer { CustomMinimumSize = new Vector2(0, TopBarHeight) };
        bar.AddThemeStyleboxOverride("panel", MakeBox(new Color(0.95f, 0.93f, 0.89f, 0.96f), Palette.Kraft, 1, 18, 6));

        var outerCol = UiKit.Column(4);
        bar.AddChild(outerCol);

        // 第一排：左侧幕次与地点，右侧异化徽标、三视角切换与功能按钮
        var topRow = UiKit.Row(12);
        outerCol.AddChild(topRow);

        _sceneTitleLabel = UiKit.Label(string.Empty, UiTheme.BodyFontSize, Palette.Ink);
        _sceneTitleLabel.SizeFlagsHorizontal = SizeFlags.ExpandFill;
        _sceneTitleLabel.SizeFlagsVertical = SizeFlags.ShrinkCenter;
        topRow.AddChild(_sceneTitleLabel);

        _biasBadge = UiKit.Label(string.Empty, UiTheme.CaptionFontSize, Palette.RedDeep);
        _biasBadge.SizeFlagsVertical = SizeFlags.ShrinkCenter;
        topRow.AddChild(_biasBadge);

        var roleRow = UiKit.Row(6);
        roleRow.SizeFlagsVertical = SizeFlags.ShrinkCenter;
        foreach (var (role, text) in new[] { (Role.Child, "孩子"), (Role.Parent, "家长"), (Role.Teacher, "老师") })
        {
            var btn = MakeCompactButton(text);
            btn.Pressed += () => StartPerspective(role);
            roleRow.AddChild(btn);
            _roleButtons[role] = btn;
        }
        topRow.AddChild(roleRow);

        var logBtn = MakeCompactButton("回看");
        logBtn.SizeFlagsVertical = SizeFlags.ShrinkCenter;
        logBtn.Pressed += ShowHistoryModal;
        topRow.AddChild(logBtn);

        var menuBtn = MakeCompactButton("主菜单");
        menuBtn.SizeFlagsVertical = SizeFlags.ShrinkCenter;
        menuBtn.Pressed += () => AppHost.Instance.Router.GoTo(Route.MainMenu);
        topRow.AddChild(menuBtn);

        // 第二排：居中展示当前端合法可见的自身单端状态胶囊（彻底避免 5 项指标挤出屏幕）
        _statsRow = UiKit.Row(10);
        _statsRow.SizeFlagsHorizontal = SizeFlags.ExpandFill;
        _statsRow.Alignment = BoxContainer.AlignmentMode.Center;
        outerCol.AddChild(_statsRow);

        return bar;
    }

    private static Button MakeCompactButton(string text)
    {
        var btn = UiKit.Button(text, UiTheme.CaptionFontSize);
        btn.AddThemeStyleboxOverride("normal", MakeBox(Palette.Paper, Palette.Kraft, 1, 12, 3));
        btn.AddThemeStyleboxOverride("hover", MakeBox(Palette.RedDocument, Palette.RedDeep, 1, 12, 3));
        btn.AddThemeStyleboxOverride("pressed", MakeBox(Palette.PaperShadow, Palette.RedDeep, 1, 12, 3));
        return btn;
    }

    private void BuildActorsOnStage()
    {
        // 在 1920×1080 舞台区（高约 1006）中，人物底边贴齐对话框顶边（距底 256px，高 460px）
        foreach (var (slot, leftRatio, rightRatio) in new[] {
            (StageSlot.Left, 0.07f, 0.29f),
            (StageSlot.Center, 0.39f, 0.61f),
            (StageSlot.Right, 0.71f, 0.93f),
        })
        {
            var actor = new CharacterActor {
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
            OffsetBottom = 0f,
            SizeFlagsVertical = SizeFlags.ShrinkBegin,
            Visible = false,
            MouseFilter = MouseFilterEnum.Ignore,
        };
        _propCard.AddThemeStyleboxOverride("panel", MakeBox(new Color(0.99f, 0.96f, 0.94f, 0.95f), Palette.RedPen, 2, 18, 10));

        var col = UiKit.Column(4);
        _propTitleLabel = UiKit.Label(string.Empty, UiTheme.BodyFontSize, Palette.RedDeep);
        _propBodyLabel = UiKit.Body(string.Empty);
        col.AddChild(_propTitleLabel);
        col.AddChild(_propBodyLabel);
        _propCard.AddChild(col);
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
        _dialoguePanel = new PanelContainer {
            AnchorLeft = 0.03f,
            AnchorRight = 0.97f,
            AnchorTop = 1f,
            AnchorBottom = 1f,
            OffsetTop = -(DialogueBoxHeight + 12f),
            OffsetBottom = -12f,
            MouseFilter = MouseFilterEnum.Stop,
        };
        _dialoguePanel.AddThemeStyleboxOverride("panel", MakeBox(new Color(0.96f, 0.94f, 0.89f, 0.96f), Palette.Walnut, 2, 28, 18));
        _dialoguePanel.GuiInput += OnDialoguePanelGuiInput;

        var col = UiKit.Column(10);
        _dialoguePanel.AddChild(col);

        var headerRow = UiKit.Row(12);
        _speakerBadge = new PanelContainer();
        _speakerBadge.AddThemeStyleboxOverride("panel", MakeBox(Palette.Walnut, Palette.Walnut, 1, 14, 4));
        _speakerLabel = UiKit.Label(string.Empty, UiTheme.BodyFontSize, Colors.White);
        _speakerBadge.AddChild(_speakerLabel);
        headerRow.AddChild(_speakerBadge);

        _redPenTag = UiKit.Label("✎ 认知滤镜已将原话划改批注", UiTheme.CaptionFontSize, Palette.RedDeep);
        _redPenTag.SizeFlagsVertical = SizeFlags.ShrinkCenter;
        _redPenTag.Visible = false;
        headerRow.AddChild(_redPenTag);
        col.AddChild(headerRow);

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
        col.AddChild(_lineLabel);

        var footerRow = UiKit.Row(12);
        _subtextLabel = UiKit.Label(string.Empty, UiTheme.CaptionFontSize, Palette.Walnut);
        _subtextLabel.AutowrapMode = TextServer.AutowrapMode.WordSmart;
        _subtextLabel.SizeFlagsHorizontal = SizeFlags.ExpandFill;
        footerRow.AddChild(_subtextLabel);

        _continueHint = UiKit.Label(string.Empty, UiTheme.CaptionFontSize, Palette.RedDeep);
        _continueHint.SizeFlagsVertical = SizeFlags.ShrinkEnd;
        footerRow.AddChild(_continueHint);
        col.AddChild(footerRow);

        _stageRoot.AddChild(_dialoguePanel);
    }

    private void BuildOverlayModal()
    {
        _overlayModal = new PanelContainer {
            Visible = false,
            MouseFilter = MouseFilterEnum.Stop,
        };
        UiKit.FillParent(_overlayModal);
        _overlayModal.AddThemeStyleboxOverride("panel", MakeBox(new Color(0.14f, 0.13f, 0.12f, 0.72f), Palette.Night, 0, 140, 56));

        var card = new PanelContainer {
            SizeFlagsHorizontal = SizeFlags.ExpandFill,
            SizeFlagsVertical = SizeFlags.ExpandFill,
        };
        card.AddThemeStyleboxOverride("panel", MakeBox(Palette.Paper, Palette.Walnut, 2, 32, 26));
        _overlayModal.AddChild(card);

        var col = UiKit.Column(14);
        card.AddChild(col);

        _modalTitleLabel = UiKit.Label(string.Empty, UiTheme.HeadingFontSize, Palette.Ink);
        col.AddChild(_modalTitleLabel);

        _modalSummaryLabel = UiKit.Body(string.Empty);
        _modalSummaryLabel.AddThemeColorOverride("font_color", Palette.RedDeep);
        col.AddChild(_modalSummaryLabel);

        var scroll = new ScrollContainer { SizeFlagsVertical = SizeFlags.ExpandFill };
        _modalListBox = UiKit.Column(12);
        _modalListBox.SizeFlagsHorizontal = SizeFlags.ExpandFill;
        scroll.AddChild(_modalListBox);
        col.AddChild(scroll);

        _modalActionsRow = UiKit.Row(12);
        col.AddChild(_modalActionsRow);

        _stageRoot.AddChild(_overlayModal);
    }

    private void StartPerspective(Role role, bool immediate = false)
    {
        _overlayModal.Visible = false;
        _lastLocation = null;
        _engine.StartRole(role);
        RefreshRoleSwitcher();
        BindCurrentBeat(immediate);
    }

    private void BindCurrentBeat(bool immediate = false)
    {
        var beat = _engine.CurrentBeat;

        if (_lastLocation != beat.Location)
        {
            _stageCanvas.SetLocation(beat.Location, immediate || _lastLocation is null);
            _lastLocation = beat.Location;
        }

        if (!string.IsNullOrEmpty(beat.SfxId))
        {
            _audio.PlaySfx(beat.SfxId);
        }

        _sceneTitleLabel.Text = $"R4 · 第一次家长会风暴  ｜  {beat.SceneTitle}";
        RefreshStatsBar();
        RefreshActors(beat, immediate);
        RefreshPropCard(beat);

        var speakerColor = beat.Speaker switch {
            ActorId.Parent => Palette.Walnut,
            ActorId.Child => Color.FromHtml("#3C5F8A"),
            ActorId.Teacher => Palette.Blackboard,
            _ => Color.FromHtml("#5B544B"),
        };
        _speakerBadge.AddThemeStyleboxOverride("panel", MakeBox(speakerColor, speakerColor, 1, 14, 4));
        _speakerLabel.Text = DramaSimEngine.ActorDisplayName(beat.Speaker);

        _subtextLabel.Text = beat.Subtext ?? string.Empty;
        _visibleChars = immediate ? beat.Line.Length : 0;
        _typeAccum = 0;
        _typeCompleted = immediate;
        _redPenTimer = immediate ? RedPenDelaySeconds : 0;
        _redPenApplied = false;
        _redPenTag.Visible = false;

        RenderDialogueText();
        if (immediate && _engine.IsRedPenActiveOnCurrentBeat())
        {
            ApplyRedPenMarkup();
        }

        RefreshChoiceCards();
        RefreshContinueHint();

        var visualStage = _engine.VisualStage;
        _distortion.SetStage(visualStage);
        _audio.SetPsychologicalLowPass(AudioDirector.LowPassCutoffFor(
            AudioDirector.PsychologicalPressureFor(visualStage, NodeId.R4)));
    }

    private void RefreshRoleSwitcher()
    {
        foreach (var (role, button) in _roleButtons)
        {
            var active = role == _engine.CurrentRole;
            button.Modulate = active ? Colors.White : new Color(1f, 1f, 1f, 0.72f);
            button.AddThemeColorOverride("font_color", active ? Palette.RedDeep : Palette.Ink);
        }
    }

    private void RefreshStatsBar()
    {
        foreach (var child in _statsRow.GetChildren())
        {
            _statsRow.RemoveChild(child);
            child.QueueFree();
        }

        foreach (var item in _engine.GetVisibleStats())
        {
            var deltaText = item.LastDelta switch {
                > 0 => $" (+{item.LastDelta})",
                < 0 => $" ({item.LastDelta})",
                _ => string.Empty,
            };

            var pill = new PanelContainer();
            pill.AddThemeStyleboxOverride("panel", MakeBox(Palette.PaperShadow, Palette.Kraft, 1, 10, 4));
            var text = $"{item.Name} {item.Value}{item.Suffix}{deltaText}";
            var color = item.LastDelta == 0 ? Palette.Ink
                : IsPositiveChangeGood(item.Code, item.LastDelta) ? Palette.Blackboard : Palette.RedDeep;
            pill.AddChild(UiKit.Label(text, UiTheme.CaptionFontSize, color));
            _statsRow.AddChild(pill);
        }

        var stage = _engine.VisualStage;
        _biasBadge.Text = stage switch {
            >= 3 => $"异化 Lv.{stage} · 重度过载",
            2 => $"异化 Lv.{stage} · 红笔失真",
            1 => $"异化 Lv.{stage} · 轻度紧绷",
            _ => "异化 Lv.0 · 平稳",
        };
    }

    private static bool IsPositiveChangeGood(string code, int delta) => code switch {
        "ANX_P" or "EXT_P" or "BURNOUT_T" or "TRAUMA" => delta < 0,
        _ => delta > 0,
    };

    private void RefreshActors(DramaBeat beat, bool immediate)
    {
        foreach (var view in _actorViews.Values)
        {
            view.Configure(ActorId.None, ActorMood.Calm, isSpeaking: false, immediate);
        }

        // 若当前为独角戏且有分支选项，把 Center 站位避让到左侧，避免选项面板遮挡人物面部
        var hasChoices = beat.Choices is { Count: > 0 };
        var soloCenter = hasChoices && beat.Actors.Count == 1 && beat.Actors[0].Slot == StageSlot.Center;

        foreach (var placement in beat.Actors)
        {
            var slot = soloCenter ? StageSlot.Left : placement.Slot;
            if (_actorViews.TryGetValue(slot, out var view))
            {
                view.Configure(placement.Actor, placement.Mood, placement.IsSpeaking, immediate);
            }
        }
    }

    private void RefreshPropCard(DramaBeat beat)
    {
        if (string.IsNullOrEmpty(beat.PropCardTitle))
        {
            _propCard.Visible = false;
            return;
        }

        _propTitleLabel.Text = beat.PropCardTitle;
        _propBodyLabel.Text = beat.PropCardBody ?? string.Empty;
        _propCard.Visible = true;
    }

    private void RefreshChoiceCards()
    {
        foreach (var child in _choicesBox.GetChildren())
        {
            _choicesBox.RemoveChild(child);
            child.QueueFree();
        }

        var choices = _engine.CurrentBeat.Choices;
        if (choices is not { Count: > 0 } || !_typeCompleted)
        {
            _choicesPanel.Visible = false;
            return;
        }

        // 布局避让：单人移左时选项占中右；双人分站左右时选项居中
        var soloLeft = _engine.CurrentBeat.Actors.Count == 1 && _engine.CurrentBeat.Actors[0].Slot == StageSlot.Center;
        _choicesPanel.AnchorLeft = soloLeft ? 0.34f : 0.29f;
        _choicesPanel.AnchorRight = soloLeft ? 0.88f : 0.71f;

        for (var i = 0; i < choices.Count; i++)
        {
            var index = i;
            var choice = choices[i];
            var btn = new Button {
                Text = $"[{i + 1} · {choice.StyleTag}]  {choice.Label}\n    {choice.SubHint}",
                Alignment = HorizontalAlignment.Left,
                AutowrapMode = TextServer.AutowrapMode.WordSmart,
            };
            btn.AddThemeFontSizeOverride("font_size", UiTheme.BodyFontSize);
            btn.AddThemeStyleboxOverride("normal", MakeBox(new Color(0.98f, 0.96f, 0.92f, 0.97f), Palette.Walnut, 2, 16, 10));
            btn.AddThemeStyleboxOverride("hover", MakeBox(Palette.RedDocument, Palette.RedDeep, 2, 16, 10));
            btn.Pressed += () => ChooseOption(index);
            _choicesBox.AddChild(btn);
        }

        _choicesPanel.Visible = true;
    }

    private void RefreshContinueHint()
    {
        var beat = _engine.CurrentBeat;
        if (beat.IsEndingSummary)
        {
            _continueHint.Text = "点击对话区查看《剥除滤镜真相对照》 ▸";
        }
        else if (beat.Choices is { Count: > 0 })
        {
            _continueHint.Text = _typeCompleted ? "点击选项或按 1 / 2 / 3 做出回应" : "点击对话区快进对白 ▸";
        }
        else
        {
            _continueHint.Text = _typeCompleted ? "点击对话区 / 按空格继续 ▸" : "点击对话区快进 ▸";
        }
    }

    private void UpdateDialogueAnimation(double delta)
    {
        var line = _engine.CurrentBeat.Line;
        if (!_typeCompleted)
        {
            _typeAccum += delta * TypewriterCharsPerSecond;
            var nextChars = Math.Min(line.Length, (int)_typeAccum);
            if (nextChars != _visibleChars)
            {
                _visibleChars = nextChars;
                RenderDialogueText();
            }

            if (_visibleChars >= line.Length)
            {
                FinishTypewriter();
            }

            return;
        }

        if (!_redPenApplied && _engine.IsRedPenActiveOnCurrentBeat())
        {
            _redPenTimer += delta;
            if (_redPenTimer >= RedPenDelaySeconds)
            {
                ApplyRedPenMarkup();
            }
        }
    }

    private void FinishTypewriter()
    {
        _visibleChars = _engine.CurrentBeat.Line.Length;
        _typeCompleted = true;
        RenderDialogueText();
        RefreshChoiceCards();
        RefreshContinueHint();
    }

    private void RenderDialogueText()
    {
        var raw = _engine.CurrentBeat.Line;
        var slice = _visibleChars >= raw.Length ? raw : raw[.._visibleChars];
        _lineLabel.Text = EscapeBbcode(slice);
    }

    private void ApplyRedPenMarkup()
    {
        _redPenApplied = true;
        if (_engine.CurrentBeat.RedPen is not { } redPen)
        {
            return;
        }

        _redPenTag.Visible = true;
        _audio.PlaySfx("sfx_red_pen_slash");

        var escapedLine = EscapeBbcode(_engine.CurrentBeat.Line);
        var escapedSeg = EscapeBbcode(redPen.OriginalSegment);
        var replaced = escapedLine.Replace(
            escapedSeg,
            $"[s][color=#8F1D1D]{escapedSeg}[/color][/s]",
            StringComparison.Ordinal);

        _lineLabel.Text = $"{replaced}\n[b][color=#8F1D1D]✎ 滤镜曲解：{EscapeBbcode(redPen.DistortedAnnotation)}[/color][/b]";
    }

    private void OnDialoguePanelGuiInput(InputEvent @event)
    {
        if (_isCapturing || @event is not InputEventMouseButton { Pressed: true, ButtonIndex: MouseButton.Left })
        {
            return;
        }

        HandleDialogueClick();
    }

    private void HandleDialogueClick()
    {
        if (!_typeCompleted)
        {
            FinishTypewriter();
            if (_engine.IsRedPenActiveOnCurrentBeat() && !_redPenApplied)
            {
                ApplyRedPenMarkup();
            }
            return;
        }

        if (_engine.IsRedPenActiveOnCurrentBeat() && !_redPenApplied)
        {
            ApplyRedPenMarkup();
            return;
        }

        if (_engine.CurrentBeat.IsEndingSummary)
        {
            ShowEpilogueModal();
            return;
        }

        if (_engine.CurrentBeat.Choices is { Count: > 0 })
        {
            return;
        }

        if (_engine.Advance())
        {
            BindCurrentBeat();
        }
    }

    private void ChooseOption(int index)
    {
        if (_engine.CurrentBeat.Choices is not { Count: > 0 } choices || index < 0 || index >= choices.Count)
        {
            return;
        }

        var sfx = choices[index].SfxId;
        if (_engine.SelectChoice(index))
        {
            _audio.PlaySfx(sfx);
            BindCurrentBeat();
        }
    }

    private void ShowHistoryModal()
    {
        PopulateModal(
            title: $"本幕对话与抉择记录（{DramaSimEngine.ActorDisplayName(_engine.CurrentRole)}）",
            summary: "演出中途仍遵守零泄露原则：仅复述你已亲自经历的对白与己方选择，真实动机对照将在幕末解锁。",
            revealTruth: false,
            includeRoleActions: false);
        _overlayModal.Visible = true;
    }

    private void ShowEpilogueModal()
    {
        PopulateModal(
            title: $"幕末余韵 · 剥除滤镜真相对照（{DramaSimEngine.ActorDisplayName(_engine.CurrentRole)}）",
            summary: _engine.GetEpilogueTruthSummary(),
            revealTruth: true,
            includeRoleActions: true);
        _overlayModal.Visible = true;
    }

    private void PopulateModal(string title, string summary, bool revealTruth, bool includeRoleActions)
    {
        _modalTitleLabel.Text = title;
        _modalSummaryLabel.Text = summary;

        foreach (var child in _modalListBox.GetChildren())
        {
            _modalListBox.RemoveChild(child);
            child.QueueFree();
        }

        if (_engine.ReplayLogs.Count == 0)
        {
            _modalListBox.AddChild(UiKit.Body("本幕刚刚开始，尚未留下抉择与失真转译记录。"));
        }
        else
        {
            foreach (var entry in _engine.ReplayLogs)
            {
                var card = new PanelContainer();
                card.AddThemeStyleboxOverride("panel", MakeBox(Palette.PaperShadow, Palette.Kraft, 1, 16, 10));
                var box = UiKit.Column(4);
                box.AddChild(UiKit.Label($"{entry.SceneTitle}  ·  {entry.SpeakerName}  [{entry.ChoiceStyle}]",
                    UiTheme.CaptionFontSize, Palette.Walnut));
                box.AddChild(UiKit.Body($"原话 / 动作：{entry.SpokenOrHeardLine}"));
                if (!string.IsNullOrEmpty(entry.RedPenHeard))
                {
                    var distorted = UiKit.Body(entry.RedPenHeard);
                    distorted.AddThemeColorOverride("font_color", Palette.RedDeep);
                    box.AddChild(distorted);
                }

                if (revealTruth)
                {
                    var truth = UiKit.Body($"真实心理与背景压力：{entry.UnderlyingTruth}");
                    truth.AddThemeColorOverride("font_color", Palette.Blackboard);
                    box.AddChild(truth);
                }

                card.AddChild(box);
                _modalListBox.AddChild(card);
            }
        }

        foreach (var child in _modalActionsRow.GetChildren())
        {
            _modalActionsRow.RemoveChild(child);
            child.QueueFree();
        }

        if (includeRoleActions)
        {
            foreach (var (role, label) in new[] {
                (Role.Child, "换孩子视角再演这晚"),
                (Role.Parent, "换家长视角再演这晚"),
                (Role.Teacher, "换老师视角再演这晚"),
            })
            {
                var btn = UiKit.Button(label, UiTheme.CaptionFontSize);
                btn.Pressed += () => StartPerspective(role);
                _modalActionsRow.AddChild(btn);
            }

            var menuBtn = UiKit.Button("返回主菜单", UiTheme.CaptionFontSize);
            menuBtn.Pressed += () => AppHost.Instance.Router.GoTo(Route.MainMenu);
            _modalActionsRow.AddChild(menuBtn);
        }
        else
        {
            var closeBtn = UiKit.Button("回到舞台继续演出");
            closeBtn.Pressed += () => _overlayModal.Visible = false;
            _modalActionsRow.AddChild(closeBtn);
        }
    }

    private async Task RunCaptureSequenceAsync()
    {
        var shotDir = ProjectSettings.GlobalizePath("res://../.screenshots");
        Directory.CreateDirectory(shotDir);

        // 截图 1：教室家长会 · 老师视角开场 + 教务处红笔花名册道具卡
        StartPerspective(Role.Teacher, immediate: true);
        await WaitFramesAsync(3);
        await SaveShotAsync(Path.Combine(shotDir, "01_classroom_teacher.png"));

        // 截图 2：客厅餐桌 · 孩子视角第 2 场 + 双人同屏 + 3 个对话选项卡片
        StartPerspective(Role.Child, immediate: true);
        _engine.Advance(); // c_01 -> c_02
        _engine.SelectChoice(0); // c1_explain -> c_03_explain
        _engine.Advance(); // c_03_explain -> c_04
        BindCurrentBeat(immediate: true);
        await WaitFramesAsync(3);
        await SaveShotAsync(Path.Combine(shotDir, "02_livingroom_child_choices.png"));

        // 截图 3：红笔失真转译（家长视角触发 Lv.2 异化，孩子台词被红笔划删批注）
        StartPerspective(Role.Parent, immediate: true);
        _engine.SelectChoice(0); // p1_push -> p_02_push (ANX_P 71, Lv.2)
        _engine.Advance(); // p_02_push -> p_03
        BindCurrentBeat(immediate: true);
        await WaitFramesAsync(3);
        await SaveShotAsync(Path.Combine(shotDir, "03_redpen_distortion.png"));

        // 截图 4：幕末《剥除滤镜真相对照》总结界面
        _engine.SelectChoice(2); // p2_listen -> p_04_warm
        _engine.Advance(); // p_04_warm -> p_05
        _engine.SelectChoice(1); // p3_milk -> p_06_milk
        _engine.Advance(); // p_06_milk -> p_end
        BindCurrentBeat(immediate: true);
        ShowEpilogueModal();
        await WaitFramesAsync(3);
        await SaveShotAsync(Path.Combine(shotDir, "04_epilogue_truth_compare.png"));

        GetTree().Quit(0);
    }

    private async Task WaitFramesAsync(int count)
    {
        for (var i = 0; i < count; i++)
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

        var sb = new StringBuilder(text.Length + 8);
        foreach (var ch in text)
        {
            if (ch == '[')
            {
                sb.Append("[lb]");
            }
            else if (ch == ']')
            {
                sb.Append("[rb]");
            }
            else
            {
                sb.Append(ch);
            }
        }

        return sb.ToString();
    }

    private static StyleBoxFlat MakeBox(Color bg, Color border, int borderWidth, int padH, int padV)
    {
        var box = new StyleBoxFlat {
            BgColor = bg,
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
