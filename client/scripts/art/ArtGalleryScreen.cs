using AFYG.Client.App;
using AFYG.Client.Ui;
using AFYG.Client.Visual;
using Godot;
using AppHost = AFYG.Client.App.App;

namespace AFYG.Client.Art;

/// <summary>
/// 美术素材图鉴：把 <see cref="ArtManifest"/> 中的 574 张 PNG 按类别分页展示，
/// 覆盖未进入主线流程的随机事件、卡牌底版、@2x 图标与转场帧，也用于接入验收时逐张核对。
/// </summary>
public partial class ArtGalleryScreen : Control
{
    private const int PageSize = 12;

    private static readonly string[] GroupOrder =
    [
        "角色立绘", "表情图层", "角色胸像", "场景", "道具",
        "行动牌", "话术卡", "卡牌底版", "行动牌副本",
        "回合事件", "随机事件", "结局主视觉", "十年后回响",
        "章节标题", "UI 图标", "UI 面板", "评级徽章", "大厅席位", "快捷贴纸",
        "VFX", "转场帧", "其他",
    ];

    private readonly List<string> _groupNames = [];

    private OptionButton _groupPicker = null!;

    private GridContainer _grid = null!;

    private Label _pageLabel = null!;

    private Button _previousButton = null!;

    private Button _nextButton = null!;

    private int _page;

    private IReadOnlyList<string> _current = [];

    public override void _Ready()
    {
        var app = AppHost.Instance;
        Theme = UiKit.Theme;
        UiKit.FillParent(this);
        UiKit.ApplyComfortTint(this, app.Settings.LowAnxietyColorMode);
        AddChild(UiKit.PaperBackdrop());

        var margin = new MarginContainer();
        margin.AddThemeConstantOverride("margin_left", 40);
        margin.AddThemeConstantOverride("margin_right", 40);
        margin.AddThemeConstantOverride("margin_top", 24);
        margin.AddThemeConstantOverride("margin_bottom", 24);
        UiKit.FillParent(margin);
        AddChild(margin);

        var column = UiKit.Column(12);
        margin.AddChild(column);

        column.AddChild(UiKit.Label("美术素材图鉴", UiTheme.TitleFontSize, Palette.Ink));
        column.AddChild(UiKit.Body($"共 {ArtManifest.All.Count} 张 PNG，按《美术素材清单》分组；缩略图按需解码，不常驻内存。"));

        var header = UiKit.Row(12);
        _groupPicker = new OptionButton { CustomMinimumSize = new Vector2(300, 0) };
        var groups = Grouped();
        foreach (var group in GroupOrder)
        {
            if (groups.TryGetValue(group, out var paths) && paths.Count > 0)
            {
                _groupNames.Add(group);
                _groupPicker.AddItem($"{group}（{paths.Count}）");
            }
        }

        _groupPicker.ItemSelected += _ => ShowPage(0);
        header.AddChild(_groupPicker);

        _pageLabel = UiKit.Caption(string.Empty);
        _pageLabel.SizeFlagsHorizontal = SizeFlags.ExpandFill;
        header.AddChild(_pageLabel);

        _previousButton = UiKit.Button("上一页", UiTheme.CaptionFontSize);
        _previousButton.Pressed += () => ShowPage(_page - 1);
        header.AddChild(_previousButton);

        _nextButton = UiKit.Button("下一页", UiTheme.CaptionFontSize);
        _nextButton.Pressed += () => ShowPage(_page + 1);
        header.AddChild(_nextButton);

        var back = UiKit.Button("返回主菜单", UiTheme.CaptionFontSize);
        back.Pressed += () => AppHost.Instance.Router.GoTo(Route.MainMenu);
        header.AddChild(back);
        column.AddChild(header);

        _grid = new GridContainer { Columns = 4 };
        _grid.AddThemeConstantOverride("h_separation", 14);
        _grid.AddThemeConstantOverride("v_separation", 12);
        column.AddChild(_grid);

        if (_groupPicker.ItemCount > 0)
        {
            _groupPicker.Select(0);
        }

        ShowPage(0);
    }

    private static Dictionary<string, List<string>> Grouped()
    {
        var groups = new Dictionary<string, List<string>>(StringComparer.Ordinal);
        foreach (var group in GroupOrder)
        {
            groups[group] = [];
        }

        foreach (var path in ArtManifest.All)
        {
            groups[GroupOf(path)].Add(path);
        }

        groups.Remove("其他", out var leftovers);
        if (leftovers is { Count: > 0 })
        {
            groups["其他"] = leftovers;
        }

        return groups;
    }

