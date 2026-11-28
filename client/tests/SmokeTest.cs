using AFYG.Client.App;
using AFYG.Client.Game;
using AFYG.Client.Screens;
using AFYG.Client.Session;
using AFYG.Client.Visual;
using AFYG.GameCore.Actions;
using AFYG.GameCore.Authority;
using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Projection;
using Godot;
using AppHost = AFYG.Client.App.App;

namespace AFYG.Client.Tests;

/// <summary>
/// 客户端冒烟测试（headless）：<c>Godot --headless --path client res://tests/smoke_test.tscn</c>。
/// 先沿路由逐屏切换，再以家长 / 孩子 / 老师各开一局本地对局，走完 R0 → R13 的全部 6 阶段，
/// 并对客户端收到的每一个裁剪视图做零泄露审计。退出码：0 全部通过；1 存在失败项。
/// </summary>
public partial class SmokeTest : Node
{
    private const double StepSeconds = 1d / 60d;

    /// <summary>推进步数上限。正常为 R0 一步加 12 回合 × 6 阶段，超过即视为卡死。</summary>
    private const int MaxSteps = 200;

    /// <summary>等待场景切换的帧数上限。</summary>
    private const int MaxSceneChangeFrames = 10;

    /// <summary>看门狗超时秒数；正常全程约数秒。</summary>
    private const int WatchdogSeconds = 60;

    private readonly List<string> _failures = [];

    private int _passed;

    public override async void _Ready()
    {
        // 路由切场释放的是「当前场景」；本节点以主场景启动，必须先让出该身份才能留在树里跑完全程
        var tree = GetTree();
        tree.CurrentScene = null;

        // 冒烟卡死时由看门狗退出，避免 CI 挂起。只捕获 SceneTree，不依赖本节点的存活
        tree.CreateTimer(WatchdogSeconds).Timeout += () => tree.Quit(1);

        try
        {
            await RunAsync();
        }
        catch (Exception exception)
        {
            _failures.Add($"未处理异常：{exception}");
        }

        GD.Print($"冒烟测试：通过 {_passed} 项，失败 {_failures.Count} 项。");
        foreach (var failure in _failures)
        {
            GD.PushError($"[FAIL] {failure}");
        }

        tree.Quit(_failures.Count == 0 ? 0 : 1);
    }

    private async Task RunAsync()
    {
        foreach (var route in Enum.GetValues<Route>())
        {
            var path = SceneRouter.ScenePath(route);
            Check(ResourceLoader.Exists(path), $"场景资源存在 {path}");
        }

        await GoToAsync(Route.Boot, typeof(BootScreen));
        await GoToAsync(Route.MainMenu, typeof(MainMenuScreen));
        await GoToAsync(Route.Settings, typeof(SettingsScreen));
        await GoToAsync(Route.Lobby, typeof(LobbyScreen));

        foreach (var role in new[] { Role.Parent, Role.Child, Role.Teacher })
        {
            await PlayLocalMatchAsync(role);
        }
    }

    private async Task PlayLocalMatchAsync(Role role)
    {
        var session = AppHost.Instance.StartLocalMatch(role, GameConfig.LoadDefault().ArchetypesFor(role)[0].Id);
        int views = 0;
        int leaks = 0;
        session.ViewChanged += Audit;

        await GoToAsync(Route.Game, typeof(GameScreen));
        var screen = GetTree().CurrentScene!;
        Check(FindDescendant<Workbench>(screen)?.ForRole == role, $"{role} · 工作台按阵营加载");
        Check(FindDescendant<DistortionOverlay>(screen) is { Stage: >= 0 and <= 3 }, $"{role} · 视觉异化叠加层就绪");

        int steps = 0;
        while (session.View?.Round != NodeId.R13 && steps < MaxSteps)
        {
            session.Tick(StepSeconds);
            if (session.View is not { } view || view.Round == NodeId.R13)
            {
                break;
            }

            var result = session.Submit(IntentFor(view));
            steps++;
            if (!result.IsAccepted)
            {
                _failures.Add($"{role} · {view.Round}/{view.Phase} 意图被拒绝：{result.Reason}");
                break;
            }
        }

        session.ViewChanged -= Audit;

        var expectedSteps = 1 + Timeline.RoundCount * 6;
        Check(steps == expectedSteps, $"{role} · R0 → R13 推进 {steps} 步（期望 {expectedSteps}）");
        Check(session.PlayerRole == role, $"{role} · 会话阵营一致");
        Check(session.TryGetTruthTimeline() is null, $"{role} · R13 入口真相时间轴保持锁定");
        Check(leaks == 0, $"{role} · 裁剪视图零泄露（审计 {views} 个视图，泄露 {leaks} 处）");

        await GoToAsync(Route.TruthReview, typeof(TruthReviewScreen));

        void Audit(ProjectedView view)
        {
            views++;
            leaks += ProjectionAudit.FindForbiddenFieldLeaks(view).Count;
        }
    }

    private async Task GoToAsync(Route route, Type expected)
    {
        AppHost.Instance.Router.GoTo(route);

        // ChangeSceneToFile 在帧末生效：等到当前场景换成目标类型，再多留一帧让 _Process 跑一遍
        for (int frame = 0; frame < MaxSceneChangeFrames && GetTree().CurrentScene?.GetType() != expected; frame++)
        {
            await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
        }

        await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
        Check(GetTree().CurrentScene?.GetType() == expected, $"路由 {route} → {expected.Name}");
    }

    private void Check(bool passed, string label)
    {
        if (passed)
        {
            _passed++;
        }
        else
        {
            _failures.Add(label);
        }

        GD.Print($"  [{(passed ? "PASS" : "FAIL")}] {label}");
    }

    // 当前阶段的主操作意图，与 GameScreen 主按钮一致
    private static PlayerIntent IntentFor(ProjectedView view) => view.Round switch {
        NodeId.R0 => new Acknowledge(),
        _ => view.Phase switch {
            "System" => new Acknowledge(),
            "Communication" => new EndCommunication(),
            "SecretAction" => new LockActions([]),
            "RevealAndResolution" => new SkipPlayback(),
            "ExamAndRanking" => new DismissReport(),
            "Aftermath" => new ProceedToNextNode(),
            _ => throw new InvalidOperationException($"未知阶段 {view.Round}/{view.Phase}。"),
        },
    };

    private static T? FindDescendant<T>(Node node)
        where T : class
    {
        foreach (var child in node.GetChildren())
        {
            if (child is T match)
            {
                return match;
            }

            if (FindDescendant<T>(child) is { } nested)
            {
                return nested;
            }
        }

        return null;
    }
}
