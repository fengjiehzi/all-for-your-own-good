using AFYG.GameCore.Actions;
using AFYG.GameCore.Authority;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Projection;
using AFYG.GameCore.State;

namespace AFYG.Client.Session;

/// <summary>
/// 客户端会话。表现层能接触到的只有这里：<c>View</c>（裁剪视图）与 <c>Submit</c>（提交意图）。
/// 它不持有权威对象，拿不到任何真值。
/// 骨架阶段走进程内传输（本地房主，docs/08 Mode A）；接入 Steam P2P 或官方中继时只需替换传输层。
/// </summary>
public sealed class GameSession
{
    private readonly LoopbackTransport _transport;

    private readonly IGameClientSession _session;

    private readonly IReadOnlyList<IGameClientSession> _idleSeats;

    private long _lastRevision = -1;

    private NodeId _autoReadyNode = NodeId.R0;

    private string? _autoReadyPhase;

    /// <summary>裁剪视图更新时触发（主线程）。进入 R13 或视图版本变化都会触发。</summary>
    public event Action<ProjectedView>? ViewChanged;

    /// <summary>本玩家编号。</summary>
    public PlayerId PlayerId => _session.PlayerId;

    /// <summary>本玩家阵营；拿到第一个视图之前为 null。</summary>
    public Role? PlayerRole { get; private set; }

    /// <summary>最近一次裁剪视图。</summary>
    public ProjectedView? View { get; private set; }

    /// <summary>空闲席位是否自动就绪。单人练习时让另外两个席位按默认方案推进，便于独自走完 6 阶段；AI 托管接入后替换。</summary>
    public bool IdleSeatsAutoReady { get; set; } = true;

    /// <summary>创建会话。</summary>
    /// <param name="transport">进程内传输。</param>
    /// <param name="player">本玩家的席位。</param>
    /// <param name="allPlayers">全部席位，用于为其余席位建立空闲会话。</param>
    public GameSession(LoopbackTransport transport, PlayerId player, IReadOnlyList<PlayerId> allPlayers)
    {
        _transport = transport;
        _session = transport.CreateSession(player);
        _idleSeats = [.. allPlayers.Where(seat => seat != player).Select(transport.CreateSession)];
    }

    /// <summary>每帧推进权威时钟并刷新视图。</summary>
    public void Tick(double deltaSeconds)
    {
        _transport.Advance(TimeSpan.FromSeconds(deltaSeconds));
        RefreshView();
        AutoReadyIdleSeats();
    }

    /// <summary>提交意图并刷新视图。</summary>
    public IntentResult Submit(PlayerIntent intent)
    {
        var result = _session.Submit(intent);
        RefreshView();
        return result;
    }

    /// <summary>真相时间轴；未解锁时为 null。</summary>
    public IReadOnlyList<TruthSnapshot>? TryGetTruthTimeline() => _session.TryGetTruthTimeline();

    private void RefreshView()
    {
        var view = _session.View;
        if (view is null || view.Revision == _lastRevision)
        {
            return;
        }

        _lastRevision = view.Revision;
        View = view;
        PlayerRole = view switch {
            ParentView => Role.Parent,
            ChildView => Role.Child,
            _ => Role.Teacher,
        };
        ViewChanged?.Invoke(view);
    }

    // 为空闲席位提交「就绪」意图，每个（节点, 阶段）只提交一次
    private void AutoReadyIdleSeats()
    {
        if (!IdleSeatsAutoReady || View is null)
        {
            return;
        }

        var phase = View.Phase;
        if (View.Round == _autoReadyNode && phase == _autoReadyPhase)
        {
            return;
        }

        PlayerIntent? intent = View.Round switch {
            NodeId.R0 => new Acknowledge(),
            NodeId.R13 => null,
            _ => phase switch {
                "System" => new Acknowledge(),
                "Communication" => new EndCommunication(),
                "SecretAction" => new LockActions([]),
                "RevealAndResolution" => new SkipPlayback(),
                "ExamAndRanking" => new DismissReport(),
                "Aftermath" => new ProceedToNextNode(),
                _ => null,
            },
        };

        _autoReadyNode = View.Round;
        _autoReadyPhase = phase;

        if (intent is null)
        {
            return;
        }

        foreach (var seat in _idleSeats)
        {
            _ = seat.Submit(intent);
        }
    }
}