    private static string GroupOf(string path) => path switch {
        _ when path.StartsWith("characters/motions/", StringComparison.Ordinal) => "表情图层",
        _ when path.StartsWith("characters/", StringComparison.Ordinal) => "角色立绘",
        _ when path.StartsWith("portraits/", StringComparison.Ordinal) => "角色胸像",
        _ when path.StartsWith("scenes/", StringComparison.Ordinal) => "场景",
        _ when path.StartsWith("props/", StringComparison.Ordinal) => "道具",
        _ when path.StartsWith("cards/illustrations/", StringComparison.Ordinal) => "行动牌副本",
        _ when path.StartsWith("cards/script/", StringComparison.Ordinal) => "话术卡",
        _ when path.StartsWith("cards/templates/", StringComparison.Ordinal) => "卡牌底版",
        _ when path.StartsWith("cards/", StringComparison.Ordinal) => "行动牌",
        _ when path.StartsWith("events/", StringComparison.Ordinal) && path.Contains("EVT-", StringComparison.Ordinal) => "随机事件",
        _ when path.StartsWith("events/", StringComparison.Ordinal) => "回合事件",
        _ when path.StartsWith("endings/", StringComparison.Ordinal) && path.Contains("echo_", StringComparison.Ordinal) => "十年后回响",
        _ when path.StartsWith("endings/", StringComparison.Ordinal) => "结局主视觉",
        _ when path.StartsWith("ui/chapter_titles/", StringComparison.Ordinal) => "章节标题",
        _ when path.StartsWith("ui/icons/", StringComparison.Ordinal) => "UI 图标",
        _ when path.StartsWith("ui/panels/", StringComparison.Ordinal) => "UI 面板",
        _ when path.StartsWith("ui/badges/", StringComparison.Ordinal) => "评级徽章",
        _ when path.StartsWith("ui/lobby_seats/", StringComparison.Ordinal) => "大厅席位",
        _ when path.StartsWith("ui/stickers/", StringComparison.Ordinal) => "快捷贴纸",
        _ when path.StartsWith("vfx/transitions/", StringComparison.Ordinal) => "转场帧",
        _ when path.StartsWith("vfx/", StringComparison.Ordinal) => "VFX",
        _ => "其他",
    };

    private void ShowPage(int page)
    {
        var groups = Grouped();
        var selected = _groupPicker.Selected >= 0 && _groupPicker.Selected < _groupNames.Count
            ? _groupNames[_groupPicker.Selected]
            : _groupNames[0];
        if (!groups.TryGetValue(selected, out var paths) || paths.Count == 0)
        {
            selected = _groupNames[0];
            paths = groups[selected];
        }

        _current = paths;
        var pageCount = Math.Max(1, (_current.Count + PageSize - 1) / PageSize);
        _page = Math.Clamp(page, 0, pageCount - 1);

        foreach (var child in _grid.GetChildren())
        {
            _grid.RemoveChild(child);
            child.QueueFree();
        }

        var start = _page * PageSize;
        for (var index = start; index < Math.Min(start + PageSize, _current.Count); index++)
        {
            _grid.AddChild(BuildCard(_current[index]));
        }

        _pageLabel.Text = $"{selected} · 第 {_page + 1}/{pageCount} 页 · 共 {_current.Count} 张";
        _previousButton.Disabled = _page <= 0;
        _nextButton.Disabled = _page >= pageCount - 1;
    }

    private static Control BuildCard(string path)
    {
        var card = new PanelContainer { CustomMinimumSize = new Vector2(260, 190) };
        var column = UiKit.Column(6);
        card.AddChild(column);

        var image = new TextureRect {
            Texture = ArtCatalog.LoadThumbnail(path, 220, 140),
            CustomMinimumSize = new Vector2(220, 140),
            ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize,
            StretchMode = TextureRect.StretchModeEnum.KeepAspectCentered,
            MouseFilter = MouseFilterEnum.Ignore,
        };
        column.AddChild(image);
        var name = path[(path.LastIndexOf('/') + 1)..];
        column.AddChild(UiKit.Label(name, UiTheme.CaptionFontSize, Palette.Ink));
        return card;
    }
}
