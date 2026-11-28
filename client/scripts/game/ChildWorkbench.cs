using AFYG.Client.Ui;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Projection;
using Godot;

namespace AFYG.Client.Game;

/// <summary>孩子端主工作台《台灯下的书桌与带锁抽屉》（docs/07 §2.3）。</summary>
public partial class ChildWorkbench : Workbench
{
    private Label _sanValue = null!;

    private Label _selfValue = null!;

    private Label _trustPValue = null!;

    private Label _trustTValue = null!;

    private Label _staValue = null!;

    private Label _apValue = null!;

    private Label _traumaValue = null!;

    public override Role ForRole => Role.Child;

    protected override (string Title, double WidthRatio)[] PanelSpecs =>
    [
        ("房门与门缝听音区", 25),
        ("台灯照明书桌主区", 47),
        ("带锁抽屉与日记", 28),
    ];

    protected override void BuildPanels()
    {
        var door = Body(0);
        _sanValue = UiKit.StatLine(door, "SAN", "心理防线");
        _selfValue = UiKit.StatLine(door, "SELF", "自我认同");
        _trustPValue = UiKit.StatLine(door, "TRUST_P", "亲子信任");
        _trustTValue = UiKit.StatLine(door, "TRUST_T", "师生信任");
        door.AddChild(UiKit.Placeholder(door, "房门状态、脚步声雷达与侦查动作槽待实现。"));

        var desk = Body(1);
        _staValue = UiKit.StatLine(desk, "STA", "精力值");
        _apValue = UiKit.StatLine(desk, "AP", "本回合可用行动点");
        _traumaValue = UiKit.StatLine(desk, "TRAUMA", "创伤烙印");
        desk.AddChild(UiKit.Placeholder(desk, "被涂改的作息时间表、摊开的模考卷与考场手感提示待实现。"));

        var drawer = Body(2);
        drawer.AddChild(UiKit.Placeholder(drawer, "暗箱物品（轨道 C）：备用机、素描本等。"));
        drawer.AddChild(UiKit.Placeholder(drawer, "加密日记本：TRAUMA 以日记本涂改液厚块与锁扣划痕具象化，待实现。"));
    }

    public override void Bind(ProjectedView view)
    {
        if (view is not ChildView child)
        {
            return;
        }

        _sanValue.Text = child.SelfState.San.ToString();
        _selfValue.Text = child.SelfState.Self.ToString();
        _trustPValue.Text = child.SelfState.TrustP.ToString();
        _trustTValue.Text = child.SelfState.TrustT.ToString();
        _staValue.Text = child.SelfState.Sta.ToString();
        _apValue.Text = child.SelfState.MaxAp.ToString();
        _traumaValue.Text = $"{child.SelfState.Trauma} 层";
    }
}
