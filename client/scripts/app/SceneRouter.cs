using Godot;

namespace AFYG.Client.App;

/// <summary>
/// 场景路由。入口由 <c>project.godot</c> 的 <c>run/main_scene</c> 指定为 <see cref="Boot"/>。
/// </summary>
public enum Route
{
    /// <summary>开场告知（docs/00 §6.3：主菜单及 R0 建卡前的温柔提示）。</summary>
    Boot,

    /// <summary>主菜单。</summary>
    MainMenu,

    /// <summary>大厅：选择阵营与角色原型（R0 建卡三选一）。</summary>
    Lobby,

    /// <summary>对局：三方工作台 + 6 阶段状态带。</summary>
    Game,

    /// <summary>R13 真相揭晓复盘（三栏时间轴）。</summary>
    TruthReview,

    /// <summary>设置：无障碍与音频。</summary>
    Settings,

    /// <summary>互动情景剧原型（R4 · 第一次家长会风暴）。</summary>
    DramaPrototype,

    /// <summary>单人剧情模式舞台：R1–R13，玩家固定席位，另外两席剧情托管。</summary>
    StoryStage,

    /// <summary>美术素材图鉴：按类别查看全部正式 PNG。</summary>
    ArtGallery,
}

/// <summary>场景切换器。每个场景一个 <c>.tscn</c>，切换统一走这里。</summary>
public sealed class SceneRouter(Node sceneTreeOwner)
{
    private static readonly IReadOnlyDictionary<Route, string> ScenePaths = new Dictionary<Route, string> {
        [Route.Boot] = "res://scenes/boot/boot.tscn",
        [Route.MainMenu] = "res://scenes/menu/main_menu.tscn",
        [Route.Lobby] = "res://scenes/lobby/lobby.tscn",
        [Route.Game] = "res://scenes/game/game_screen.tscn",
        [Route.TruthReview] = "res://scenes/review/truth_review.tscn",
        [Route.Settings] = "res://scenes/settings/settings_screen.tscn",
        [Route.DramaPrototype] = "res://scenes/drama/drama_stage.tscn",
        [Route.StoryStage] = "res://scenes/drama/story_stage.tscn",
        [Route.ArtGallery] = "res://scenes/art/art_gallery.tscn",
    };

    /// <summary>当前所在场景。启用转场时先指向目标路由，合页完成后才真正换场。</summary>
    public Route Current { get; private set; } = Route.Boot;

    /// <summary>设置页的返回去向。</summary>
    public Route ReturnRoute { get; set; } = Route.MainMenu;

    /// <summary>发起场景切换时触发（在画面真正切换之前）。</summary>
    public event Action<Route>? Navigated;

    /// <summary>是否启用全局页面转场；无渲染的 headless 测试会关闭。</summary>
    public bool TransitionsEnabled { get; set; } = true;

    /// <summary>转场执行器；返回 false 表示已有转场在播，本次切换应忽略。</summary>
    public Func<Action, bool>? TransitionRunner { get; set; }

    /// <summary>场景资源路径。</summary>
    public static string ScenePath(Route route) => ScenePaths[route];

    /// <summary>
    /// 切换场景。启用转场时先合上转场层，待覆盖完成后再换场，换场完成后翻回。
    /// <see cref="SceneTree.ChangeSceneToFile"/> 会立即移除当前场景，
    /// 在 <c>_Ready</c> 等父节点正忙于增删子节点的时机直接调用会被引擎拒绝，因此延迟到帧末执行。
    /// </summary>
    public void GoTo(Route route)
    {
        Action swap = () => sceneTreeOwner.GetTree().CallDeferred(SceneTree.MethodName.ChangeSceneToFile, ScenePaths[route]);
        var useTransition = TransitionsEnabled && TransitionRunner is not null;
        if (useTransition && !TransitionRunner!(swap))
        {
            return;
        }

        Current = route;
        Navigated?.Invoke(route);
        if (!useTransition)
        {
            swap();
        }
    }
}
