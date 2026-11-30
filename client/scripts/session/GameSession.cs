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
/// 同一台设备上还持有其余席位的会话，只用于三视角样片的视角切换与本地托管；
/// 每次 <see cref="View"/> 仍是对应席位各自的裁剪视图，不会把任何真值混进本端。
/// </summary>
public sealed class GameSession
{
    private readonly LoopbackTransport _transport;

    private readonly Dictionary<PlayerId, IGameClientSession> _sessions = [];

    private readonly Dictionary<Role, IGameClientSession> _seatsByRole = [];

    private readonly HashSet<(NodeId Round, string Phase, PlayerId Player)> _autoReadyDone = [];

    private PlayerId _activePlayer;

    private long _lastRevision = -1;

    /// <summary>裁剪视图更新时触发（主线程）。进入 R13 或视图版本变化都会触发。</summary>
    public event Action<ProjectedView>? ViewChanged;

    /// <summary>当前主导席位的玩家编号。</summary>
    public PlayerId PlayerId => _activePlayer;

    /// <summary>当前主导席位的阵营；拿到第一个视图之前为 null。</summary>
    public Role? PlayerRole { get; private set; }

    /// <summary>当前主导席位的裁剪视图。</summary>
    public ProjectedView? View { get; private set; }

    /// <summary>空闲席位是否自动就绪。单人练习时让另外两个席位按默认方案推进，便于独自走完 6 阶段；AI 托管接入后替换。</summary>
    public bool IdleSeatsAutoReady { get; set; } = true;

    /// <summary>创建会话。</summary>
    /// <param name="transport">进程内传输。</param>
    /// <param name="player">初始主导席位。</param>
    /// <param name="allPlayers">全部席位，用于建立本地席位会话与托管。</param>
    public GameSession(LoopbackTransport transport, PlayerId player, IReadOnlyList<PlayerId> allPlayers)
    {
        _transport = transport;
        _activePlayer = player;
        foreach (var seat in allPlayers)
        {
            _sessions[seat] = transport.CreateSession(seat);
        }

        EnsureSeatRoles();
        RefreshView();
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
        var result = _sessions[_activePlayer].Submit(intent);
        RefreshView();
        return result;
    }

    /// <summary>以指定席位提交意图（单人剧情托管 / 同机复盘用），不会改变本端主导席位。</summary>
    public IntentResult SubmitAs(Role role, PlayerIntent intent)
    {
        EnsureSeatRoles();
        if (!_seatsByRole.TryGetValue(role, out var session))
        {
            throw new InvalidOperationException($"当前对局没有 {role} 席位。");
        }

        var result = session.Submit(intent);
        RefreshView();
        return result;
    }

    /// <summary>读取某阵营席位的裁剪视图（三视角样片的零泄露审计用）。</summary>
    public ProjectedView? ViewFor(Role role)
    {
        EnsureSeatRoles();
        return _seatsByRole.TryGetValue(role, out var session) ? session.View : null;
    }

    /// <summary>真相时间轴；未解锁时为 null。</summary>
    public IReadOnlyList<TruthSnapshot>? TryGetTruthTimeline() => _sessions[_activePlayer].TryGetTruthTimeline();

    private void RefreshView()
    {
        var view = _sessions[_activePlayer].View;
        if (view is null || view.Revision == _lastRevision)
        {
            return;
        }

        _lastRevision = view.Revision;
        View = view;
        PlayerRole = RoleOf(view);
        ViewChanged?.Invoke(view);
    }

    // 席位与阵营的映射以各自裁剪视图的类型为准：视图类型本身即协议里的 role 字段
    private void EnsureSeatRoles()
    {
        if (_seatsByRole.Count == _sessions.Count)
        {
            return;
        }

        foreach (var session in _sessions.Values)
        {
            if (session.View is { } view && RoleOf(view) is { } role)
            {
                _seatsByRole.TryAdd(role, session);
            }
        }
    }

    private static Role? RoleOf(ProjectedView? view) => view switch {
        ParentView => Role.Parent,
        ChildView => Role.Child,
        TeacherView => Role.Teacher,
        _ => null,
    };

    // 为空闲席位提交「就绪」意图，每个（节点, 阶段, 席位）只提交一次
    private void AutoReadyIdleSeats()
    {
        if (!IdleSeatsAutoReady || View is null)
        {
            return;
        }

        var round = View.Round;
        var phase = View.Phase;

        foreach (var (player, session) in _sessions)
        {
            if (player == _activePlayer)
            {
                continue;
            }

            var key = (round, phase, player);
            if (_autoReadyDone.Contains(key) || session.View is not { } seatView)
            {
                continue;
            }

            if (ReadyIntentFor(seatView) is not { } intent)
            {
                continue;
            }

            _autoReadyDone.Add(key);
            _ = session.Submit(intent);
        }
    }

    private static PlayerIntent? ReadyIntentFor(ProjectedView view) => view.Round switch {
        NodeId.R0 => new Acknowledge(),
        NodeId.R13 => null,
        _ => view.Phase switch {
            "System" => new Acknowledge(),
            "Communication" => new EndCommunication(),
            "SecretAction" => DefaultSecretActionFor(view),
            "RevealAndResolution" => new SkipPlayback(),
            "ExamAndRanking" => new DismissReport(),
            "Aftermath" => new ProceedToNextNode(),
            _ => null,
        },
    };

    private static LockActions DefaultSecretActionFor(ProjectedView view) => view switch {
        ParentView parent when parent.SelfState.FundK < 5 => new LockActions([new ActionSlotEntry("ACT-P11", CardPlacement.Open, 1)]),
        ParentView => new LockActions([new ActionSlotEntry("ACT-P04", CardPlacement.Open, 1)]),
        ChildView => new LockActions([new ActionSlotEntry("ACT-C10", CardPlacement.Open, 1)]),
        TeacherView => new LockActions([new ActionSlotEntry("ACT-T01", CardPlacement.Open, 1)]),
        _ => new LockActions([]),
    };
}
