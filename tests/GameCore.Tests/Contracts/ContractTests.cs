using AFYG.GameCore.Contracts;
using AFYG.GameCore.Governance;
using AFYG.GameCore.Projection;
using Xunit;

namespace AFYG.GameCore.Tests.Contracts;

/// <summary>对照 README 第 4 节《统一设计契约》校验代码中的常量表。</summary>
public sealed class ContractTests
{
    [Fact]
    public void Timeline_has_14_nodes_of_which_12_are_standard_rounds()
    {
        Assert.Equal(Timeline.NodeCount, Enum.GetValues<NodeId>().Length);
        Assert.Equal(Timeline.RoundCount, Timeline.Rounds.Count);
        Assert.Equal(NodeId.R1, Timeline.Rounds[0]);
        Assert.Equal(NodeId.R12, Timeline.Rounds[^1]);
        Assert.False(NodeId.R0.RunsTurnPhases());
        Assert.False(NodeId.R13.RunsTurnPhases());
        Assert.All(Timeline.Rounds, static node => Assert.True(node.RunsTurnPhases()));
    }

    [Fact]
    public void Node_names_and_acts_match_the_contract()
    {
        Assert.Equal("序幕·原生烙印建卡", NodeId.R0.GetStandardName());
        Assert.Equal("高一下分科/选科", NodeId.R3.GetStandardName());
        Assert.Equal("高一下期末（第一次家长会风暴）", NodeId.R4.GetStandardName());
        Assert.Equal("高三一模", NodeId.R10.GetStandardName());
        Assert.Equal("终章·高考放榜与志愿博弈", NodeId.R13.GetStandardName());

        Assert.Equal(Act.Prologue, NodeId.R0.GetAct());
        Assert.Equal(Act.SeniorOne, NodeId.R1.GetAct());
        Assert.Equal(Act.SeniorOne, NodeId.R4.GetAct());
        Assert.Equal(Act.SeniorTwo, NodeId.R8.GetAct());
        Assert.Equal(Act.SeniorThree, NodeId.R12.GetAct());
        Assert.Equal(Act.Epilogue, NodeId.R13.GetAct());
    }

    [Fact]
    public void There_are_six_phases_in_contract_order()
    {
        Assert.Equal(PhaseRules.PhaseCount, PhaseRules.All.Count);

        for (var index = 0; index < PhaseRules.PhaseCount; index++)
        {
            Assert.Equal((TurnPhase)(index + 1), PhaseRules.All[index].Phase);
        }

        Assert.Equal(TurnPhase.System, PhaseRules.All[0].Phase);
        Assert.Equal(TurnPhase.Communication, PhaseRules.All[1].Phase);
        Assert.Equal(TurnPhase.SecretAction, PhaseRules.All[2].Phase);
        Assert.Equal(TurnPhase.RevealAndResolution, PhaseRules.All[3].Phase);
        Assert.Equal(TurnPhase.ExamAndRanking, PhaseRules.All[4].Phase);
        Assert.Equal(TurnPhase.Aftermath, PhaseRules.All[5].Phase);
        Assert.Equal("System Phase", PhaseRules.Get(TurnPhase.System).EnglishName);
        Assert.Equal("Aftermath Phase", PhaseRules.Get(TurnPhase.Aftermath).EnglishName);
    }

    [Theory]
    [InlineData(TurnPhase.System, 20)]
    [InlineData(TurnPhase.Communication, 90)]
    [InlineData(TurnPhase.SecretAction, 60)]
    [InlineData(TurnPhase.RevealAndResolution, 15)]
    [InlineData(TurnPhase.ExamAndRanking, 20)]
    [InlineData(TurnPhase.Aftermath, 20)]
    public void Effective_timeout_matches_adjudicated_D01_baseline(TurnPhase phase, int expectedSeconds)
    {
        Assert.Equal(expectedSeconds, (int)PhaseRules.GetTimeout(NodeId.R1, phase).TotalSeconds);
    }

    [Theory]
    [InlineData(NodeId.R3, 30)]
    [InlineData(NodeId.R7, 30)]
    [InlineData(NodeId.R10, 30)]
    [InlineData(NodeId.R2, 20)]
    public void System_phase_extends_to_30s_on_branch_nodes_R3_R7_R10(NodeId node, int expectedSeconds)
    {
        Assert.Equal(expectedSeconds, (int)PhaseRules.GetTimeout(node, TurnPhase.System).TotalSeconds);
    }

    [Fact]
    public void R4_parent_meeting_extends_communication_to_120s()
    {
        Assert.Equal(120, (int)PhaseRules.GetTimeout(NodeId.R4, TurnPhase.Communication).TotalSeconds);
    }

