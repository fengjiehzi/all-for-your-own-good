namespace AFYG.GameCore.Contracts;

/// <summary>四级可见性（docs/04 §1.1）。</summary>
public enum Visibility
{
    /// <summary>完全透明：显示精确数值或原始文本，不受滤镜改写。</summary>
    Transparent = 0,

    /// <summary>模糊化 / 区间与标签：只给粗略区间或定性评语，直接受认知滤镜动态覆写。</summary>
    BlurredTagged = 1,

    /// <summary>延迟揭示：特定阶段之前不可见（如暗置卡在阶段 4 才翻牌）。</summary>
    Delayed = 2,

    /// <summary>完全黑箱：该端完全不知晓该字段存在，服务端物理剥离。</summary>
    Blackbox = 3,
}

/// <summary>
/// 三端视野矩阵（docs/04 §1.2）：某项指标对某个阵营的可见性。
/// 这是 <c>StateProjection</c> 的裁剪依据，也是「DTO 零真值泄露」测试的断言来源：
/// 凡在此标为 <see cref="Visibility.Blackbox"/> 的格子，对应阵营的裁剪视图里不得出现该字段。
/// </summary>
public static class VisionMatrix
{
    private static readonly Visibility[,] _table =
    {
        // 指标        家长端                 孩子端                 老师端
        /* ACA      */ { Visibility.BlurredTagged, Visibility.BlurredTagged, Visibility.Transparent },
        /* RANK     */ { Visibility.Delayed, Visibility.Delayed, Visibility.Transparent },
        /* MOD      */ { Visibility.Blackbox, Visibility.BlurredTagged, Visibility.Blackbox },
        /* SAN      */ { Visibility.BlurredTagged, Visibility.Transparent, Visibility.BlurredTagged },
        /* SELF     */ { Visibility.Blackbox, Visibility.Transparent, Visibility.Blackbox },
        /* STA      */ { Visibility.BlurredTagged, Visibility.Transparent, Visibility.BlurredTagged },
        /* TRUST_P  */ { Visibility.BlurredTagged, Visibility.Transparent, Visibility.BlurredTagged },
        /* TRUST_T  */ { Visibility.BlurredTagged, Visibility.Transparent, Visibility.BlurredTagged },
        /* TRAUMA   */ { Visibility.Blackbox, Visibility.Transparent, Visibility.Blackbox },
        /* FUND     */ { Visibility.Transparent, Visibility.Blackbox, Visibility.Blackbox },
        /* ANX_P    */ { Visibility.Transparent, Visibility.BlurredTagged, Visibility.BlurredTagged },
        /* EMP_P    */ { Visibility.Transparent, Visibility.BlurredTagged, Visibility.BlurredTagged },
        /* EXT_P    */ { Visibility.Transparent, Visibility.Blackbox, Visibility.Blackbox },
        /* KPI_T    */ { Visibility.Blackbox, Visibility.Blackbox, Visibility.Transparent },
        /* BURNOUT_T */ { Visibility.Blackbox, Visibility.Blackbox, Visibility.Transparent },
        /* IDEAL_T   */ { Visibility.Blackbox, Visibility.Blackbox, Visibility.Transparent },
        /* ATTN_T    */ { Visibility.Blackbox, Visibility.BlurredTagged, Visibility.Transparent },
    };

    /// <summary>某指标对某阵营的可见性。</summary>
    public static Visibility Get(StatCode stat, Role viewer) => _table[(int)stat, (int)viewer];

    /// <summary>某指标对某阵营是否为完全黑箱。</summary>
    public static bool IsBlackbox(StatCode stat, Role viewer) => Get(stat, viewer) == Visibility.Blackbox;

    /// <summary>某阵营完全不可见的全部指标。</summary>
    public static IReadOnlyList<StatCode> BlackboxedFor(Role viewer) =>
        [.. Enum.GetValues<StatCode>().Where(stat => IsBlackbox(stat, viewer))];
}
