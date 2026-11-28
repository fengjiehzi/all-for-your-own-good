using AFYG.Client.App;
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

        var center = new CenterContainer();
        UiKit.FillParent(center);
        AddChild(center);

        var column = UiKit.Column(18);
        center.AddChild(column);

        column.AddChild(UiKit.Label("R0 · 序幕·原生烙印建卡", UiTheme.HeadingFontSize, Palette.Ink));
        column.AddChild(UiKit.Body("三方各自暗选 1 个角色原型，确定初始数值微调、1 项原生烙印与 1 张专属困境卡。"));

        var roleRow = UiKit.Row(14);
        column.AddChild(roleRow);
        foreach (var role in Enum.GetValues<Role>())
        {
            var button = UiKit.Button(RoleNames[role]);
            button.Pressed += () => SelectRole(role);
            roleRow.AddChild(button);
            _roleButtons[role] = button;
        }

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
        }
    }

    private void StartMatch()
    {
        var archetype = _config.ArchetypesFor(_selectedRole)[_archetypePicker.Selected];
        AppHost.Instance.StartLocalMatch(_selectedRole, archetype.Id);
        AppHost.Instance.Router.GoTo(Route.Game);
    }
}
