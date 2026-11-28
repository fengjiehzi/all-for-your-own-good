using AFYG.GameCore.Contracts;
using AFYG.GameCore.State;

namespace AFYG.GameCore.Projection;

/// <summary>认知滤镜三级（docs/04 §2.1）。三方彼此独立。</summary>
public enum BiasLevel
{
    /// <summary>Lv.1 轻度滤镜：常态保护性偏见，对应 visualStage 0~1。</summary>
    Light = 1,

    /// <summary>Lv.2 中度失真：防御归因与红笔批注，对应 visualStage 2。</summary>
    Moderate = 2,

    /// <summary>Lv.3 重度失真：完全错位与涂改液幻觉，对应 visualStage 3。</summary>
    Severe = 3,
}

/// <summary>
/// 单端独立零泄露认知失真滤波器（docs/04 §2.1、docs/07 §4.1、统一裁定基线 D-04）。
/// 每一端的认知滤镜等级、视觉异化等级（<c>visualStage 0..3</c>）与归一化压力权重（<c>distortionWeight 0.00..1.00</c>）
/// 100% 仅依据该角色自身透明指标从高到低互斥判定，严禁读取他方不可见数值或反推他方状态。
/// 第 6 阶段结束时重新评估，三方互不影响。
/// </summary>
public sealed class FilterEngine
{
    /// <summary>评估某个玩家视角当前的滤镜等级（保留双参签名以兼容既有调用；判定严格单端独立，不读取他方状态）。</summary>
    public BiasLevel Evaluate(PlayerTruthState viewer, AuthoritativeGameState state)
    {
        ArgumentNullException.ThrowIfNull(viewer);
        ArgumentNullException.ThrowIfNull(state);

        return Evaluate(viewer);
    }

    /// <summary>严格按玩家自身透明指标评估当前的认知滤镜等级（Lv.1 / Lv.2 / Lv.3）。</summary>
    public BiasLevel Evaluate(PlayerTruthState viewer)
    {
        ArgumentNullException.ThrowIfNull(viewer);

        return EvaluateVisualStage(viewer) switch {
            3 => BiasLevel.Severe,
            2 => BiasLevel.Moderate,
            _ => BiasLevel.Light,
        };
    }

    /// <summary>
    /// 严格按玩家自身透明指标评估四级视觉异化等级（<c>visualStage 0..3</c>，D-04 / docs/07 §4.1）。
    /// 从高到低互斥匹配（先判 Level 3 → 再判 Level 2 → 再判 Level 1 → 其余落 Level 0），彻底消除死区与跨端侧信道。
    /// </summary>
    public int EvaluateVisualStage(PlayerTruthState viewer)
    {
        ArgumentNullException.ThrowIfNull(viewer);

        return viewer.Role switch {
            Role.Parent => EvaluateParentStage(viewer.Parent!),
            Role.Child => EvaluateChildStage(viewer.Child!),
            _ => EvaluateTeacherStage(viewer.Teacher!),
        };
    }

    /// <summary>
    /// 严格按玩家自身透明指标计算归一化压力权重（<c>distortionWeight 0.00..1.00</c>，D-04 / docs/07 §4.1）。
    /// 使用 <see cref="decimal"/> 精确十进制运算配合 <see cref="MidpointRounding.ToEven"/>，避免 IEEE 754 浮点误差导致半值舍入偏差。
    /// </summary>
    public double EvaluateDistortionWeight(PlayerTruthState viewer)
    {
        ArgumentNullException.ThrowIfNull(viewer);

        decimal raw = viewer.Role switch {
            Role.Parent => EvaluateParentWeight(viewer.Parent!),
            Role.Child => EvaluateChildWeight(viewer.Child!),
            _ => EvaluateTeacherWeight(viewer.Teacher!),
        };

        return (double)Math.Round(Math.Clamp(raw, 0m, 1m), 2, MidpointRounding.ToEven);
    }

    /// <summary>
    /// 滤镜等级 → 视觉异化等级的粗粒度映射（兼容既有调用；Level 0 与 Level 1 的精确区分请使用 <see cref="EvaluateVisualStage"/>）。
    /// </summary>
    public int ToVisualStage(BiasLevel level) => level switch {
        BiasLevel.Severe => 3,
        BiasLevel.Moderate => 2,
        _ => 0,
    };

