using AFYG.Client.App;
using AFYG.Client.Art;
using AFYG.Client.Drama;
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

        if (ArtCatalog.UiImage("ui_main_menu_background") is { } background)
        {
            var backdrop = ArtUi.AddBackdrop(this, background);
            backdrop.Modulate = new Color(1f, 1f, 1f, 0.92f);
            var veil = new ColorRect { Color = new Color(0.96f, 0.94f, 0.89f, 0.18f), MouseFilter = MouseFilterEnum.Ignore };
            UiKit.FillParent(veil);
            AddChild(veil);
        }

        var center = new CenterContainer();
        UiKit.FillParent(center);
        AddChild(center);

        var column = UiKit.Column(20);
        center.AddChild(column);

        if (ArtCatalog.UiImage("ui_title_bilingual") is { } titleImage)
        {
            var title = ArtUi.AddImage(column, titleImage, new Vector2(640, 165));
            if (title is not null)
            {
                title.SizeFlagsHorizontal = SizeFlags.ShrinkCenter;
            }
        }
        else
        {
            column.AddChild(UiKit.Label("都是为你好", UiTheme.TitleFontSize, Palette.Ink));
        }

        column.AddChild(UiKit.Label("回合制非对称互动情景剧 · 家长 / 孩子 / 班主任", UiTheme.BodyFontSize, Palette.Walnut));

        var story = UiKit.Button("单人剧情模式（R1–R13 · 另外两席剧情托管）");
        ArtUi.AddButtonIcon(story, ArtCatalog.Portrait(GetActor(Role.Child), NodeId.R1), 34);
        story.Pressed += () =>
        {
            _ = app.StartStory(Role.Child);
            app.Router.GoTo(Route.StoryStage);
        };
        column.AddChild(story);

        var sample = UiKit.Button("R4 舞台样片（单章 · 三视角观看）", UiTheme.BodyFontSize);
        ArtUi.AddButtonIcon(sample, ArtCatalog.Icon("role_teacher"), 24);
        sample.Pressed += () =>
        {
            _ = app.StartR4Sample(Role.Child);
            app.Router.GoTo(Route.StoryStage);
        };
        column.AddChild(sample);

        var drama = UiKit.Button("情景剧原型（独立剧本 · 不接对局）", UiTheme.BodyFontSize);
        ArtUi.AddButtonIcon(drama, ArtCatalog.Event("R4"), 24);
        drama.Pressed += () => app.Router.GoTo(Route.DramaPrototype);
        column.AddChild(drama);

        var start = UiKit.Button("查看系统骨架（原工作台 · 本地练习）", UiTheme.BodyFontSize);
        ArtUi.AddButtonIcon(start, ArtCatalog.Icon("track_a"), 24);
        start.Pressed += () => app.Router.GoTo(Route.Lobby);
        column.AddChild(start);

        var settings = UiKit.Button("设置与无障碍");
        ArtUi.AddButtonIcon(settings, ArtCatalog.UiImage("ui_accessibility_toggle_on"), 24);
        settings.Pressed += OpenSettings;
        column.AddChild(settings);

        var gallery = UiKit.Button("美术素材图鉴（574 张 PNG）", UiTheme.BodyFontSize);
        ArtUi.AddButtonIcon(gallery, ArtCatalog.Icon("multi_spectate"), 24);
        gallery.Pressed += () => app.Router.GoTo(Route.ArtGallery);
        column.AddChild(gallery);

        var quit = UiKit.Button("退出");
        quit.Pressed += () => GetTree().Quit();
        column.AddChild(quit);

        column.AddChild(UiKit.Label("当前可体验 R1–R13 单人剧情与 R4 三视角舞台样片；联机对战与全 14 幕内容待后续扩展。", UiTheme.CaptionFontSize, Palette.Walnut));
    }

    private static ActorId GetActor(Role role) => role switch {
        Role.Child => ActorId.Child,
        Role.Parent => ActorId.Parent,
        _ => ActorId.Teacher,
    };

    private void OpenSettings()
    {
        var router = AppHost.Instance.Router;
        router.ReturnRoute = Route.MainMenu;
        router.GoTo(Route.Settings);
    }
}
