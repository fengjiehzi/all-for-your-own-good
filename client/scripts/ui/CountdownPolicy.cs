using AFYG.GameCore.Contracts;
using AFYG.GameCore.Projection;

namespace AFYG.Client.Ui;

/// <summary>
/// 场景化倒计时策略：只列出「必须限时做出选择」的关键剧情场景。
/// 其余普通场景一律不启用倒计时，避免全局常驻计时器干扰叙事节奏。
/// </summary>
public static class CountdownPolicy
{
    /// <summary>R13 志愿填报锁死博弈时长（docs/06 §1、docs/08 §2.1）。</summary>
    private const double VolunteerLockInSeconds = 60;

    /// <summary>判断当前裁剪视图是否属于需要倒计时逼迫选择的关键场景。</summary>
    public static bool TryGetDuration(ProjectedView view, out double seconds)
    {
        ArgumentNullException.ThrowIfNull(view);
        seconds = 0;

        // R4 第一次家长会风暴：三方同屏沟通限时 120s
        if (view.Round == NodeId.R4 && view.Phase == nameof(TurnPhase.Communication))
        {
            seconds = PhaseRules.R4CommunicationSeconds;
            return true;
        }

        // R3 选科 / R7 黑天鹅 / R10 一模：阶段 1 事件盲选限时 30s
        if (PhaseRules.SystemBranchNodes.Contains(view.Round) && view.Phase == nameof(TurnPhase.System))
        {
            seconds = PhaseRules.SystemBranchNodeSeconds;
            return true;
        }

        // R13 终章：志愿填报锁死博弈 60s
        if (view.Round == NodeId.R13 && view.Phase == nameof(EpilogueStage.VolunteerLockIn))
        {
            seconds = VolunteerLockInSeconds;
            return true;
        }

        return false;
    }
}
