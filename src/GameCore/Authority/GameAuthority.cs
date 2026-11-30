using AFYG.GameCore.Actions;
using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Endings;
using AFYG.GameCore.Projection;
using AFYG.GameCore.Rng;
using AFYG.GameCore.State;
using AFYG.GameCore.TurnFlow;
using AFYG.GameCore.TurnFlow.Phases;

namespace AFYG.GameCore.Authority;

/// <summary>
/// 权威端统一接口（docs/08 §1.2 的 IGameAuthority）。所有逻辑计算、随机种子与状态裁剪都收口在这里：
/// 本地测试、Steam 好友 P2P 房主、官方匹配服三端复用同一套实现。
/// </summary>
public interface IGameAuthority
{
    /// <summary>对局编号。</summary>
    MatchId Id { get; }

    /// <summary>完整真值。只有权威端模块可以访问，客户端永不接触。</summary>
    AuthoritativeGameState State { get; }

    /// <summary>全部玩家。</summary>
    IReadOnlyList<PlayerId> Players { get; }

    /// <summary>开始对局，进入 R0。建卡参数在构造时已经给定。</summary>
    void Start();

    /// <summary>受理一名玩家的意图。</summary>
    IntentResult Submit(PlayerId player, PlayerIntent intent);

    /// <summary>推进权威时钟。宿主循环按固定节拍调用，模拟器可以快进。</summary>
    void Advance(TimeSpan delta);

    /// <summary>为玩家生成裁剪视图。真值离开权威端的唯一出口。</summary>
    ProjectedView ProjectFor(PlayerId player);

    /// <summary>
    /// 真相时间轴。只有状态机跃迁到 R13_Epilogue_Review 且结局已定型后才返回内容，此前恒为 null。
    /// </summary>
    IReadOnlyList<TruthSnapshot>? TryGetTruthTimeline();
}

/// <summary>权威端默认实现。</summary>
public sealed class GameAuthority : IGameAuthority
{
    private readonly AuthoritativeGameState _state;
    private readonly TurnStateMachine _machine;
    private readonly StateProjection _projection;
    private readonly IEpilogueResolver _resolver = new EndingResolver();
    private bool _started;

    /// <summary>按建卡参数创建一局。</summary>
    /// <param name="setup">模式、种子与原型选择。</param>
    /// <param name="config">配置表；为 null 时读取编入程序集的 <c>data/</c>。</param>
    public GameAuthority(MatchSetup setup, GameConfig? config = null)
    {
        config ??= GameConfig.LoadDefault();
        _state = AuthoritativeGameState.CreateNew(setup, config);
        _machine = new TurnStateMachine(_state, SeededRng.Create(_state.Seed, "turn"), config, TurnPhaseHandlers.CreateDefault());
        _projection = new StateProjection(_state, new FilterEngine());
        Players = [.. _state.Players.Keys];
    }

    /// <inheritdoc />
    public MatchId Id => _state.MatchId;

    /// <inheritdoc />
    public AuthoritativeGameState State => _state;

    /// <inheritdoc />
    public IReadOnlyList<PlayerId> Players { get; }

    /// <inheritdoc />
    public void Start()
    {
        if (_started)
        {
            throw new InvalidOperationException("对局已经开始。");
        }

        _started = true;
        _state.Touch();
    }

    /// <inheritdoc />
    public IntentResult Submit(PlayerId player, PlayerIntent intent)
    {
        ArgumentNullException.ThrowIfNull(intent);

        if (!_started)
        {
            return IntentResult.Reject("对局尚未开始。");
        }

        return _state.Node switch {
            NodeId.R0 => SubmitInPrologue(player, intent),
            NodeId.R13 => EpilogueFlow.Submit(_state, _resolver, player, intent),
            _ => _machine.Submit(player, intent),
        };
    }

    /// <inheritdoc />
    public void Advance(TimeSpan delta)
    {
        if (!_started)
        {
            return;
        }

        if (_state.Node == NodeId.R13)
        {
            EpilogueFlow.Advance(_state, _resolver, delta);
            return;
        }

        if (_state.Node.RunsTurnPhases())
        {
            _machine.Advance(delta);
        }
    }

    /// <inheritdoc />
    public ProjectedView ProjectFor(PlayerId player) => _projection.ProjectFor(player);

    /// <inheritdoc />
    public IReadOnlyList<TruthSnapshot>? TryGetTruthTimeline() => _state.IsTruthTimelineUnlocked ? _state.TruthTimeline : null;

    /// <summary>
    /// 本地样片 / 调试入口：跳过前置节点，直接进入指定回合的第 1 阶段。
    /// 只允许 R1–R12；被跳过的节点不会补写真相快照，因此 R13 复盘里也不会出现它们。
    /// </summary>
    /// <param name="node">目标节点。</param>
    public void JumpTo(NodeId node)
    {
        if (!_started)
        {
            throw new InvalidOperationException("对局尚未开始。");
        }

        if (!node.RunsTurnPhases())
        {
            throw new ArgumentOutOfRangeException(nameof(node), node, "只能跳到 R1–R12 的回合节点。");
        }

        _state.ClearReady();
        _state.ClearSecretPlans();
        _machine.BeginRound(node);
    }

    // R0 建卡：三方都点「已阅」即进入 R1 第 1 阶段。建卡阶段的交互式选原型流程尚未实现，原型取自建卡参数。
    private IntentResult SubmitInPrologue(PlayerId player, PlayerIntent intent)
    {
        if (intent is not Acknowledge)
        {
            return IntentResult.Reject($"R0 建卡阶段只接受已阅，收到 {intent.GetType().Name}。");
        }

        if (_state.FindPlayer(player) is null)
        {
            return IntentResult.Reject($"对局中不存在玩家 {player}。");
        }

        if (_state.ReadyPlayers.Contains(player))
        {
            return IntentResult.Reject($"玩家 {player} 已就绪。");
        }

        _state.MarkReady(player, isReady: true);
        if (_state.ReadyPlayers.Count == _state.Players.Count)
        {
            _state.ClearReady();
            _machine.BeginRound(NodeId.R1);
        }

        return IntentResult.Ok;
    }
}
