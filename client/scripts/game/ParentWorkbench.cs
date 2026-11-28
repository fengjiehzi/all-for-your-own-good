using AFYG.Client.Ui;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Projection;
using Godot;

namespace AFYG.Client.Game;

/// <summary>家长端主工作台《客厅餐桌与深夜手机》（docs/07 §2.2）。</summary>
public partial class ParentWorkbench : Workbench
{
    private Label _fundValue = null!;

    private Label _anxValue = null!;

    private Label _empValue = null!;

    private Label _extValue = null!;

    public override Role ForRole => Role.Parent;

    protected override (string Title, double WidthRatio)[] PanelSpecs =>
    [
        ("冰箱贴成绩区", 30),
        ("客厅餐桌账本区", 40),
        ("智能手机微信区", 30),
    ];

    protected override void BuildPanels()
    {
        var reportCard = Body(0);
        reportCard.AddChild(UiKit.Placeholder(reportCard, "孩子当前区间：估分区间条（模糊化）待实现。"));
        reportCard.AddChild(UiKit.Placeholder(reportCard, "班级排名：阶段 5 结算后才公布。"));
        reportCard.AddChild(UiKit.Placeholder(reportCard, "家长滤镜评价标签：失真行为标签待实现。"));

        var ledger = Body(1);
        _fundValue = UiKit.StatLine(ledger, "FUND", "家庭资金");
        _anxValue = UiKit.StatLine(ledger, "ANX_P", "社会体面 / 攀比焦虑");
        _empValue = UiKit.StatLine(ledger, "EMP_P", "愧疚与共情");
        _extValue = UiKit.StatLine(ledger, "EXT_P", "外部生存压力");
        ledger.AddChild(UiKit.Placeholder(ledger, "便签与账本：工资入账、刚性开销与补习支出的逐笔记账待实现。"));

        var phone = Body(2);
        phone.AddChild(UiKit.Placeholder(phone, "Tab 1　高一（3）班家长群"));
        phone.AddChild(UiKit.Placeholder(phone, "Tab 2　班主任私聊（轨道 B，孩子不可见）"));
        phone.AddChild(UiKit.Placeholder(phone, "Tab 3　相亲相爱一家人"));
    }

    public override void Bind(ProjectedView view)
    {
        if (view is not ParentView parent)
        {
            return;
        }

        _fundValue.Text = $"{parent.SelfState.FundK:0.##}K";
        _anxValue.Text = parent.SelfState.AnxP.ToString();
        _empValue.Text = parent.SelfState.EmpP.ToString();
        _extValue.Text = parent.SelfState.ExtP.ToString();
    }
}
