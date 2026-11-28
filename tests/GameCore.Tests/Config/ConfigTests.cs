using System.Text.Json;
using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.State;
using Xunit;

namespace AFYG.GameCore.Tests.Config;

/// <summary>配置表：编入程序集的 data/ 必须满足契约数量，且与仓库里的源文件一致。</summary>
public sealed class ConfigTests
{
    private static readonly string[] ExpectedArchetypeIds =
    [
        "P-01", "P-02", "P-03",
        "C-01", "C-02", "C-03",
        "T-01", "T-02", "T-03",
    ];

    [Fact]
    public void Embedded_config_matches_contract_counts()
    {
        var config = GameConfig.LoadDefault();

        Assert.Equal(GameConfig.ArchetypeCount, config.Archetypes.Count);
        Assert.Equal(GameConfig.ClassDistributionRowCount, config.ClassDistribution.Count);
        Assert.Equal(ExpectedArchetypeIds, config.Archetypes.Select(static archetype => archetype.Id).ToArray());
        Assert.Equal(3, config.ArchetypesFor(Role.Parent).Count);
        Assert.Equal(3, config.ArchetypesFor(Role.Child).Count);
        Assert.Equal(3, config.ArchetypesFor(Role.Teacher).Count);
    }

    [Fact]
    public void Class_distribution_follows_docs_03()
    {
        var config = GameConfig.LoadDefault();

        Assert.Equal(NodeId.R0, config.ClassDistribution[0].Node);
        Assert.Equal(NodeId.R12, config.ClassDistribution[^1].Node);
        Assert.Equal(535, config.GetDistribution(NodeId.R0).LinSiyuanAca);
        Assert.Equal(686, config.GetDistribution(NodeId.R12).LinSiyuanAca);
        Assert.Equal(45, config.GetDistribution(NodeId.R4).KpiRedline);
        Assert.Equal(55, config.GetDistribution(NodeId.R8).KpiRedline);
        Assert.Equal(65, config.GetDistribution(NodeId.R12).KpiRedline);
        Assert.Null(config.GetDistribution(NodeId.R0).KpiRedline);
        Assert.Equal(600d, config.GetDistribution(NodeId.R13).Mean);
    }

    [Fact]
    public void Initial_state_follows_archetypes_and_contract_baselines()
    {
        var config = GameConfig.LoadDefault();
        var state = AuthoritativeGameState.CreateNew(MatchSetup.CreateStandard3(seed: 7), config);

        var parent = state.GetPlayer(new PlayerId(0)).Parent!;
        var child = state.GetChild(FamilyId.A).Child!;
        var teacher = state.Players[new PlayerId(2)].Teacher!;

        Assert.Equal(490m, config.GetArchetype("C-01").Stats[StatCode.ACA]);
        Assert.Equal(30m, parent.FundK);
        Assert.Equal(8m, parent.SalaryPerRoundK);
        Assert.Equal(490, child.Academic.Aca);
        Assert.Equal(75, child.San);
        Assert.Equal(45, child.Self);
        Assert.Null(child.Academic.Rank);
        Assert.Equal(65, teacher.KpiT);
        Assert.Equal(3, teacher.AttnT);
        Assert.Equal(3, state.Players.Count);
    }

    [Fact]
    public void Extended5_setup_builds_two_families_and_one_teacher()
    {
        var setup = MatchSetup.CreateExtended5(seed: 1);
        var state = AuthoritativeGameState.CreateNew(setup, GameConfig.LoadDefault());

        Assert.Equal(5, state.Players.Count);
        Assert.Equal(2, state.GetFamily(FamilyId.A).Count);
        Assert.Equal(2, state.GetFamily(FamilyId.B).Count);
        Assert.Equal(1, state.Players.Values.Count(static player => player.Role == Role.Teacher));
    }

    [Fact]
    public void An_archetype_from_the_wrong_faction_is_rejected()
    {
        var setup = MatchSetup.CreateStandard3(seed: 1, childArchetype: "P-02");

        Assert.Throws<ArgumentException>(() => AuthoritativeGameState.CreateNew(setup, GameConfig.LoadDefault()));
    }

    [Fact]
    public void Embedded_config_is_identical_to_the_source_files_in_the_repository()
    {
        var directory = FindRepositoryDataDirectory();
        Assert.NotNull(directory);

        var embedded = GameConfig.LoadDefault();
        var fromDisk = GameConfig.LoadFromDirectory(directory!);

        Assert.Equal(
            JsonSerializer.Serialize(embedded.Archetypes),
            JsonSerializer.Serialize(fromDisk.Archetypes));
        Assert.Equal(
            JsonSerializer.Serialize(embedded.ClassDistribution),
            JsonSerializer.Serialize(fromDisk.ClassDistribution));
    }

    private static string? FindRepositoryDataDirectory()
    {
        for (var directory = new DirectoryInfo(AppContext.BaseDirectory); directory is not null; directory = directory.Parent)
        {
            var candidate = Path.Combine(directory.FullName, "data");
            if (File.Exists(Path.Combine(candidate, "archetypes.json")))
            {
                return candidate;
            }
        }

        return null;
    }
}
