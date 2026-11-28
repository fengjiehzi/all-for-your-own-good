using AFYG.Client.App;
using AFYG.Client.Ui;
using AFYG.Client.Visual;
using Godot;
using AppHost = AFYG.Client.App.App;

namespace AFYG.Client.Screens;

/// <summary>主菜单。</summary>
public partial class MainMenuScreen : Control
{
    public override void _Ready()
    {
        var app = AppHost.Instance;
        Theme = UiKit.Theme;
        UiKit.FillParent(this);
        UiKit.ApplyComfortTint(this, app.Settings.LowAnxietyColorMode);

        AddChild(UiKit.PaperBackdrop());

        var center = new CenterContainer();
        UiKit.FillParent(center);
        AddChild(center);

        var column = UiKit.Column(20);
        center.AddChild(column);

        column.AddChild(UiKit.Label("都是为你好", UiTheme.TitleFontSize, Palette.Ink));
        column.AddChild(UiKit.Label("回合制非对称策略博弈 · 家长 / 孩子 / 班主任", UiTheme.BodyFontSize, Palette.Walnut));

        var start = UiKit.Button("开始对局（本地房主 · 单人练习）");
        start.Pressed += () => app.Router.GoTo(Route.Lobby);
        column.AddChild(start);

        var settings = UiKit.Button("设置与无障碍");
        settings.Pressed += OpenSettings;
        column.AddChild(settings);

        var quit = UiKit.Button("退出");
        quit.Pressed += () => GetTree().Quit();
        column.AddChild(quit);

        column.AddChild(UiKit.Label("骨架阶段：Steam 好友房与路人匹配尚未接入；各阶段结算尚未实现。", UiTheme.CaptionFontSize, Palette.Walnut));
    }

    private void OpenSettings()
    {
        var router = AppHost.Instance.Router;
        router.ReturnRoute = Route.MainMenu;
        router.GoTo(Route.Settings);
    }
}
