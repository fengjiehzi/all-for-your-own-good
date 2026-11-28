using AFYG.GameCore.Authority;
using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Rng;
using AFYG.GameCore.State;

namespace AFYG.GameCore.TurnFlow;

/// <summary>一次阶段回调的上下文。</summary>
public sealed class TurnPhaseContext(AuthoritativeGameState state, IGameRng rng, GameConfig config, TurnPhase phase)
{
    /// <summary>权威状态。只有阶段处理器与权威端模块可以访问。</summary>
    public AuthoritativeGameState State { get; } = state;

    /// <summary>本回合的随机源。</summary>
    public IGameRng Rng { get; } = rng;

    /// <summary>配置表。</summary>
    public GameConfig Config { get; } = config;

    /// <summary>当前阶段。</summary>
    public TurnPhase Phase { get; } = phase;
}

/// <summary>
/// 单个回合阶段的处理器。状态机只负责「何时进入、何时结束」，
/// 阶段内具体做什么全部由实现类决定。
/// </summary>
public interface ITurnPhaseHandler
{
    /// <summary>本处理器负责的阶段。</summary>
    TurnPhase Phase { get; }

    /// <summary>阶段开始。</summary>
    void OnEntered(TurnPhaseContext context);

    /// <summary>阶段内的玩家意图：先校验，再作用。返回被拒绝时该玩家不会进入就绪态。</summary>
    IntentResult OnIntent(PlayerId player, PlayerIntent intent, TurnPhaseContext context);

    /// <summary>倒计时归零时的兜底。</summary>
    void OnTimeout(TurnPhaseContext context);

    /// <summary>阶段正常结束（全员就绪或超时之后）的结算。</summary>
    void OnCompleted(TurnPhaseContext context);
}

/// <summary>阶段处理器基类：默认什么都不做。</summary>
public abstract class TurnPhaseHandler(TurnPhase phase) : ITurnPhaseHandler
{
    /// <inheritdoc />
    public TurnPhase Phase { get; } = phase;

    /// <inheritdoc />
    public virtual void OnEntered(TurnPhaseContext context)
    {
    }

    /// <summary>阶段内的玩家意图。默认放行；实现类先校验再作用。</summary>
    public virtual IntentResult OnIntent(PlayerId player, PlayerIntent intent, TurnPhaseContext context) => IntentResult.Ok;

    /// <inheritdoc />
    public virtual void OnTimeout(TurnPhaseContext context)
    {
    }

    /// <inheritdoc />
    public virtual void OnCompleted(TurnPhaseContext context)
    {
    }
}
