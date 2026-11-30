using AFYG.Client.App;
using AFYG.Client.Art;
using AFYG.Client.Ui;
using AFYG.Client.Visual;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Endings;
using AFYG.GameCore.State;
using Godot;
using AppHost = AFYG.Client.App.App;

namespace AFYG.Client.Screens;

/// <summary>
/// R13《真相揭晓复盘》（docs/06 §5）：画面水平切分为三栏并排滚动轴，
/// 剥除三方全部认知滤镜，按 R1–R12 时间轴回放彼此的真实数值。
/// 真相时间轴只有在 R13_Epilogue_Review 且结局定型后才会由权威端一次性下发。
/// </summary>
public partial class TruthReviewScreen : Control
{
    private const string LockedMessage =
        "真相时间轴尚未解锁。\n只有状态机跃迁到 R13_Epilogue_Review 且结局已定型后，权威端才会一次性下发 TruthTimelineHistory。";

    private static readonly string[] ColumnTitles =
    [
        "家长当时真实处境",
        "孩子当时真实内心",
        "老师当时真实压迫",
    ];

    public override void _Ready()
    {
        var app = AppHost.Instance;
        Theme = UiKit.Theme;
        UiKit.FillParent(this);
        UiKit.ApplyComfortTint(this, app.Settings.LowAnxietyColorMode);
        AddChild(UiKit.PaperBackdrop());

        var margin = new MarginContainer();
        margin.AddThemeConstantOverride("margin_left", 48);
        margin.AddThemeConstantOverride("margin_right", 48);
        margin.AddThemeConstantOverride("margin_top", 32);
        margin.AddThemeConstantOverride("margin_bottom", 32);
        UiKit.FillParent(margin);
        AddChild(margin);

        var column = UiKit.Column(18);
        margin.AddChild(column);

        column.AddChild(UiKit.Label("R13 · 真相揭晓复盘", UiTheme.TitleFontSize, Palette.Ink));
        column.AddChild(UiKit.Body("剥除三方全部偏见滤镜，按时间轴并排回放彼此的真实数值。没有谁是罪魁祸首，只有各自承受不住的处境。"));

        if (app.Session?.View?.EpilogueSettlement is { } verdict)
        {
            var banner = UiKit.Row(18);
            banner.AddChild(new TextureRect {
                Texture = ArtCatalog.Ending(verdict.EndingId),
                CustomMinimumSize = new Vector2(360, 202),
                ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize,
                StretchMode = TextureRect.StretchModeEnum.KeepAspectCovered,
                MouseFilter = MouseFilterEnum.Ignore,
            });
            var detail = UiKit.Column(8);
            detail.AddChild(UiKit.Heading($"结局 {verdict.EndingId}"));
            detail.AddChild(UiKit.Body($"高考总分 {verdict.ScoreGaokao} · 组合 {verdict.WinCombination}"));
            detail.AddChild(UiKit.Body($"孩子 / 家长 / 老师：{WinText(verdict.Verdicts.WinChild)} / {WinText(verdict.Verdicts.WinParent)} / {WinText(verdict.Verdicts.WinTeacher)}"));
            ArtUi.AddImage(detail, ArtCatalog.RankBadge(verdict.EndingSpectrum.ToString()), new Vector2(72, 72));
            var echo = UiKit.Row(8);
            foreach (var role in new[] { Role.Child, Role.Parent, Role.Teacher })
            {
                ArtUi.AddImage(echo, ArtCatalog.Echo(role, ArtCatalog.EchoIndex(role, verdict.EndingId, verdict)), new Vector2(150, 84));
            }

            detail.AddChild(echo);
            banner.AddChild(detail);
            column.AddChild(banner);
        }

        var timeline = app.Session?.TryGetTruthTimeline();
        if (timeline is null)
        {
            column.AddChild(UiKit.Card("尚未解锁", UiKit.Body(LockedMessage)));
        }
        else
        {
            BuildTimeline(column, timeline);
        }

        var back = UiKit.Button("返回对局");
        back.Pressed += () => app.Router.GoTo(Route.Game);
        column.AddChild(back);
    }

    private static void BuildTimeline(Control parent, IReadOnlyList<TruthSnapshot> timeline)
    {
        var header = UiKit.Row(16);
        header.AddChild(UiKit.Caption("回合"));
        foreach (var title in ColumnTitles)
        {
            var head = UiKit.Caption(title);
            head.SizeFlagsHorizontal = Control.SizeFlags.ExpandFill;
            header.AddChild(head);
        }

        parent.AddChild(UiKit.Card("当时滤镜下的表面误读", header));

        foreach (var snapshot in timeline)
        {
            var row = UiKit.Row(16);
            ArtUi.AddImage(row, ArtCatalog.Panel("review_timeline_node"), new Vector2(32, 16));
            row.AddChild(UiKit.Label(snapshot.Node.ToString(), UiTheme.BodyFontSize, Palette.RedDeep));

            foreach (var role in new[] { Role.Parent, Role.Child, Role.Teacher })
            {
                var text = UiKit.Body(Describe(snapshot, role));
                text.SizeFlagsHorizontal = Control.SizeFlags.ExpandFill;
                row.AddChild(text);
            }

            var card = UiKit.Card($"{snapshot.Node} · {snapshot.Node.GetStandardName()}", row);
            ArtUi.ApplyPanel(card, "review_panel_normal", patch: 16, contentH: 16, contentV: 12);
            parent.AddChild(card);
        }
    }

    private static string WinText(bool win) => win ? "胜" : "负";

    // 复盘视图里展示的是三方真实数值；此数据只在解锁后下发
    private static string Describe(TruthSnapshot snapshot, Role role)
    {
        var player = snapshot.Players.Values.FirstOrDefault(candidate => candidate.Role == role);
        return player switch {
            null => "—",
            { Parent: { } parent } => $"EXT_P {parent.ExtP}　ANX_P {parent.AnxP}　EMP_P {parent.EmpP}　FUND {parent.FundK:0.##}K",
            { Child: { } child } => $"SAN {child.San}　SELF {child.Self}　STA {child.Sta}　TRAUMA {child.Trauma}　TRUST_P {child.TrustP}",
            { Teacher: { } teacher } => $"KPI_T {teacher.KpiT}　BURNOUT_T {teacher.BurnoutT}　IDEAL_T {teacher.IdealT}",
            _ => "—",
        };
    }
}