    [Fact]
    public void There_are_16_core_attributes_plus_ATTN_T_as_the_17th()
    {
        Assert.Equal(16, Stats.CoreAttributeCount);
        Assert.Equal(17, Stats.TotalCount);
        Assert.Equal(17, Enum.GetValues<StatCode>().Length);
        Assert.Equal(17, Stats.All.Count);

        Assert.Equal(StatDomain.Common, StatCode.ACA.Get().Domain);
        Assert.Equal(StatDomain.Child, StatCode.TRAUMA.Get().Domain);
        Assert.Equal(StatDomain.Parent, StatCode.EXT_P.Get().Domain);
        Assert.Equal(StatDomain.Teacher, StatCode.ATTN_T.Get().Domain);
    }

    [Theory]
    [InlineData(StatCode.ACA, "学业实力", 460, 0, 750)]
    [InlineData(StatCode.MOD, "考试发挥修正", 0, -50, 30)]
    [InlineData(StatCode.SAN, "心理防线", 80, 0, 100)]
    [InlineData(StatCode.SELF, "自我认同", 55, 0, 100)]
    [InlineData(StatCode.STA, "精力值", 80, 0, 100)]
    [InlineData(StatCode.TRUST_P, "亲子信任", 60, 0, 100)]
    [InlineData(StatCode.TRUST_T, "师生信任", 50, 0, 100)]
    [InlineData(StatCode.TRAUMA, "创伤烙印", 0, 0, 10)]
    [InlineData(StatCode.ANX_P, "社会体面/攀比焦虑", 40, 0, 100)]
    [InlineData(StatCode.EMP_P, "愧疚与共情", 35, 0, 100)]
    [InlineData(StatCode.EXT_P, "外部生存压力", 40, 0, 100)]
    [InlineData(StatCode.KPI_T, "教学绩效", 55, 0, 100)]
    [InlineData(StatCode.BURNOUT_T, "职业倦怠/外部压迫", 35, 0, 100)]
    [InlineData(StatCode.IDEAL_T, "教育初心", 55, 0, 100)]
    [InlineData(StatCode.ATTN_T, "关注配额", 3, 0, 3)]
    public void Stat_definition_matches_the_contract(StatCode code, string chineseName, int initial, int min, int max)
    {
        var definition = code.Get();

        Assert.Equal(chineseName, definition.ChineseName);
        Assert.Equal((decimal)initial, definition.InitialValue);
        Assert.Equal((decimal)min, definition.Min);
        Assert.Equal((decimal)max, definition.Max);
    }

    [Fact]
    public void Rank_is_derived_and_FUND_has_no_strict_bounds()
    {
        Assert.Null(StatCode.RANK.Get().InitialValue);
        Assert.Equal(40m, StatCode.FUND.Get().InitialValue);
        Assert.Null(StatCode.FUND.Get().Min);
        Assert.Null(StatCode.FUND.Get().Max);
        Assert.Equal(StatCode.ACA, Stats.OfDomain(StatDomain.Common)[0]);
        Assert.Equal(750m, StatCode.ACA.Clamp(999m));
        Assert.Equal(30m, StatCode.MOD.Clamp(45m));
    }

    [Fact]
    public void Score_lines_are_560_635_685()
    {
        Assert.Equal(560, Rules.ScoreLines.FirstTier);
        Assert.Equal(635, Rules.ScoreLines.C985);
        Assert.Equal(685, Rules.ScoreLines.Top2);
    }

    [Fact]
    public void Twelve_endings_cover_all_eight_win_combinations()
    {
        Assert.Equal(8, Enum.GetValues<WinCombination>().Length);
        Assert.Equal(12, Enum.GetValues<EndingId>().Length);
        Assert.Equal(12, EndingCatalog.All.Count);
        Assert.Equal(8, EndingCatalog.All.Select(static ending => ending.WinCombination).Distinct().Count());

        Assert.Equal(WinCombination.Comb1_AllWin, EndingId.END_1.Get().WinCombination);
        Assert.Equal(WinCombination.Comb2_AllLose, EndingId.END_2A.Get().WinCombination);
        Assert.Equal(WinCombination.Comb2_AllLose, EndingId.END_2C.Get().WinCombination);
        Assert.Equal(WinCombination.Comb3_ChildOnly, EndingId.END_3.Get().WinCombination);
        Assert.Equal(WinCombination.Comb4_ParentOnly, EndingId.END_4.Get().WinCombination);
        Assert.Equal(WinCombination.Comb5_TeacherOnly, EndingId.END_5B.Get().WinCombination);
        Assert.Equal(WinCombination.Comb6_ParentTeacher, EndingId.END_6B.Get().WinCombination);
        Assert.Equal(WinCombination.Comb7_ChildParent, EndingId.END_7.Get().WinCombination);
        Assert.Equal(WinCombination.Comb8_ChildTeacher, EndingId.END_8.Get().WinCombination);

        Assert.Equal(EndingSpectrum.S, EndingId.END_1.Get().Spectrum);
        Assert.Equal(EndingSpectrum.S, EndingId.END_8.Get().Spectrum);
        Assert.Equal(EndingSpectrum.A, EndingId.END_6A.Get().Spectrum);
        Assert.Equal(EndingSpectrum.B, EndingId.END_7.Get().Spectrum);
        Assert.Equal(EndingSpectrum.C, EndingId.END_2B.Get().Spectrum);

        Assert.Equal("不完美的和解", EndingId.END_1.Get().Title);
        Assert.Equal("破窗", EndingId.END_8.Get().Title);
    }

