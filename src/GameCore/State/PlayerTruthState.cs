using AFYG.GameCore.Contracts;

namespace AFYG.GameCore.State;

/// <summary>公共学业域真值。</summary>
public sealed record AcademicTruth
{
    public int Aca { get; set; }

    /// <summary>班级排名（1–50）。按初始 ACA 映射得到 R0 初值，映射算法在 Numerics 中实现，此前为 null。</summary>
    public int? Rank { get; set; }

    public int Mod { get; set; }
}

/// <summary>孩子侧真值。</summary>
public sealed record ChildTruth
{
    public required AcademicTruth Academic { get; init; }

    public int San { get; set; }

    public int Self { get; set; }

    public int Sta { get; set; }

    public int TrustP { get; set; }

    public int TrustT { get; set; }

    public int Trauma { get; set; }

    /// <summary>深拷贝。阶段 4 结算前需要保留 S<sub>t-1</sub> 供公式读取。</summary>
    public ChildTruth DeepCopy() => new() {
        Academic = new AcademicTruth { Aca = Academic.Aca, Rank = Academic.Rank, Mod = Academic.Mod },
        San = San,
        Self = Self,
        Sta = Sta,
        TrustP = TrustP,
        TrustT = TrustT,
        Trauma = Trauma,
    };
}

/// <summary>家长侧真值。资金单位为 K（1K = 1000 元）。</summary>
public sealed record ParentTruth
{
    public decimal FundK { get; set; }

    /// <summary>每回合工资入账，基准 +10K，原型区间 +8K ~ +12K。</summary>
    public decimal SalaryPerRoundK { get; set; }

    public int AnxP { get; set; }

    public int EmpP { get; set; }

    public int ExtP { get; set; }
}

/// <summary>老师侧真值。</summary>
public sealed record TeacherTruth
{
    public int KpiT { get; set; }

    public int BurnoutT { get; set; }

    public int IdealT { get; set; }

    /// <summary>关注配额，3 AP/回合。</summary>
    public int AttnT { get; set; }

    /// <summary>深拷贝。</summary>
    public TeacherTruth DeepCopy() => new() {
        KpiT = KpiT,
        BurnoutT = BurnoutT,
        IdealT = IdealT,
        AttnT = AttnT,
    };
}

/// <summary>
/// 单个玩家的完整真值。只有权威端持有；下发前必须经 <c>StateProjection</c> 裁剪，
/// 客户端永远拿不到这个对象。
/// </summary>
public sealed record PlayerTruthState
{
    public required PlayerId Id { get; init; }

    public required Role Role { get; init; }

    /// <summary>所属家庭；老师为 <see cref="FamilyId.None"/>。</summary>
    public required FamilyId Family { get; init; }

    /// <summary>所选角色原型编号（P-01 … T-03）。</summary>
    public required string ArchetypeId { get; init; }

    /// <summary>仅 <see cref="Role.Child"/> 有值。</summary>
    public ChildTruth? Child { get; init; }

    /// <summary>仅 <see cref="Role.Parent"/> 有值。</summary>
    public ParentTruth? Parent { get; init; }

    /// <summary>仅 <see cref="Role.Teacher"/> 有值。</summary>
    public TeacherTruth? Teacher { get; init; }

    /// <summary>深拷贝。快照必须与实时状态互不影响。</summary>
    public PlayerTruthState DeepCopy() => new() {
        Id = Id,
        Role = Role,
        Family = Family,
        ArchetypeId = ArchetypeId,
        Child = Child is null ? null : new ChildTruth {
            Academic = new AcademicTruth { Aca = Child.Academic.Aca, Rank = Child.Academic.Rank, Mod = Child.Academic.Mod },
            San = Child.San,
            Self = Child.Self,
            Sta = Child.Sta,
            TrustP = Child.TrustP,
            TrustT = Child.TrustT,
            Trauma = Child.Trauma,
        },
        Parent = Parent is null ? null : new ParentTruth {
            FundK = Parent.FundK,
            SalaryPerRoundK = Parent.SalaryPerRoundK,
            AnxP = Parent.AnxP,
            EmpP = Parent.EmpP,
            ExtP = Parent.ExtP,
        },
        Teacher = Teacher is null ? null : Teacher.DeepCopy(),
    };
}
