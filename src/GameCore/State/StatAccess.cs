using AFYG.GameCore.Contracts;

namespace AFYG.GameCore.State;

/// <summary>按指标代号读取玩家真值。读取不存在的域时返回 0。</summary>
public static class StatAccess
{
    /// <summary>读取某项指标。</summary>
    public static int Read(PlayerTruthState player, StatCode code)
    {
        ArgumentNullException.ThrowIfNull(player);

        return code switch {
            StatCode.ACA => player.Child?.Academic.Aca ?? 0,
            StatCode.RANK => player.Child?.Academic.Rank ?? 0,
            StatCode.MOD => player.Child?.Academic.Mod ?? 0,
            StatCode.SAN => player.Child?.San ?? 0,
            StatCode.SELF => player.Child?.Self ?? 0,
            StatCode.STA => player.Child?.Sta ?? 0,
            StatCode.TRUST_P => player.Child?.TrustP ?? 0,
            StatCode.TRUST_T => player.Child?.TrustT ?? 0,
            StatCode.TRAUMA => player.Child?.Trauma ?? 0,
            StatCode.FUND => player.Parent is { FundK: var fund } ? (int)decimal.Truncate(fund) : 0,
            StatCode.ANX_P => player.Parent?.AnxP ?? 0,
            StatCode.EMP_P => player.Parent?.EmpP ?? 0,
            StatCode.EXT_P => player.Parent?.ExtP ?? 0,
            StatCode.KPI_T => player.Teacher?.KpiT ?? 0,
            StatCode.BURNOUT_T => player.Teacher?.BurnoutT ?? 0,
            StatCode.IDEAL_T => player.Teacher?.IdealT ?? 0,
            _ => player.Teacher?.AttnT ?? 0,
        };
    }

    /// <summary>把一条增减项应用到某个玩家的真值上。域不匹配时忽略。</summary>
    public static void Apply(PlayerTruthState player, Actions.StatDelta delta)
    {
        ArgumentNullException.ThrowIfNull(player);

        var value = (int)decimal.Round(delta.Delta, MidpointRounding.ToEven);
        switch (delta.Code)
        {
            case StatCode.ACA when player.Child is { } child:
                child.Academic.Aca = Clamp(StatCode.ACA, child.Academic.Aca + value);
                break;
            case StatCode.RANK when player.Child is { } child && child.Academic.Rank is { } rank:
                child.Academic.Rank = Clamp(StatCode.RANK, rank + value);
                break;
            case StatCode.MOD when player.Child is { } child:
                child.Academic.Mod = Clamp(StatCode.MOD, child.Academic.Mod + value);
                break;
            case StatCode.SAN when player.Child is { } child:
                child.San = Clamp(StatCode.SAN, child.San + value);
                break;
            case StatCode.SELF when player.Child is { } child:
                child.Self = Clamp(StatCode.SELF, child.Self + value);
                break;
            case StatCode.STA when player.Child is { } child:
                child.Sta = Clamp(StatCode.STA, child.Sta + value);
                break;
            case StatCode.TRUST_P when player.Child is { } child:
                child.TrustP = Clamp(StatCode.TRUST_P, child.TrustP + value);
                break;
            case StatCode.TRUST_T when player.Child is { } child:
                child.TrustT = Clamp(StatCode.TRUST_T, child.TrustT + value);
                break;
            case StatCode.TRAUMA when player.Child is { } child:
                child.Trauma = Clamp(StatCode.TRAUMA, child.Trauma + value);
                break;
            case StatCode.FUND when player.Parent is { } parent:
                parent.FundK += delta.Delta;
                break;
            case StatCode.ANX_P when player.Parent is { } parent:
                parent.AnxP = Clamp(StatCode.ANX_P, parent.AnxP + value);
                break;
            case StatCode.EMP_P when player.Parent is { } parent:
                parent.EmpP = Clamp(StatCode.EMP_P, parent.EmpP + value);
                break;
            case StatCode.EXT_P when player.Parent is { } parent:
                parent.ExtP = Clamp(StatCode.EXT_P, parent.ExtP + value);
                break;
            case StatCode.KPI_T when player.Teacher is { } teacher:
                teacher.KpiT = Clamp(StatCode.KPI_T, teacher.KpiT + value);
                break;
            case StatCode.BURNOUT_T when player.Teacher is { } teacher:
                teacher.BurnoutT = Clamp(StatCode.BURNOUT_T, teacher.BurnoutT + value);
                break;
            case StatCode.IDEAL_T when player.Teacher is { } teacher:
                teacher.IdealT = Clamp(StatCode.IDEAL_T, teacher.IdealT + value);
                break;
            case StatCode.ATTN_T when player.Teacher is { } teacher:
                teacher.AttnT = Clamp(StatCode.ATTN_T, teacher.AttnT + value);
                break;
        }
    }

    private static int Clamp(StatCode code, int value) => (int)Math.Clamp(code.Clamp(value), int.MinValue, int.MaxValue);
}
