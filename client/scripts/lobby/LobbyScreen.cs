using AFYG.Client.App;
using AFYG.Client.Art;
using AFYG.Client.Drama;
using AFYG.Client.Ui;
using AFYG.Client.Visual;
using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using Godot;
using AppHost = AFYG.Client.App.App;

namespace AFYG.Client.Screens;

/// <summary>
/// 大厅：选择阵营与角色原型（docs/02 §3 的 R0 建卡三选一）。
/// 原型清单来自核心程序集内嵌的配置表；接入官方中继（Mode B）后应改为由大厅接口下发。
/// </summary>
public partial class LobbyScreen : Control
{
    private static readonly IReadOnlyDictionary<Role, string> RoleNames = new Dictionary<Role, string> {
        [Role.Parent] = "家长 · 客厅餐桌与深夜手机",
        [Role.Child] = "孩子 · 台灯下的书桌与带锁抽屉",
        [Role.Teacher] = "老师 · 讲台教案、红笔花名册与校领导备忘录",
    };

    private readonly Dictionary<Role, Button> _roleButtons = [];

    private readonly Dictionary<Role, TextureRect> _seatImages = [];

    private OptionButton _archetypePicker = null!;

    private Button _startButton = null!;

    private Label _archetypeHint = null!;

    private GameConfig _config = null!;

    private Role _selectedRole = Role.Child;

    public override void _Ready()
    {
        var app = AppHost.Instance;
        _config = GameConfig.LoadDefault();

        Theme = UiKit.Theme;
        UiKit.FillParent(this);
        UiKit.ApplyComfortTint(this, app.Settings.LowAnxietyColorMode);
        AddChild(UiKit.PaperBackdrop());

        if (ArtCatalog.UiImage("ui_multi_lobby_background") is { } background)
        {
            var backdrop = ArtUi.AddBackdrop(this, background);
            backdrop.Modulate = new Color(1f, 1f, 1f, 0.9f);
            var veil = new ColorRect { Color = new Color(0.96f, 0.94f, 0.89f, 0.22f), MouseFilter = MouseFilterEnum.Ignore };
            UiKit.FillParent(veil);
            AddChild(veil);
        }

        if (ArtCatalog.UiImage("ui_invite_share") is { } invite)
        {
            var preview = new TextureRect {
                Texture = invite,
                ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize,
                StretchMode = TextureRect.StretchModeEnum.KeepAspectCovered,
                MouseFilter = MouseFilterEnum.Ignore,
                Modulate = new Color(1f, 1f, 1f, 0.88f),
                AnchorLeft = 1f,
                AnchorRight = 1f,
                AnchorTop = 1f,
                AnchorBottom = 1f,
                OffsetLeft = -312,
                OffsetRight = -32,
                OffsetTop = -208,
                OffsetBottom = -32,
            };
            AddChild(preview);
        }

        var center = new CenterContainer();
        UiKit.FillParent(center);
        AddChild(center);

        var card = new PanelContainer { CustomMinimumSize = new Vector2(1180, 0) };
        ArtUi.ApplyPanel(card, "review_panel_normal", patch: 18, contentH: 28, contentV: 22);
        center.AddChild(card);

        var column = UiKit.Column(18);
        card.AddChild(column);

        var header = UiKit.Row(14);
        column.AddChild(header);
        header.AddChild(UiKit.Label("R0 · 序幕·原生烙印建卡", UiTheme.HeadingFontSize, Palette.Ink));
        var room = new PanelContainer { CustomMinimumSize = new Vector2(220, 56) };
        if (ArtUi.ApplyPanel(room, "multi_room_number", patch: 16, contentH: 16, contentV: 8))
        {
            room.AddChild(UiKit.Label("本地练习 · 无需房间号", UiTheme.CaptionFontSize, Palette.Walnut));
        }

        header.AddChild(room);

        column.AddChild(UiKit.Body("三方各自暗选 1 个角色原型，确定初始数值微调、1 项原生烙印与 1 张专属困境卡。"));

        var seatRow = UiKit.Row(18);
        seatRow.Alignment = BoxContainer.AlignmentMode.Center;
        column.AddChild(seatRow);
        foreach (var role in Enum.GetValues<Role>())
        {
            var seat = new TextureRect {
                Texture = ArtCatalog.LobbySeat(role, "managed"),
                CustomMinimumSize = new Vector2(120, 168),
                ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize,
                StretchMode = TextureRect.StretchModeEnum.KeepAspectCentered,
                MouseFilter = MouseFilterEnum.Ignore,
            };
            seatRow.AddChild(seat);
            _seatImages[role] = seat;
        }

        var roleRow = UiKit.Row(14);
        column.AddChild(roleRow);
        foreach (var role in Enum.GetValues<Role>())
        {
            var button = UiKit.Button(RoleNames[role]);
            ArtUi.AddButtonIcon(button, ArtCatalog.Portrait(GetActor(role), NodeId.R1), 32);
            button.Pressed += () => SelectRole(role);
            roleRow.AddChild(button);
            _roleButtons[role] = button;
        }

        var multiRow = UiKit.Row(16);
        foreach (var (icon, caption) in new[] {
            ("multi_connection", "连接质量"),
            ("multi_host", "本地房主"),
            ("multi_spectate", "观战"),
            ("multi_takeover", "接管托管"),
        })
        {
            var item = UiKit.Row(6);
            ArtUi.AddImage(item, ArtCatalog.Icon(icon), new Vector2(24, 24));
            item.AddChild(UiKit.Caption(caption));
            multiRow.AddChild(item);
        }

        column.AddChild(multiRow);

        column.AddChild(UiKit.Caption("角色原型（三选一）"));
        _archetypePicker = new OptionButton();
        column.AddChild(_archetypePicker);
        _archetypePicker.ItemSelected += SelectArchetype;

        _archetypeHint = UiKit.Body(string.Empty);
        _archetypePicker.SizeFlagsHorizontal = Control.SizeFlags.ShrinkCenter;
        column.AddChild(_archetypeHint);

        _startButton = UiKit.Button("确认建卡，开始对局");
        _startButton.Pressed += StartMatch;
        column.AddChild(_startButton);

        var back = UiKit.Button("返回主菜单", UiTheme.BodyFontSize);
        back.Pressed += () => app.Router.GoTo(Route.MainMenu);
        column.AddChild(back);

        SelectRole(Role.Child);
    }

