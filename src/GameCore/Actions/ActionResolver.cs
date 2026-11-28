using AFYG.GameCore.Contracts;
using AFYG.GameCore.Rng;
using AFYG.GameCore.State;

namespace AFYG.GameCore.Actions;

/// <summary>一项指标的增减量。</summary>
public readonly record struct StatDelta(StatCode Code, decimal Delta);

/// <summary>一张行动牌结算后的结果。</summary>
public sealed record ResolutionOutcome(IReadOnlyList<StatDelta> Deltas, ConflictId? Conflict);

/// <summary>
/// 翻牌与冲突结算（docs/01 §4）。全部在权威端执行。骨架：尚未实现。
/// </summary>
public static class ActionResolver
{
    /// <summary>按 P1→P4 优先级排出本回合全部行动牌的翻牌顺序。</summary>
    public static IReadOnlyList<ActionSlotEntry> OrderReveals(IReadOnlyDictionary<PlayerId, SecretPlan> plans) => throw new NotImplementedException();

    /// <summary>结算一张牌，并判定它与已翻开的牌是否触发 C-01–C-08 冲突矩阵。<paramref name="rng"/> 是权威种子随机源，判定成功率的随机必须来自它。</summary>
    public static ResolutionOutcome Resolve(PlayerId actor, ActionSlotEntry entry, AuthoritativeGameState state, IGameRng rng) => throw new NotImplementedException();
}
