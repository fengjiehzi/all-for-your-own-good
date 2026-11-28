using AFYG.GameCore.Contracts;

namespace AFYG.GameCore.State;

/// <summary>
/// 某一回合结束时三方真实状态的快照（docs/08 §2.1 的 TruthSnapshot，下发时即 TruthTimelineHistory）。
/// R0–R12 期间只存在于权威端内存；只有状态机跃迁到 <see cref="EpilogueStage.TruthReview"/> 且结局已定型后才允许下发。
/// </summary>
public sealed record TruthSnapshot(
    NodeId Node,
    TurnPhase? Phase,
    TimeSpan GameTime,
    IReadOnlyDictionary<PlayerId, PlayerTruthState> Players);