    private void SelectRole(Role role)
    {
        _selectedRole = role;

        _archetypePicker.Clear();
        foreach (var archetype in _config.ArchetypesFor(role))
        {
            _archetypePicker.AddItem(archetype.Name);
        }

        _archetypePicker.Select(0);
        RefreshArchetypeHint();
        RefreshRoleButtons();
    }

    private void SelectArchetype(long index) => RefreshArchetypeHint();

    private void RefreshArchetypeHint()
    {
        var archetype = _config.ArchetypesFor(_selectedRole)[_archetypePicker.Selected];
        var stats = string.Join("　", archetype.Stats.Select(static pair => $"{pair.Key} {pair.Value:0.##}"));
        _archetypeHint.Text = $"{archetype.Id}　{archetype.Name}\n{stats}";
    }

    private void RefreshRoleButtons()
    {
        foreach (var (role, button) in _roleButtons)
        {
            button.Modulate = role == _selectedRole ? Colors.White : new Color(1f, 1f, 1f, 0.6f);
            if (_seatImages.TryGetValue(role, out var seat))
            {
                seat.Texture = ArtCatalog.LobbySeat(role, role == _selectedRole ? "ready" : "managed");
                seat.Modulate = role == _selectedRole ? Colors.White : new Color(1f, 1f, 1f, 0.72f);
            }
        }
    }

    private static ActorId GetActor(Role role) => role switch {
        Role.Child => ActorId.Child,
        Role.Parent => ActorId.Parent,
        _ => ActorId.Teacher,
    };

    private void StartMatch()
    {
        var archetype = _config.ArchetypesFor(_selectedRole)[_archetypePicker.Selected];
        AppHost.Instance.StartLocalMatch(_selectedRole, archetype.Id);
        AppHost.Instance.Router.GoTo(Route.Game);
    }
}
