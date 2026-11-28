using AFYG.Client.Session;
using AFYG.GameCore.Authority;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.State;
using Godot;

namespace AFYG.Client.App;

/// <summary>
/// 全局入口（自动加载，注册于 <c>project.godot</c> 的 [autoload]）。持有路由、设置与当前对局会话，并每帧驱动权威时钟。
/// </summary>
public partial class App : Node
{
    /// <summary>docs/07 §2.1：基准分辨率宽。</summary>
    public const int BaseViewportWidth = 1920;

    /// <summary>docs/07 §2.1：基准分辨率高。</summary>
    public const int BaseViewportHeight = 1080;

    /// <summary>docs/07 §2.1：最小窗口宽。</summary>
    public const int MinWindowWidth = 1280;

    /// <summary>docs/07 §2.1：最小窗口高。</summary>
    public const int MinWindowHeight = 720;

    private static App? _instance;

    /// <summary>全局单例；自动加载尚未就绪时抛出。</summary>
    public static App Instance => _instance ?? throw new InvalidOperationException("App 自动加载尚未就绪。");

    /// <summary>全局单例，可能为 null。退出流程里用这个，避免访问顺序问题。</summary>
    public static App? CurrentOrNull => _instance;

    /// <summary>场景路由。</summary>
    public SceneRouter Router { get; private set; } = null!;

    /// <summary>玩家设置。</summary>
    public AppSettings Settings { get; internal set; } = null!;

    /// <summary>当前对局会话；尚未开始对局时为 null。</summary>
    public GameSession? Session { get; private set; }

    public override void _EnterTree()
    {
        _instance = this;
        Settings = AppSettings.Load();
        Router = new SceneRouter(this);
    }

    public override void _Ready()
    {
        // docs/07 §2.1：1920×1080 基准，1280×720 最小窗口
        DisplayServer.WindowSetMinSize(new Vector2I(MinWindowWidth, MinWindowHeight));
        Settings.Apply();
        GD.Print($"[App] 客户端就绪 · Godot {Engine.GetVersionInfo()["string"]} · .NET {System.Environment.Version}");
    }

    public override void _ExitTree() => _instance = null;

    public override void _Process(double delta) => Session?.Tick(delta);

    /// <summary>
    /// 以本地房主身份开一局标准 3 人局（docs/08 Mode A，尚未接入 Steam）。
    /// 本地进程持有权威端，但界面只能通过 <see cref="GameSession"/> 拿到裁剪视图。
    /// </summary>
    /// <param name="role">本玩家选择的阵营。</param>
    /// <param name="archetypeId">本玩家选择的角色原型编号（P-01 … T-03）。</param>
    public GameSession StartLocalMatch(Role role, string archetypeId)
    {
        var seed = (int)((long)Time.GetUnixTimeFromSystem() & 0x7FFFFFFF);
        var setup = role switch {
            Role.Parent => MatchSetup.CreateStandard3(seed, parentArchetype: archetypeId),
            Role.Child => MatchSetup.CreateStandard3(seed, childArchetype: archetypeId),
            _ => MatchSetup.CreateStandard3(seed, teacherArchetype: archetypeId),
        };

        var authority = new GameAuthority(setup);
        var transport = new LoopbackTransport(authority);
        transport.Start();

        var playerId = authority.Players.First(player => authority.State.GetPlayer(player).Role == role);
        Session = new GameSession(transport, playerId, authority.Players);
        return Session;
    }
}
