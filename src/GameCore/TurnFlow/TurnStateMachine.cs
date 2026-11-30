using AFYG.GameCore.Authority;
using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Numerics;
using AFYG.GameCore.Rng;
using AFYG.GameCore.State;

namespace AFYG.GameCore.TurnFlow;

/// <summary>
/// R0–R13 与单回合 6 阶段的状态机（docs/01 §1、§3）。
/// 只负责流转：阶段时限、全员就绪、超时兜底、SAN = 0 熔断。
/// 阶段内做什么由 <see cref="ITurnPhaseHandler"/> 的实现决定。
/// </summary>
public sealed class TurnStateMachine
{
    /// <summary>R13 成绩放榜演出的最短停留时长（秒）。</summary>
    private const int ScoreRevealSeconds = 10;

    private readonly AuthoritativeGameState _state;
    private readonly IGameRng _rng;
    private readonly GameConfig _config;
    private readonly IReadOnlyDictionary<TurnPhase, ITurnPhaseHandler> _handlers;

    /// <summary>创建状态机。每个阶段恰好一个处理器，缺失即拒绝启动。</summary>
    public TurnStateMachine(AuthoritativeGameState state, IGameRng rng, GameConfig config, IEnumerable<ITurnPhaseHandler> handlers)
    {
        _state = state;
        _rng = rng;
        _config = config;
        _handlers = handlers.ToDictionary(static handler => handler.Phase);

        foreach (var phase in Enum.GetValues<TurnPhase>())
        {
            if (!_handlers.ContainsKey(phase))
            {
                throw new ArgumentException($"缺少阶段 {phase} 的处理器。", nameof(handlers));
            }
        }
    }

    /// <summary>距当前阶段截止还剩多久；无截止时为 null。</summary>
    public TimeSpan? TimeToDeadline => _state.PhaseDeadline - _state.GameTime;

    /// <summary>进入指定节点的第 1 阶段。只有 R1–R12 走 6 阶段。</summary>
    public void BeginRound(NodeId node)
    {
        if (!node.RunsTurnPhases())
        {
            throw new InvalidOperationException($"节点 {node} 不走 6 阶段状态机。");
        }

        _state.Node = node;
        _state.BeginTurn(node);
        Enter(TurnPhase.System);
    }

    /// <summary>进入 R13 终章。</summary>
    /// <param name="earlyCollapse">是否因 SAN = 0 提前熔断（跳过志愿填报博弈）。</param>
    public void BeginEpilogue(bool earlyCollapse)
    {
        _state.Node = NodeId.R13;
        _state.CurrentTurn = null;
        _state.EarlyCollapse = earlyCollapse;
        _state.Phase = null;
        _state.EpilogueStage = EpilogueStage.ScoreReveal;
        _state.PhaseDeadline = _state.GameTime + TimeSpan.FromSeconds(ScoreRevealSeconds);
        _state.ScoreGaokao = earlyCollapse ? 0 : ComputeGaokaoScore();
        _state.VolunteerDraftSelf = null;
        _state.VolunteerForceLocked = false;
        _state.TeacherEndorsedRespect = null;
        _state.ClearReady();
        _state.ClearSecretPlans();
        _state.Touch();
    }

    /// <summary>Score_gaokao = clamp(ACA_12 + MOD_13, 0, 750)，MOD_13 按 R12 末快照用权威种子抽取。</summary>
    private int ComputeGaokaoScore()
    {
        var child = _state.FindFamilyMember(_state.PrimaryFamily, Role.Child)?.Child;
        return child is null
            ? 0
            : Math.Clamp(child.Academic.Aca + StatFormulas.ExamMod(child, _rng), 0, 750);
    }

    /// <summary>提交意图。校验失败或处理器拒绝时不改变就绪态。</summary>
    public IntentResult Submit(PlayerId player, PlayerIntent intent)
    {
        ArgumentNullException.ThrowIfNull(intent);

        if (_state.Phase is not { } phase)
        {
            return IntentResult.Reject($"当前不在 6 阶段回合内（{_state.Node}）。");
        }

        if (_state.FindPlayer(player) is not { } playerState)
        {
            return IntentResult.Reject($"对局中不存在玩家 {player}。");
        }

        if (_state.IsPlayerFrozen(player))
        {
            return IntentResult.Reject($"家庭 {playerState.Family} 已因 SAN = 0 停摆冻结，退出后续学业回合。");
        }

        if (!IntentPolicy.IsAllowedInPhase(intent, phase))
        {
            return IntentResult.Reject($"{intent.GetType().Name} 不允许在阶段 {phase} 提交。");
        }

        if (IntentPolicy.MarksReady(intent) && _state.ReadyPlayers.Contains(player))
        {
            return IntentResult.Reject($"玩家 {player} 在阶段 {phase} 已就绪。");
        }

        var context = new TurnPhaseContext(_state, _rng, _config, phase);
        var result = _handlers[phase].OnIntent(player, intent, context);
        if (!result.IsAccepted)
        {
            return result;
        }

        if (IntentPolicy.MarksReady(intent))
        {
            _state.MarkReady(player, isReady: true);
        }
        else
        {
            _state.Touch();
        }

        if (_state.ReadyPlayers.Count >= _state.ActivePlayerCount)
        {
            CompletePhase(phase, context);
        }

        return result;
    }

    /// <summary>推进权威时钟。越过截止时刻时触发超时兜底并结束当前阶段。</summary>
    public void Advance(TimeSpan delta)
    {
        if (delta <= TimeSpan.Zero)
        {
            return;
        }

        _state.GameTime += delta;

        if (_state.Phase is not { } phase || _state.PhaseDeadline is not { } deadline || _state.GameTime < deadline)
        {
            return;
        }

        var context = new TurnPhaseContext(_state, _rng, _config, phase);
        _handlers[phase].OnTimeout(context);
        CompletePhase(phase, context);
    }

    private void Enter(TurnPhase phase)
    {
        _state.ClearReady();
        _state.Phase = phase;
        _state.PhaseDeadline = _state.GameTime + PhaseRules.GetTimeout(_state.Node, phase);
        _state.Touch();
        _handlers[phase].OnEntered(new TurnPhaseContext(_state, _rng, _config, phase));
    }

    private void CompletePhase(TurnPhase phase, TurnPhaseContext context)
    {
        _handlers[phase].OnCompleted(context);
        _state.ClearReady();
        _state.Phase = null;
        _state.PhaseDeadline = null;

        // docs/01 §4.3、docs/08 §4.4、D-07：阶段 4 或阶段 6 结束时检查孩子 SAN = 0；
        // 5 人局单生崩盘仅冻结该家庭并继续另一家庭学业回合；3 人局唯一孩子或 5 人局所有孩子均崩盘时才全局提前切入 R13。
        if (phase is TurnPhase.RevealAndResolution or TurnPhase.Aftermath)
        {
            _state.FreezeCollapsedFamilies();
            if (_state.AllChildrenAtCollapse)
            {
                BeginEpilogue(earlyCollapse: true);
                return;
            }
        }

        switch (PhaseRules.Next(phase))
        {
            case { } next:
                Enter(next);
                break;
            case null when _state.Node < NodeId.R12:
                _state.RecordTruthSnapshot();
                _state.ClearSecretPlans();
                BeginRound(_state.Node + 1);
                break;
            default:
                _state.RecordTruthSnapshot();
                _state.ClearSecretPlans();
                BeginEpilogue(earlyCollapse: false);
                break;
        }
    }
}
