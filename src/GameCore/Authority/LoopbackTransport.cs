using AFYG.GameCore.Contracts;
using AFYG.GameCore.Projection;
using AFYG.GameCore.State;

namespace AFYG.GameCore.Authority;

/// <summary>
/// 客户端会话：客户端能接触到的全部能力。提交意图、读取裁剪视图。
/// 它拿不到 <see cref="IGameAuthority"/>，因此也就拿不到任何真值。
/// </summary>
public interface IGameClientSession
{
    /// <summary>本会话对应的玩家。</summary>
    PlayerId PlayerId { get; }

    /// <summary>最近一次裁剪视图；对局尚未产出任何视图时为 null。</summary>
    ProjectedView? View { get; }

    /// <summary>提交意图。</summary>
    IntentResult Submit(PlayerIntent intent);

    /// <summary>真相时间轴；未解锁时为 null。</summary>
    IReadOnlyList<TruthSnapshot>? TryGetTruthTimeline();

    /// <summary>
    /// 推进时钟。进程内传输会把它转交给权威端；
    /// 远程传输（Steam P2P、官方中继）由对端推进，这里必须是空操作。
    /// </summary>
    void Advance(TimeSpan delta);
}

/// <summary>
/// 进程内传输：本地测试、命令行模拟、Mode A 房主共用。
///
/// TODO（docs/08 §1.2）：房主模式下权威逻辑应隔离于独立线程，且房主自己的视图也必须走裁剪流水线。
/// 本实现是同步调用，只靠类型边界隔离；线程隔离在接入 Steam 传输时一并完成。
/// </summary>
public sealed class LoopbackTransport(IGameAuthority authority)
{
    /// <summary>开始对局。</summary>
    public void Start() => authority.Start();

    /// <summary>为一名玩家建立会话。玩家不存在时抛出异常。</summary>
    public IGameClientSession CreateSession(PlayerId player)
    {
        if (authority.State.FindPlayer(player) is null)
        {
            throw new InvalidOperationException($"对局中不存在玩家 {player}。");
        }

        return new Session(authority, player);
    }

    /// <summary>推进权威时钟。</summary>
    public void Advance(TimeSpan delta) => authority.Advance(delta);

    private sealed class Session(IGameAuthority authority, PlayerId player) : IGameClientSession
    {
        public PlayerId PlayerId => player;

        public ProjectedView? View => authority.State.Revision > 0 ? authority.ProjectFor(player) : null;

        public IntentResult Submit(PlayerIntent intent) => authority.Submit(player, intent);

        public IReadOnlyList<TruthSnapshot>? TryGetTruthTimeline() => authority.TryGetTruthTimeline();

        public void Advance(TimeSpan delta) => authority.Advance(delta);
    }
}
