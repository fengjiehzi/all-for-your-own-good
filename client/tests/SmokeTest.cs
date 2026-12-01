using AFYG.Client.App;
using AFYG.Client.Art;
using AFYG.Client.Drama;
using AFYG.Client.Game;
using AFYG.Client.Screens;
using AFYG.Client.Session;
using AFYG.Client.Ui;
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

        // 转场由窗口渲染验证；headless 下先关闭，保证路由断言按帧生效
        AppHost.Instance.Router.TransitionsEnabled = false;
        Check(
            AppHost.Instance.Transition is not null && !AppHost.Instance.Transition.Visible,
            "转场 · 全局页面转场层就绪且默认隐藏");

        await GoToAsync(Route.Boot, typeof(BootScreen));
        await GoToAsync(Route.MainMenu, typeof(MainMenuScreen));
        await GoToAsync(Route.DramaPrototype, typeof(DramaStageScreen));
        await VerifyModalDialogAsync();
        await GoToAsync(Route.Settings, typeof(SettingsScreen));
        await GoToAsync(Route.Lobby, typeof(LobbyScreen));
        await GoToAsync(Route.ArtGallery, typeof(ArtGalleryScreen));

        VerifyArtAssets();
        VerifyDramaScriptAllRoles();
        VerifyCountdownPolicy();
        VerifyCountdownWidget();

        foreach (var role in new[] { Role.Parent, Role.Child, Role.Teacher })
        {
            await PlayLocalMatchAsync(role);
        }

        await VerifyR4StageSampleAsync();
        await VerifyScreenTransitionAsync();
    }

    // 全局页面转场：路由切换时自动播放，换场完成后自动隐藏
    private async Task VerifyScreenTransitionAsync()
    {
        var router = AppHost.Instance.Router;
        var transition = AppHost.Instance.Transition;
        router.TransitionsEnabled = true;
        router.GoTo(Route.MainMenu);
        Check(transition.IsPlaying && transition.Visible, "转场 · 路由切换时自动播放");
        Check(router.Current == Route.MainMenu, "转场 · 目标路由立即生效");

        await ToSignal(GetTree().CreateTimer(1.2), SceneTreeTimer.SignalName.Timeout);
        Check(!transition.IsPlaying && !transition.Visible, "转场 · 播完自动隐藏");
        Check(GetTree().CurrentScene is MainMenuScreen, "转场 · 换场完成并落在目标场景");
        router.TransitionsEnabled = false;
    }

    // 统一弹窗组件：层级、打开动画、操作按钮逻辑与关闭信号
    private async Task VerifyModalDialogAsync()
    {
        var scene = GetTree().CurrentScene!;
        var mounted = FindDescendant<ModalDialog>(scene);
        Check(mounted is not null, "统一弹窗 · 情景剧舞台已挂载模态弹窗");
        if (mounted is null)
        {
            return;
        }

        Check(!mounted.IsOpen, "统一弹窗 · 默认关闭");
        var mountedLayer = mounted.GetParent() as CanvasLayer;
        var distortion = FindDescendant<DistortionOverlay>(scene);
        Check(mountedLayer is not null, "统一弹窗 · 挂载在独立 CanvasLayer");
        Check(
            mountedLayer is not null && distortion is not null && mountedLayer.Layer > distortion.Layer,
            "统一弹窗 · 层级高于视觉异化叠加层");

        // 行为测试使用独立实例，避免干扰当前舞台
        var layer = new CanvasLayer { Name = "ModalDialogTestLayer", Layer = 130 };
        AddChild(layer);
        var dialog = new ModalDialog();
        layer.AddChild(dialog);

        var closedCount = 0;
        dialog.Closed += () => closedCount++;

        // 动画：打开时从透明 / 缩放态过渡到完整显示
        dialog.Open(
            "动画测试",
            "打开动画应淡入并回到原始缩放。",
            body => body.AddChild(UiKit.Body("正文")),
            [new DialogAction("确认", static () => { })],
            animate: true);
        Check(dialog.IsOpen, "统一弹窗 · 可正常打开");
        var card = FindDescendant<PanelContainer>(dialog);
        Check(dialog.Modulate.A < 0.05f, "统一弹窗 · 打开动画从透明开始");
        Check(card is not null && card.Scale.X < 0.99f, "统一弹窗 · 打开动画从缩放态开始");
        await ToSignal(GetTree().CreateTimer(0.35), SceneTreeTimer.SignalName.Timeout);
        Check(dialog.Modulate.A > 0.99f, "统一弹窗 · 打开动画完成淡入");
        Check(
            card is not null && card.Scale.DistanceTo(Vector2.One) < 0.02f,
            "统一弹窗 · 打开动画完成缩放");

        // 按钮：点击后先关闭弹窗，再执行回调
        var confirmed = false;
        var closedBeforeAction = false;
        dialog.Open(
            "按钮测试",
            string.Empty,
            body => body.AddChild(UiKit.Body("正文")),
            [
                new DialogAction("确认", () =>
                {
                    confirmed = true;
                    closedBeforeAction = !dialog.IsOpen;
                }),
                new DialogAction("取消", static () => { }),
            ],
            animate: false);
        await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);

        var confirmButton = FindButton(dialog, "确认");
        Check(confirmButton is not null, "统一弹窗 · 操作按钮已生成");
        Check(
            confirmButton is not null && confirmButton.Size.Y >= UiKit.ButtonMinHeight - 0.5f,
            "统一弹窗 · 操作按钮点击热区达标");
        confirmButton?.EmitSignal(BaseButton.SignalName.Pressed);
        Check(confirmed, "统一弹窗 · 按钮回调被执行");
        Check(closedBeforeAction, "统一弹窗 · 按钮回调前弹窗已关闭");
        Check(!dialog.IsOpen, "统一弹窗 · 按钮点击后弹窗关闭");

        var closedAfterAction = closedCount;
        Check(closedAfterAction >= 1, "统一弹窗 · 关闭信号已触发");
        dialog.Close();
        Check(closedCount == closedAfterAction, "统一弹窗 · 重复关闭不重复触发信号");

        // 无动画打开：截图或自动化场景下立即处于完整可见状态
        dialog.Open("瞬时打开", string.Empty, null, [], animate: false);
        Check(dialog.Visible && dialog.Modulate.A > 0.99f, "统一弹窗 · 无动画打开立即可见");
        dialog.Close();

        dialog.QueueFree();
        layer.QueueFree();
    }

    // 场景化倒计时策略：只在限时抉择的关键场景启用
    private void VerifyCountdownPolicy()
    {
        Check(
            CountdownPolicy.TryGetDuration(new ChildView { Round = NodeId.R4, Phase = "Communication" }, out var r4)
            && Math.Abs(r4 - 120) < 0.001,
            "倒计时策略 · R4 家长会沟通阶段启用 120s");
        Check(
            !CountdownPolicy.TryGetDuration(new ChildView { Round = NodeId.R4, Phase = "System" }, out _),
            "倒计时策略 · R4 普通阶段默认隐藏");
        Check(
            CountdownPolicy.TryGetDuration(new ChildView { Round = NodeId.R10, Phase = "System" }, out var branch)
            && Math.Abs(branch - 30) < 0.001,
            "倒计时策略 · R10 一模关键盲选启用 30s");
        Check(
            !CountdownPolicy.TryGetDuration(new ChildView { Round = NodeId.R5, Phase = "Communication" }, out _),
            "倒计时策略 · 常规沟通阶段默认隐藏");
        Check(
            CountdownPolicy.TryGetDuration(new ChildView { Round = NodeId.R13, Phase = "VolunteerLockIn" }, out var volunteer)
            && Math.Abs(volunteer - 60) < 0.001,
            "倒计时策略 · R13 志愿锁死博弈启用 60s");
    }

    // 倒计时组件：时长配置、归零回调与手动停止接口
    private void VerifyCountdownWidget()
    {
        var widget = new CountdownWidget();
        AddChild(widget);
        var fired = 0;
        widget.Configure(1.0, () => fired++);
        widget.StartCountdown(0.05);
        widget._Process(0.1);
        Check(
            fired == 1 && !widget.IsRunning && Math.Abs(widget.RemainingSeconds) < 0.001,
            "倒计时组件 · 归零时触发一次结束回调");
        Check(Math.Abs(widget.DurationSeconds - 1.0) < 0.001, "倒计时组件 · 时长配置保留");
        widget.Stop();
        Check(!widget.Visible, "倒计时组件 · Stop 后隐藏并停止");
        widget.QueueFree();
    }

    // 方案 B 冒烟：R4 三视角舞台用真实裁剪视图演出，选择提交为真实 Intent
    private async Task VerifyR4StageSampleAsync()
    {
        var session = AppHost.Instance.StartR4Sample(Role.Child);
        Check(session.View is { Round: NodeId.R4, Phase: "System" }, $"R4 样片 · 真实推进到 R4 阶段 1（{session.View?.Round}/{session.View?.Phase}）");

        await GoToAsync(Route.StoryStage, typeof(StoryStageScreen));
        var screen = GetTree().CurrentScene!;
        Check(FindDescendant<StageCanvas>(screen) is not null, "R4 样片 · 生活场景舞台就绪");
        Check(FindDescendant<CharacterActor>(screen) is not null, "R4 样片 · 人物立绘嵌在场景中");
        Check(FindDescendant<DistortionOverlay>(screen) is not null, "R4 样片 · 视觉异化叠加层就绪");

        var stageScreen = (StoryStageScreen)screen;
        var countdown = FindDescendant<CountdownWidget>(screen);
        Check(countdown is not null, "R4 样片 · 舞台顶栏挂载倒计时组件");
        Check(countdown is { Visible: false }, "R4 样片 · 阶段 1 倒计时默认隐藏");
        stageScreen.SwitchPerspective(Role.Parent);
        Check(stageScreen.ViewRole == Role.Parent && session.ViewFor(Role.Parent) is ParentView, "R4 样片 · 切到家长视角仍是家长裁剪视图");
        Check(session.PlayerRole == Role.Child, "R4 样片 · 观看视角不改变玩家席位");
        stageScreen.SwitchPerspective(Role.Child);
        Check(stageScreen.ViewRole == Role.Child && session.View is ChildView, "R4 样片 · 切回孩子视角");

        Check(session.Submit(new ChooseEventOption("R4", "B")).IsAccepted, "R4 样片 · 事件分支提交为真实 Intent");
        Check(session.Submit(new Acknowledge()).IsAccepted, "R4 样片 · 已阅提交为真实 Intent");
        session.Tick(StepSeconds);
        Check(session.View?.Phase == "Communication", "R4 样片 · 进入阶段 2 沟通");
        Check(countdown is { Visible: true, IsRunning: true }, "R4 样片 · 阶段 2 沟通倒计时自动启用");

        Check(session.Submit(new PlayScriptCard("CARD_DEF_01", Channel.TrackA, ["嗯，知道了。"])).IsAccepted, "R4 样片 · 话术卡提交为真实 Intent");
        Check(session.Submit(new EndCommunication()).IsAccepted, "R4 样片 · 结束沟通提交为真实 Intent");
        session.Tick(StepSeconds);
        Check(session.View?.Phase == "SecretAction", "R4 样片 · 进入阶段 3 暗置");
        Check(countdown is { Visible: false }, "R4 样片 · 阶段 3 倒计时自动隐藏");

        Check(session.Submit(new LockActions([new ActionSlotEntry("ACT-C10", CardPlacement.Open, 1)])).IsAccepted, "R4 样片 · 暗置行动牌提交为真实 Intent");
        session.Tick(StepSeconds);
        Check(session.View?.Phase == "RevealAndResolution", "R4 样片 · 进入阶段 4 翻牌");

        Check(session.Submit(new SkipPlayback()).IsAccepted, "R4 样片 · 跳过演示提交为真实 Intent");
        session.Tick(StepSeconds);
        Check(session.View?.Phase == "ExamAndRanking", "R4 样片 · 进入阶段 5 大考");
        Check(session.Submit(new DismissReport()).IsAccepted, "R4 样片 · 收起成绩单提交为真实 Intent");
        session.Tick(StepSeconds);
        Check(session.View?.Phase == "Aftermath", "R4 样片 · 进入阶段 6 余韵");
        Check(session.Submit(new ProceedToNextNode()).IsAccepted, "R4 样片 · 进入下一节点提交为真实 Intent");
        session.Tick(StepSeconds);
        Check(session.View?.Round == NodeId.R5, "R4 样片 · 演完 R4 后权威端进入 R5");

        var leaks = 0;
        foreach (var role in new[] { Role.Parent, Role.Child, Role.Teacher })
        {
            var view = session.ViewFor(role);
            Check(view is not null, $"R4 样片 · {role} 裁剪视图可读");
            if (view is not null)
            {
                leaks += ProjectionAudit.FindForbiddenFieldLeaks(view).Count;
            }
        }

        Check(leaks == 0, "R4 样片 · 三视角裁剪视图零泄露");

        await VerifyStoryModeAsync();
    }

    // 单人剧情模式冒烟：R1 → R13，两席由 StoryCompanion 真实托管，R13 解锁真相复盘
    private async Task VerifyStoryModeAsync()
    {
        var session = AppHost.Instance.StartStory(Role.Child);
        Check(session.View is { Round: NodeId.R1, Phase: "System" }, $"剧情模式 · 从 R1 阶段 1 开始（{session.View?.Round}/{session.View?.Phase}）");
        Check(!session.IdleSeatsAutoReady, "剧情模式 · 关闭自动就绪，改由剧情托管驱动两席");

        await GoToAsync(Route.StoryStage, typeof(StoryStageScreen));
        var screen = (StoryStageScreen)GetTree().CurrentScene!;
        Check(screen.ViewRole == Role.Child, "剧情模式 · 默认观看玩家席位");
        screen.SwitchPerspective(Role.Teacher);
        Check(screen.ViewRole == Role.Teacher && session.ViewFor(Role.Teacher) is TeacherView, "剧情模式 · 可只读观看老师视角");
        screen.SwitchPerspective(Role.Child);

        var companion = new StoryCompanion(GameConfig.LoadDefault());
        var guard = 0;
        while (session.View is { } view && view.Round != NodeId.R13 && guard++ < 600)
        {
            if (!view.IsReady)
            {
                foreach (var beat in companion.Plan(Role.Child, view))
                {
                    _ = session.Submit(beat.Intent);
                }
            }

            session.Tick(StepSeconds);
        }

        Check(session.View?.Round == NodeId.R13, $"剧情模式 · R1 → R13 全流程（{session.View?.Round}）");

        var epilogueGuard = 0;
        while (session.TryGetTruthTimeline() is null && epilogueGuard++ < 40)
        {
            session.Tick(30);
        }

        Check(session.TryGetTruthTimeline() is { Count: >= 12 }, "剧情模式 · R13 终章结算后真相时间轴解锁");

        var leaks = 0;
        foreach (var role in new[] { Role.Parent, Role.Child, Role.Teacher })
        {
            var view = session.ViewFor(role);
            Check(view is not null, $"剧情模式 · {role} 裁剪视图可读");
            if (view is not null)
            {
                leaks += ProjectionAudit.FindForbiddenFieldLeaks(view).Count;
            }
        }

        Check(leaks == 0, "剧情模式 · 三视角裁剪视图零泄露");
    }

    // 美术接入验收：清单中的 574 张 PNG 全部存在，并抽样加载每个类别
    private void VerifyArtAssets()
    {
        Check(ArtManifest.All.Count == 574, $"美术素材 · 清单收录 574 张 PNG（实际 {ArtManifest.All.Count}）");
        var missing = ArtManifest.All.Where(path => !ArtCatalog.Has(path)).ToList();
        Check(missing.Count == 0, $"美术素材 · 全部 PNG 可被 Godot 解析（缺失 {missing.Count}）");
        if (missing.Count > 0)
        {
            _failures.Add($"缺失素材：{string.Join(", ", missing.Take(10))}");
        }

        Check(ArtCatalog.Character(ActorId.Child, NodeId.R1, ActorMood.Calm) is not null, "美术素材 · 角色立绘可加载");
        Check(ArtCatalog.Motion(ActorId.Child, NodeId.R1, "blink") is not null, "美术素材 · 眨眼叠层可加载");
        Check(ArtCatalog.Portrait(ActorId.Child, NodeId.R13) is not null, "美术素材 · 角色胸像可加载");
        Check(ArtCatalog.Scene("classroom_dusk") is not null, "美术素材 · 场景背景可加载");
        Check(ArtCatalog.Prop("report_card") is not null, "美术素材 · 道具可加载");
        Check(ArtCatalog.ActionCard("ACT-C01") is not null, "美术素材 · 行动牌可加载");
        Check(ArtCatalog.ScriptCard("CARD_ATK_01") is not null, "美术素材 · 话术卡可加载");
        Check(ArtCatalog.CardTemplate("script_ATK_base") is not null, "美术素材 · 卡牌底版可加载");
        Check(ArtCatalog.Event("R4") is not null && ArtCatalog.Event("EVT-24") is not null, "美术素材 · 回合与随机事件插画可加载");
        Check(ArtCatalog.Ending(EndingId.END_1) is not null && ArtCatalog.Echo(Role.Child, 1) is not null, "美术素材 · 结局与回响卡可加载");
        Check(ArtCatalog.ChapterTitle(NodeId.R4) is not null, "美术素材 · 章节标题可加载");
        Check(ArtCatalog.Panel("dialogue_normal") is not null && ArtCatalog.Icon("stat_san") is not null, "美术素材 · UI 面板与图标可加载");
        Check(ArtCatalog.RankBadge("S") is not null && ArtCatalog.Sticker("warm") is not null, "美术素材 · 徽章与贴纸可加载");
        Check(ArtCatalog.Vfx("redpen_01") is not null && ArtCatalog.Transition("page_turn", 11) is not null, "美术素材 · VFX 与转场帧可加载");
    }

    private void VerifyDramaScriptAllRoles()
    {
        var engine = new DramaSimEngine();
        foreach (var role in new[] { Role.Child, Role.Parent, Role.Teacher })
        {
            engine.StartRole(role);
            int guard = 0;
            while (!engine.CurrentBeat.IsEndingSummary && guard < 30)
            {
                if (engine.CurrentBeat.Choices is { Count: > 0 })
                {
                    Check(engine.SelectChoice(0), $"{role} · 情景剧选项推进");
                }
                else
                {
                    Check(engine.Advance(), $"{role} · 情景剧对白推进");
                }

                guard++;
            }

            Check(engine.CurrentBeat.IsEndingSummary, $"{role} · 情景剧顺利抵达幕末余韵");
            Check(engine.VisualStage is >= 0 and <= 3, $"{role} · 情景剧单端视觉异化等级合法 ({engine.VisualStage})");
            Check(engine.ReplayLogs.Count > 0, $"{role} · 情景剧生成真相对照记录 ({engine.ReplayLogs.Count} 条)");
            Check(!string.IsNullOrEmpty(engine.GetEpilogueTruthSummary()), $"{role} · 幕末真相对照解锁成功");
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
        var countdown = FindDescendant<CountdownWidget>(screen);
        Check(countdown is not null, $"{role} · 对局顶栏挂载倒计时组件");
        Check(countdown is { Visible: false }, $"{role} · R0 普通阶段倒计时默认隐藏");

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
            "SecretAction" => view switch {
                ParentView parent when parent.SelfState.FundK < 5 => new LockActions([new ActionSlotEntry("ACT-P11", CardPlacement.Open, 1)]),
                ParentView => new LockActions([new ActionSlotEntry("ACT-P04", CardPlacement.Open, 1)]),
                ChildView => new LockActions([new ActionSlotEntry("ACT-C10", CardPlacement.Open, 1)]),
                TeacherView => new LockActions([new ActionSlotEntry("ACT-T01", CardPlacement.Open, 1)]),
                _ => new LockActions([]),
            },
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

    private static Button? FindButton(Node node, string text)
    {
        foreach (var child in node.GetChildren())
        {
            if (child is Button button && button.Text == text)
            {
                return button;
            }

            if (FindButton(child, text) is { } nested)
            {
                return nested;
            }
        }

        return null;
    }
}
