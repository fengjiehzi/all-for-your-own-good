using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Rng;
using AFYG.GameCore.State;

namespace AFYG.GameCore.Events;

/// <summary>
/// 事件牌堆（docs/05 §0）。
/// 固定节点事件（R1–R12）在第 1 阶段强制播报、第 4 阶段完成抉择结算；
/// 随机事件（EVT-01–EVT-24）由权威端按回合窗口与数值前提抽取 1 张注入第 1 阶段。
/// 抽取结果对客户端是「延迟揭示」的，揭晓前不得泄露。骨架：尚未实现。
/// </summary>
public static class EventDeck
{
    /// <summary>为本回合抽 1 张满足窗口与前提的随机事件，返回事件编号；无可用事件时为 null。抽取必须使用权威种子随机源。</summary>
    public static string? DrawRandomEvent(AuthoritativeGameState state, GameConfig config, IGameRng rng) => throw new NotImplementedException();

    /// <summary>取某节点的固定节点事件编号。</summary>
    public static string GetNodeEvent(NodeId node, GameConfig config) => throw new NotImplementedException();
}
