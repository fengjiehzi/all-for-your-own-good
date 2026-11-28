using AFYG.Client.Ui;
using AFYG.Client.Visual;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Projection;
using Godot;

namespace AFYG.Client.Game;

/// <summary>
/// 工作台基类（docs/07 §2）。中央主桌案区按角色切成三块面板，比例由子类给出。
/// 面板里只展示 <see cref="ProjectedView"/> 已有的内容；观察区（区间条、失真标签、花名册）在滤镜转译完成前显示占位说明。
/// </summary>
public abstract partial class Workbench : Control
{
    private Control[] _bodies = [];

    /// <summary>本工作台对应的阵营。</summary>
    public abstract Role ForRole { get; }

    /// <summary>三块面板的标题与宽度比例。</summary>
    protected abstract (string Title, double WidthRatio)[] PanelSpecs { get; }

    public override void _Ready()
    {
        Theme = UiKit.Theme;
        UiKit.FillParent(this);

        var margin = new MarginContainer();
        margin.AddThemeConstantOverride("margin_left", 24);
        margin.AddThemeConstantOverride("margin_right", 24);
        margin.AddThemeConstantOverride("margin_top", 16);
        margin.AddThemeConstantOverride("margin_bottom", 16);
        UiKit.FillParent(margin);
        AddChild(margin);

        var row = UiKit.Row(20);
        margin.AddChild(row);

        var specs = PanelSpecs;
        _bodies = new Control[specs.Length];
        for (var index = 0; index < specs.Length; index++)
        {
            var panel = new PanelContainer {
                SizeFlagsHorizontal = Control.SizeFlags.ExpandFill,
                SizeFlagsVertical = Control.SizeFlags.ExpandFill,
                SizeFlagsStretchRatio = (float)specs[index].WidthRatio,
            };

            var column = UiKit.Column(14);
            column.AddChild(UiKit.Heading(specs[index].Title));
            panel.AddChild(column);
            row.AddChild(panel);
            _bodies[index] = column;
        }

        BuildPanels();
    }

    /// <summary>第 index 块面板的内容容器。</summary>
    protected Control Body(int index) => _bodies[index];

    /// <summary>取某面板的内容容器，在基类完成布局后由子类填充。</summary>
    protected abstract void BuildPanels();

    /// <summary>用最新裁剪视图刷新面板。</summary>
    public abstract void Bind(ProjectedView view);

    /// <summary>从裁剪视图取权威端下发的视觉异化等级。</summary>
    public static int VisualStageOf(ProjectedView view) => view switch {
        ParentView parent => parent.SelfState.VisualStage,
        ChildView child => child.SelfState.VisualStage,
        TeacherView teacher => teacher.SelfState.VisualStage,
        _ => 0,
    };
}