    [Theory]
    [InlineData(true, true, true, WinCombination.Comb1_AllWin)]
    [InlineData(false, false, false, WinCombination.Comb2_AllLose)]
    [InlineData(true, false, false, WinCombination.Comb3_ChildOnly)]
    [InlineData(false, true, false, WinCombination.Comb4_ParentOnly)]
    [InlineData(false, false, true, WinCombination.Comb5_TeacherOnly)]
    [InlineData(false, true, true, WinCombination.Comb6_ParentTeacher)]
    [InlineData(true, true, false, WinCombination.Comb7_ChildParent)]
    [InlineData(true, false, true, WinCombination.Comb8_ChildTeacher)]
    public void Three_verdicts_map_to_a_win_combination(bool winChild, bool winParent, bool winTeacher, WinCombination expected)
    {
        Assert.Equal(expected, EndingCatalog.ToWinCombination(winChild, winParent, winTeacher));
    }

    [Fact]
    public void Channels_split_into_standard_and_extended()
    {
        Assert.Equal(7, Enum.GetValues<Channel>().Length);
        Assert.Equal(3, Channels.Standard.Count);
        Assert.Equal(4, Channels.Extended.Count);
        Assert.Contains(Channel.TrackAHome, Channels.Extended);
        Assert.Equal("家校微信私聊", Channel.TrackB.GetChineseName());
        Assert.Equal("独立家庭客厅公屏", Channel.TrackAHome.GetChineseName());
    }

    [Fact]
    public void Governance_rules_match_adjudicated_baseline()
    {
        Assert.Equal(TimeSpan.FromSeconds(5), GovernanceRules.Heartbeat.UnstableAfter);
        Assert.Equal(TimeSpan.FromSeconds(15), GovernanceRules.Heartbeat.TakeoverAfter);
        Assert.Equal(TimeSpan.FromSeconds(180), GovernanceRules.Heartbeat.ReconnectWindow);
        Assert.Equal(2, GovernanceRules.Heartbeat.RehydratedRoundCount);

        Assert.Equal(1, GovernanceRules.Afk.TempTakeoverStrike);
        Assert.Equal(2, GovernanceRules.Afk.StrikeThreshold);

        Assert.Equal(0, GovernanceRules.TrustScore.Min);
        Assert.Equal(100, GovernanceRules.TrustScore.Max);
        Assert.Equal(4, GovernanceRules.TrustScore.MaxLikeBonusPerMatch);
        Assert.Equal(0, GovernanceRules.TrustScore.Clamp(-10));
        Assert.Equal(100, GovernanceRules.TrustScore.Clamp(120));

        Assert.Equal(2, GovernanceRules.ScriptCardRateLimit.MaxValuedCardsPerRound);
        Assert.Equal(2, GovernanceRules.ScriptCardRateLimit.MaxNonValuedMessagesPerRound);
        Assert.Equal(4, GovernanceRules.ScriptCardRateLimit.MaxTotalMessagesPerRound);
        Assert.Equal(TimeSpan.FromSeconds(3), GovernanceRules.ScriptCardRateLimit.Cooldown);

        var payload = new RehydrationPayload(
            new ParentView { Round = NodeId.R4, Phase = "Aftermath" },
            [],
            [new RoundPhaseLog(NodeId.R3, TurnPhase.ExamAndRanking, "成绩区间 515~540")]);
        Assert.Single(payload.RecentPhaseLogs!);
    }

    [Fact]
    public void Vision_matrix_marks_each_faction_own_stats_transparent()
    {
        Assert.All(Stats.OfDomain(StatDomain.Parent), stat => Assert.Equal(Visibility.Transparent, VisionMatrix.Get(stat, Role.Parent)));
        Assert.All(Stats.OfDomain(StatDomain.Teacher), stat => Assert.Equal(Visibility.Transparent, VisionMatrix.Get(stat, Role.Teacher)));

        foreach (var stat in Stats.OfDomain(StatDomain.Child))
        {
            Assert.Equal(Visibility.Transparent, VisionMatrix.Get(stat, Role.Child));
        }

        Assert.Equal(Visibility.Blackbox, VisionMatrix.Get(StatCode.FUND, Role.Child));
        Assert.Equal(Visibility.Blackbox, VisionMatrix.Get(StatCode.SELF, Role.Parent));
        Assert.Equal(Visibility.Blackbox, VisionMatrix.Get(StatCode.TRAUMA, Role.Teacher));
        Assert.Equal(Visibility.BlurredTagged, VisionMatrix.Get(StatCode.SAN, Role.Parent));
        Assert.Equal(Visibility.Delayed, VisionMatrix.Get(StatCode.RANK, Role.Parent));
        Assert.Equal(Visibility.Blackbox, VisionMatrix.Get(StatCode.MOD, Role.Parent));
    }
}
