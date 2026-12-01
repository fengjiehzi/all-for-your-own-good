using AFYG.Client.App;
using AFYG.Client.Ui;
using AFYG.Client.Visual;
using Godot;
using AppHost = AFYG.Client.App.App;

namespace AFYG.Client.Screens;

/// <summary>开场告知（docs/00 §6.3：主菜单及 R0 建卡前的温柔提示）。</summary>
public partial class BootScreen : Control
{
    private const string Notice = "本作包含高压亲子冲突与中式教育焦虑的写实描写。\n你可以在设置中开启「低焦虑色彩缓和模式」，并随时暂停或退出。";

    public override void _Ready()
    {
        Theme = UiKit.Theme;
        UiKit.FillParent(this);
        UiKit.ApplyComfortTint(this, AppHost.Instance.Settings.LowAnxietyColorMode);

        AddChild(UiKit.PaperBackdrop());

        var center = new CenterContainer();
        UiKit.FillParent(center);
        AddChild(center);

        var column = UiKit.Column(24);
        center.AddChild(column);

        column.AddChild(UiKit.Label("都是为你好", UiTheme.TitleFontSize, Palette.Ink));
        column.AddChild(UiKit.Label("All For Your Own Good", UiTheme.CaptionFontSize, Palette.Walnut));
        column.AddChild(UiKit.Label("高中这三年，屋里的三个人谁都觉得自己是为了对方好，可谁也没听清对方真正想说的话。", UiTheme.BodyFontSize));

        column.AddChild(UiKit.Card("开始之前", UiKit.Body(Notice)));

        var enter = UiKit.Button("我已了解，进入主菜单");
        enter.Pressed += () => AppHost.Instance.Router.GoTo(Route.MainMenu);
        column.AddChild(enter);
    }
}
