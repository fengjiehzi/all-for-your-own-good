using AFYG.GameCore.Actions;
using AFYG.GameCore.Authority;
using AFYG.GameCore.Contracts;

namespace AFYG.GameCore.TurnFlow;

/// <summary>意图合法性契约表：哪种意图允许出现在哪个阶段。</summary>
public static class IntentPolicy
{
    /// <summary>某意图是否允许在该阶段提交。R13 终章意图与 6 阶段回合互斥，恒为 false。</summary>
    public static bool IsAllowedInPhase(PlayerIntent intent, TurnPhase phase) => intent switch {
        Acknowledge or ChooseEventOption => phase == TurnPhase.System,
        EndCommunication or PlayScriptCard => phase == TurnPhase.Communication,
        LockActions => phase == TurnPhase.SecretAction,
        AnswerConfrontation => phase == TurnPhase.RevealAndResolution,
        SkipPlayback => phase is TurnPhase.RevealAndResolution or TurnPhase.ExamAndRanking,
        DismissReport => phase == TurnPhase.ExamAndRanking,
        ProceedToNextNode or WriteDiary => phase == TurnPhase.Aftermath,
        _ => false,
    };

    /// <summary>
    /// 该意图是否表示「我已就绪」。全员就绪时阶段立即结束：
    /// 1 已阅、2 结束沟通、3 锁定方案、4 跳过演示、5 收起成绩单或跳过演示、6 进入下一节点。
    /// </summary>
    public static bool MarksReady(PlayerIntent intent) => intent is Acknowledge or EndCommunication or LockActions or SkipPlayback or DismissReport or ProceedToNextNode;
}
