using AFYG.GameCore.Contracts;

namespace AFYG.GameCore.State;

/// <summary>一名玩家的建卡信息。</summary>
public sealed record PlayerSetup(PlayerId Id, Role Role, FamilyId Family, string ArchetypeId);

/// <summary>对局建卡参数：模式、随机种子与全部玩家的原型选择。</summary>
public sealed record MatchSetup(MatchMode Mode, int Seed, IReadOnlyList<PlayerSetup> Players)
{
    /// <summary>
    /// 标准 3 人局：1 名家长 + 1 名孩子 + 1 名班主任，全部取各阵营第一套原型。
    /// 玩家编号从 0 开始：0 家长、1 孩子、2 老师。
    /// </summary>
    public static MatchSetup CreateStandard3(int seed, string parentArchetype = "P-01", string childArchetype = "C-01", string teacherArchetype = "T-01") => new(
        MatchMode.Standard3,
        seed,
        [
            new PlayerSetup(new PlayerId(0), Role.Parent, FamilyId.A, parentArchetype),
            new PlayerSetup(new PlayerId(1), Role.Child, FamilyId.A, childArchetype),
            new PlayerSetup(new PlayerId(2), Role.Teacher, FamilyId.None, teacherArchetype),
        ]);

    /// <summary>
    /// 5 人双家庭扩展局（docs/08 §4.1 席位表，预留）：
    /// Seat 1 家庭 A 家长、Seat 2 家庭 A 孩子、Seat 3 家庭 B 家长、Seat 4 家庭 B 孩子、Seat 5 唯一班主任。
    /// </summary>
    public static MatchSetup CreateExtended5(int seed) => new(
        MatchMode.Extended5,
        seed,
        [
            new PlayerSetup(new PlayerId(0), Role.Parent, FamilyId.A, "P-01"),
            new PlayerSetup(new PlayerId(1), Role.Child, FamilyId.A, "C-01"),
            new PlayerSetup(new PlayerId(2), Role.Parent, FamilyId.B, "P-02"),
            new PlayerSetup(new PlayerId(3), Role.Child, FamilyId.B, "C-02"),
            new PlayerSetup(new PlayerId(4), Role.Teacher, FamilyId.None, "T-01"),
        ]);

    /// <summary>按契约校验建卡参数。</summary>
    /// <exception cref="ArgumentException">人数、阵营或家庭构成不合法。</exception>
    public void Validate()
    {
        var expectedPlayers = (int)Mode;
        if (Players.Count != expectedPlayers)
        {
            throw new ArgumentException($"{Mode} 应有 {expectedPlayers} 名玩家，实际 {Players.Count} 名。", nameof(Players));
        }

        if (Players.Select(static player => player.Id).Distinct().Count() != Players.Count)
        {
            throw new ArgumentException("玩家编号不能重复。", nameof(Players));
        }

        if (Players.Count(static player => player.Role == Role.Teacher) != 1 || Players.Any(static player => player.Role == Role.Teacher && player.Family != FamilyId.None))
        {
            throw new ArgumentException("有且只有 1 名老师，且老师不属于任何家庭。", nameof(Players));
        }

        var families = Players.Where(static player => player.Family != FamilyId.None).Select(static player => player.Family).Distinct().ToList();
        var expectedFamilies = (expectedPlayers - 1) / 2;
        if (families.Count != expectedFamilies)
        {
            throw new ArgumentException($"{Mode} 应有 {expectedFamilies} 组家庭，实际 {families.Count} 组。", nameof(Players));
        }

        foreach (var family in families)
        {
            var members = Players.Where(player => player.Family == family).ToList();
            if (members.Count != 2 || members.Count(static player => player.Role == Role.Parent) != 1 || members.Count(static player => player.Role == Role.Child) != 1)
            {
                throw new ArgumentException($"家庭 {family} 必须由 1 名家长和 1 名孩子组成。", nameof(Players));
            }
        }
    }
}
