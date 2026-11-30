using AFYG.Client.App;
using AFYG.Client.Ui;
using AFYG.Client.Visual;
using AFYG.GameCore.Contracts;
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
        column.AddChild(UiKit.Label("回合制非对称互动情景剧 · 家长 / 孩子 / 班主任", UiTheme.BodyFontSize, Palette.Walnut));

        var story = UiKit.Button("单人剧情模式（R1–R13 · 另外两席剧情托管）");
        story.Pressed += () =>
        {
            _ = app.StartStory(Role.Child);
            app.Router.GoTo(Route.StoryStage);
        };
        column.AddChild(story);

        var sample = UiKit.Button("R4 舞台样片（单章 · 三视角观看）", UiTheme.BodyFontSize);
        sample.Pressed += () =>
        {
            _ = app.StartR4Sample(Role.Child);
            app.Router.GoTo(Route.StoryStage);
        };
        column.AddChild(sample);

        var drama = UiKit.Button("情景剧原型（独立剧本 · 不接对局）", UiTheme.BodyFontSize);
        drama.Pressed += () => app.Router.GoTo(Route.DramaPrototype);
        column.AddChild(drama);

        var start = UiKit.Button("查看系统骨架（原工作台 · 本地练习）", UiTheme.BodyFontSize);
        start.Pressed += () => app.Router.GoTo(Route.Lobby);
        column.AddChild(start);

        var settings = UiKit.Button("设置与无障碍");
        settings.Pressed += OpenSettings;
        column.AddChild(settings);

        var quit = UiKit.Button("退出");
        quit.Pressed += () => GetTree().Quit();
        column.AddChild(quit);

        column.AddChild(UiKit.Label("当前可体验 R4《第一次家长会风暴》三视角互动情景剧原型；联机对战与全14幕内容待后续扩展。", UiTheme.CaptionFontSize, Palette.Walnut));
    }

    private void OpenSettings()
    {
        var router = AppHost.Instance.Router;
        router.ReturnRoute = Route.MainMenu;
        router.GoTo(Route.Settings);
    }
}