    private static int EvaluateParentStage(ParentTruth parent)
    {
        // Lv.3：ANX_P >= 80 或 (EXT_P >= 80 && ANX_P >= 70) 或 EMP_P <= 15（已移除孩子 TRUST_P 侧信道）
        if (parent.AnxP >= Rules.Parent.AnxSevereAt
            || (parent.ExtP >= Rules.Parent.ExtSqueezeAt && parent.AnxP >= Rules.Parent.AnxExtSevereAt)
            || parent.EmpP <= Rules.Parent.EmpSevereAt)
        {
            return 3;
        }

        // Lv.2：ANX_P >= 60 或 (ANX_P >= 45 && EMP_P < 25)（闭合原 ANX_P < 60 && EMP_P < 25 死区）
        if (parent.AnxP >= Rules.Parent.AnxModerateAt
            || (parent.AnxP >= Rules.Parent.AnxTenseAt && parent.EmpP < Rules.Parent.EmpLowBelow))
        {
            return 2;
        }

        // Lv.1：ANX_P >= 45 或 EMP_P < 25 或 EXT_P >= 60
        if (parent.AnxP >= Rules.Parent.AnxTenseAt
            || parent.EmpP < Rules.Parent.EmpLowBelow
            || parent.ExtP >= Rules.Parent.ExtTenseAt)
        {
            return 1;
        }

        return 0;
    }

    private static int EvaluateChildStage(ChildTruth child)
    {
        // Lv.3：SAN < 25 或 TRUST_P < 30
        if (child.San < Rules.Child.SanAphasiaBelow || child.TrustP < Rules.Child.TrustLowBelow)
        {
            return 3;
        }

        // Lv.2：SAN < 50 或 TRUST_P < 45 或 TRUST_T < 40
        if (child.San < Rules.Child.SanNumbBelow
            || child.TrustP < Rules.Child.TrustParentModerateBelow
            || child.TrustT < Rules.Child.TrustTeacherModerateBelow)
        {
            return 2;
        }

        // Lv.1：SAN < 65 或 TRUST_P < 55 或 TRUST_T < 45 或 TRAUMA >= 2
        if (child.San < Rules.Child.SanTenseBelow
            || child.TrustP < Rules.Child.TrustParentTenseBelow
            || child.TrustT < Rules.Child.TrustTeacherTenseBelow
            || child.Trauma >= Rules.Child.TraumaTenseAt)
        {
            return 1;
        }

        return 0;
    }

    private static int EvaluateTeacherStage(TeacherTruth teacher)
    {
        // Lv.3：BURNOUT_T >= 80 或 IDEAL_T <= 25（对齐 README/06/D-04）
        if (teacher.BurnoutT >= Rules.Teacher.BurnoutSevereAt || teacher.IdealT <= Rules.Teacher.IdealLowAt)
        {
            return 3;
        }

        // Lv.2：BURNOUT_T >= 60
        if (teacher.BurnoutT >= Rules.Teacher.BurnoutModerateAt)
        {
            return 2;
        }

        // Lv.1：BURNOUT_T >= 45 或 IDEAL_T < 40
        if (teacher.BurnoutT >= Rules.Teacher.BurnoutTenseAt || teacher.IdealT < Rules.Teacher.IdealTenseBelow)
        {
            return 1;
        }

        return 0;
    }

    private static decimal EvaluateParentWeight(ParentTruth parent) =>
        (0.55m * parent.AnxP / 100m)
        + (0.25m * parent.ExtP / 100m)
        + (0.20m * (100 - parent.EmpP) / 100m);

    private static decimal EvaluateChildWeight(ChildTruth child) =>
        (0.50m * (100 - child.San) / 100m)
        + (0.25m * child.Trauma / 10m)
        + (0.25m * (100 - child.TrustP) / 100m);

    private static decimal EvaluateTeacherWeight(TeacherTruth teacher) =>
        (0.65m * teacher.BurnoutT / 100m)
        + (0.35m * (100 - teacher.IdealT) / 100m);
}
