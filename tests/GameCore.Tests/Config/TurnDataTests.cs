using System.Text.Json;
using AFYG.GameCore.Actions;
using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using Xunit;

namespace AFYG.GameCore.Tests.Config;

/// <summary>docs/04 话术卡与 docs/05 行动牌、节点事件、随机事件的配置完整性。</summary>
public sealed class TurnDataTests
{
    private static readonly Role[] Roles = [Role.Parent, Role.Child, Role.Teacher];

    [Fact]
    public void Action_cards_match_contract_counts_and_roles()
    {
        var config = GameConfig.LoadDefault();

        Assert.Equal(GameConfig.ActionCardCount, config.ActionCards.Count);
        Assert.Equal(36, config.ActionCards.Select(static card => card.Id).Distinct().Count());
        Assert.All(Roles, role => Assert.Equal(12, config.ActionCards.Count(card => card.Role == role)));
        Assert.Equal(4, Enum.GetValues<RevealPriority>().Length);
        Assert.All(config.ActionCards, static card => Assert.InRange(card.ApCost, 1, 3));
        Assert.NotNull(config.GetActionCard("ACT-P01"));
        Assert.NotNull(config.GetActionCard("ACT-C06"));
        Assert.NotNull(config.GetActionCard("ACT-T12"));
    }

    [Fact]
    public void Every_turn_phase_node_has_a_fixed_event_with_two_branches_per_role()
    {
        var config = GameConfig.LoadDefault();

        Assert.Equal(GameConfig.NodeEventCount, config.NodeEvents.Count);
        for (var node = NodeId.R1; node <= NodeId.R12; node++)
        {
            var nodeEvent = config.GetNodeEvent(node);
            Assert.Equal(node, nodeEvent.Node);
            AssertTwoBranchesPerRole(nodeEvent);
        }
    }

    [Fact]
    public void Random_events_have_windows_or_node_lists_and_two_branches_per_role()
    {
        var config = GameConfig.LoadDefault();

        Assert.Equal(GameConfig.RandomEventCount, config.RandomEvents.Count);
        Assert.All(config.RandomEvents, static randomEvent => Assert.True(
            randomEvent.OnlyNodes is { Count: > 0 } || (randomEvent.WindowFrom is not null && randomEvent.WindowTo is not null),
            $"{randomEvent.Id} 缺少窗口或节点集合。"));

        foreach (var randomEvent in config.RandomEvents)
        {
            AssertTwoBranchesPerRole(randomEvent);
        }

        var familyFeast = config.RandomEvents.Single(static randomEvent => randomEvent.Id == "EVT-16");
        Assert.Equal(1, familyFeast.MaxTriggersPerMatch);
        Assert.Equal(new[] { NodeId.R5, NodeId.R9 }, familyFeast.OnlyNodes);
    }

    [Fact]
    public void Script_cards_match_contract_counts_and_carry_effects()
    {
        var config = GameConfig.LoadDefault();

        Assert.Equal(GameConfig.ScriptCardCount, config.ScriptCards.Count);
        Assert.All(config.ScriptCards, static card =>
        {
            Assert.NotEmpty(card.ApplicableRoles);
            Assert.NotEmpty(card.Channels);
            Assert.False(string.IsNullOrWhiteSpace(card.Line));
        });
        Assert.Equal(2, config.ScriptCards.Count(static card => card.Id.StartsWith("CARD_ICE_BREAK", StringComparison.Ordinal)));
        Assert.NotEmpty(config.GetScriptCard("CARD_DEF_07").Requirements);
        Assert.NotEmpty(config.GetScriptCard("CARD_ICE_BREAK_P").Requirements);
    }

    [Fact]
    public void Embedded_turn_data_is_identical_to_the_source_files()
    {
        var directory = FindRepositoryDataDirectory();
        Assert.NotNull(directory);

        var embedded = GameConfig.LoadDefault();
        var fromDisk = GameConfig.LoadFromDirectory(directory!);

        Assert.Equal(JsonSerializer.Serialize(embedded.ActionCards), JsonSerializer.Serialize(fromDisk.ActionCards));
        Assert.Equal(JsonSerializer.Serialize(embedded.NodeEvents), JsonSerializer.Serialize(fromDisk.NodeEvents));
        Assert.Equal(JsonSerializer.Serialize(embedded.RandomEvents), JsonSerializer.Serialize(fromDisk.RandomEvents));
        Assert.Equal(JsonSerializer.Serialize(embedded.ScriptCards), JsonSerializer.Serialize(fromDisk.ScriptCards));
    }

    private static void AssertTwoBranchesPerRole(EventDefinition definition)
    {
        foreach (var role in Roles)
        {
            Assert.Equal(2, definition.Options.Count(option => option.Role == role));
            Assert.Contains(definition.Options, option => option.Role == role && option.Id == "A");
            Assert.Contains(definition.Options, option => option.Role == role && option.Id == "B");
            _ = definition.GetOption(role, definition.DefaultOptionId);
        }
    }

    private static string? FindRepositoryDataDirectory()
    {
        for (var directory = new DirectoryInfo(AppContext.BaseDirectory); directory is not null; directory = directory.Parent)
        {
            var candidate = Path.Combine(directory.FullName, "data");
            if (File.Exists(Path.Combine(candidate, "action_cards.json")))
            {
                return candidate;
            }
        }

        return null;
    }
}
