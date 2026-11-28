namespace AFYG.GameCore.Contracts;

/// <summary>三方阵营（README §2、docs/02 §1）。</summary>
public enum Role
{
    /// <summary>家长。</summary>
    Parent = 0,

    /// <summary>孩子。</summary>
    Child = 1,

    /// <summary>老师（班主任）。</summary>
    Teacher = 2,
}

/// <summary>
/// 玩家标识。核心状态一律以 <see cref="PlayerId"/> 而不是 <see cref="Role"/> 建模：
/// 5 人双家庭扩展模式（docs/08 §4）下有两名家长、两名孩子共享同一个 <see cref="Role"/>。
/// </summary>
public readonly record struct PlayerId(int Value)
{
    public static readonly PlayerId None = new(-1);

    public override string ToString() => $"P{Value}";
}

/// <summary>家庭编号。标准 3 人局只有 A；5 人局有 A、B；老师不属于任何家庭。</summary>
public readonly record struct FamilyId(int Value)
{
    public static readonly FamilyId None = new(0);

    public static readonly FamilyId A = new(1);

    public static readonly FamilyId B = new(2);

    public override string ToString() => Value == 0 ? "-" : ((char)('A' + Value - 1)).ToString();
}

/// <summary>对局模式：标准 3 人局 / 5 人双家庭扩展局。</summary>
public enum MatchMode
{
    /// <summary>1 名家长 + 1 名孩子 + 1 名班主任。</summary>
    Standard3 = 3,

    /// <summary>2 组家庭 + 1 名班主任（docs/08 §4，预留）。</summary>
    Extended5 = 5,
}

/// <summary>对局编号。</summary>
public readonly record struct MatchId(Guid Value);
