using AFYG.Client.Ui;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Projection;
using Godot;

namespace AFYG.Client.Game;

/// <summary>老师端主工作台《讲台教案、红笔花名册与校领导备忘录》（docs/07 §2.4）。</summary>
public partial class TeacherWorkbench : Workbench
{
    private Label _kpiValue = null!;

    private Label _burnoutValue = null!;

    private Label _idealValue = null!;

    private Label _attnValue = null!;

    public override Role ForRole => Role.Teacher;

    protected override (string Title, double WidthRatio)[] PanelSpecs =>
    [
        ("校领导备忘录与日程", 28),
        ("讲台红笔花名册", 44),
        ("工作手机与家委会", 28),
    ];

    protected override void BuildPanels()
    {
        var memo = Body(0);
        _kpiValue = UiKit.StatLine(memo, "KPI_T", "教学绩效");
        _burnoutValue = UiKit.StatLine(memo, "BURNOUT_T", "职业倦怠 / 外部压迫");
        _idealValue = UiKit.StatLine(memo, "IDEAL_T", "教育初心");
        memo.AddChild(UiKit.Placeholder(memo, "红头文件：年级 KPI 指标与一本上线缺口待实现。"));

        var roster = Body(1);
        _attnValue = UiKit.StatLine(roster, "ATTN_T", "关注配额");
        roster.AddChild(UiKit.Placeholder(roster, "全班 50 人成绩与重点跟踪表（老师对 ACA / RANK 完全透明）待实现。"));
        roster.AddChild(UiKit.Placeholder(roster, "关注配额插板：全班大盘 / 主角专项 / 个人喘息，待实现。"));

        var phone = Body(2);
        phone.AddChild(UiKit.Placeholder(phone, "微信工作号：年级主任 @、家长私信（轨道 B）。"));
        phone.AddChild(UiKit.Placeholder(phone, "家委会风向指示器：口碑与投诉风险待实现。"));
    }

    public override void Bind(ProjectedView view)
    {
        if (view is not TeacherView teacher)
        {
            return;
        }

        _kpiValue.Text = teacher.SelfState.KpiT.ToString();
        _burnoutValue.Text = teacher.SelfState.BurnoutT.ToString();
        _idealValue.Text = teacher.SelfState.IdealT.ToString();
        _attnValue.Text = $"{teacher.SelfState.AttnT} AP";
    }
}
