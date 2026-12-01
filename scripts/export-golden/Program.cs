using System.Globalization;
using System.Text.Json;
using AFYG.GameCore.Actions;
using AFYG.GameCore.Authority;
using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Endings;
using AFYG.GameCore.Projection;
using AFYG.GameCore.Rng;
using AFYG.GameCore.State;

namespace AFYG.GoldenExport;

/// <summary>
/// 从既有 C# GameCore 导出跨语言黄金快照（只读引用，不修改任何规则逻辑）。
/// 生成的文件供 web/tests/goldenMaster.test.ts 使用 TypeScript 版 GameAuthority 重放并逐回合对齐。
/// </summary>
internal static class Program
{
    private static readonly JsonSerializerOptions JsonOut = new() { WriteIndented = false };

    private static GameConfig _config = null!;

    private static string _outputDir = string.Empty;

    private static int Main(string[] args)
    {
        _outputDir = Path.GetFullPath(args.Length > 0 ? args[0] : Path.Combine("web", "tests", "fixtures", "golden"));
        Directory.CreateDirectory(_outputDir);
        _config = GameConfig.LoadDefault();

        ExportRngReference();

        Export(BuildGolden("g01", "全超时推进（seed=20261127，无操作）", Standard3(20261127), TimeoutRun));
        Export(BuildGolden("g02", "全超时推进（seed=1001，无操作）", Standard3(1001), TimeoutRun));
        Export(BuildGolden("g03", "全超时推进（seed=2026，无操作）", Standard3(2026), TimeoutRun));
        Export(BuildGolden("g04", "全超时推进（seed=424242，无操作）", Standard3(424242), TimeoutRun));
        Export(BuildGolden("g05", "全超时推进（seed=999999，无操作）", Standard3(999999), TimeoutRun));
        Export(BuildGolden("g06", "脚本化三方意图（seed=20261127，P-01/C-01/T-01）", Standard3(20261127, "P-01", "C-01", "T-01"), ScriptedRun));
        Export(BuildGolden("g07", "脚本化三方意图（seed=1001，P-02/C-02/T-02）", Standard3(1001, "P-02", "C-02", "T-02"), ScriptedRun));
        Export(BuildGolden("g08", "脚本化三方意图（seed=2026，P-03/C-03/T-03）", Standard3(2026, "P-03", "C-03", "T-03"), ScriptedRun));
        Export(BuildGolden("g09", "极端场景：SAN 归零提前休学熔断 END-2A（seed=777）", Standard3(777), EarlyCollapseRun));
        Export(BuildGolden("g10", "极端场景：高分强改志愿锁死分支（seed=888）", Standard3(888), ForceLockRun));

        Console.WriteLine($"golden snapshots written to {_outputDir}");
        return 0;
    }

    private static MatchSetup Standard3(int seed, string parent = "P-01", string child = "C-01", string teacher = "T-01") =>
        MatchSetup.CreateStandard3(seed, parent, child, teacher);

    private static Dictionary<string, object?> BuildGolden(string id, string description, MatchSetup setup, Action<Runner> play)
    {
        var runner = new Runner(setup);
        runner.Start();
        play(runner);

        return new Dictionary<string, object?>
        {
            ["id"] = id,
            ["description"] = description,
            ["seed"] = setup.Seed,
            ["mode"] = setup.Mode.ToString(),
            ["players"] = setup.Players
                .Select(static player => new Dictionary<string, object?>
                {
                    ["id"] = player.Id.Value,
                    ["role"] = player.Role.ToString(),
                    ["family"] = FamilyName(player.Family),
                    ["archetypeId"] = player.ArchetypeId,
                })
                .ToArray(),
            ["steps"] = runner.Steps,
            ["snapshots"] = runner.Snapshots,
        };
    }

    private static void Export(Dictionary<string, object?> golden)
    {
        var path = Path.Combine(_outputDir, $"{golden["id"]}.json");
        File.WriteAllText(path, JsonSerializer.Serialize(golden, JsonOut));
    }

    // ---------------- 场景驱动 ----------------

    private static void AcknowledgeAll(Runner runner)
    {
        foreach (var player in runner.State.Players.Values)
        {
            runner.Submit(player.Id, new Acknowledge(), new Dictionary<string, object?> { ["intent"] = "acknowledge" });
        }
    }

    private static void TimeoutRun(Runner runner)
    {
        AcknowledgeAll(runner);

        for (var guard = 0; guard < 400; guard++)
        {
            if (runner.State.Node == NodeId.R13 && runner.State.EpilogueStage == EpilogueStage.Echo)
            {
                return;
            }

            runner.Advance(3_600_000);
        }

        throw new InvalidOperationException("超时推进未在预期步数内抵达 R13 回响阶段。");
    }

    private static void ScriptedRun(Runner runner)
    {
        AcknowledgeAll(runner);

        for (var guard = 0; guard < 4000; guard++)
        {
            if (runner.State.Node == NodeId.R13)
            {
                break;
            }

            switch (runner.State.Phase)
            {
                case TurnPhase.System:
                    SystemStep(runner);
                    break;
                case TurnPhase.Communication:
                    CommunicationStep(runner);
                    break;
                case TurnPhase.SecretAction:
                    SecretActionStep(runner);
                    break;
                case TurnPhase.Aftermath:
                    AftermathStep(runner);
                    break;
                case null:
                    runner.Advance(1000);
                    break;
                default:
                    runner.Advance(3_600_000);
                    break;
            }
        }

        EpilogueRun(runner, forceLock: false);
    }

    private static void SystemStep(Runner runner)
    {
        foreach (var player in runner.State.Players.Values.ToArray())
        {
            var ledger = runner.State.CurrentTurn;
            if (ledger?.NodeEventId is { } nodeEventId && HasOption(nodeEventId, player.Role, "B"))
            {
                runner.Submit(player.Id, new ChooseEventOption(nodeEventId, "B"), new Dictionary<string, object?>
                {
                    ["intent"] = "chooseEventOption",
                    ["eventId"] = nodeEventId,
                    ["optionId"] = "B",
                });
            }

            if (ledger?.RandomEventId is { } randomEventId)
            {
                var optionId = player.Role == Role.Parent ? "A" : "B";
                if (HasOption(randomEventId, player.Role, optionId))
                {
                    runner.Submit(player.Id, new ChooseEventOption(randomEventId, optionId), new Dictionary<string, object?>
                    {
                        ["intent"] = "chooseEventOption",
                        ["eventId"] = randomEventId,
                        ["optionId"] = optionId,
                    });
                }
            }

            runner.Submit(player.Id, new Acknowledge(), new Dictionary<string, object?> { ["intent"] = "acknowledge" });
        }
    }

    private static void CommunicationStep(Runner runner)
    {
        var round = (int)runner.State.Node;
        var parentCard = (round % 4) switch
        {
            0 => "CARD_ATK_05",
            1 => "CARD_COMP_06",
            2 => "CARD_ATK_01",
            _ => "CARD_ICE_BREAK_P",
        };
        var parentChannel = parentCard == "CARD_COMP_06" ? Channel.TrackB : Channel.TrackA;
        TryPlay(runner, new PlayerId(0), parentCard, parentChannel);
        TryPlay(runner, new PlayerId(2), "CARD_GUILT_07", Channel.TrackB);

        foreach (var player in runner.State.Players.Values.ToArray())
        {
            runner.Submit(player.Id, new EndCommunication(), new Dictionary<string, object?> { ["intent"] = "endCommunication" });
        }
    }

    private static void TryPlay(Runner runner, PlayerId player, string cardId, Channel channel)
    {
        runner.Submit(player, new PlayScriptCard(cardId, channel, []), new Dictionary<string, object?>
        {
            ["intent"] = "playScriptCard",
            ["cardId"] = cardId,
            ["channel"] = channel.ToString(),
            ["phraseParts"] = Array.Empty<string>(),
        });
    }

    private static void SecretActionStep(Runner runner)
    {
        var odd = (int)runner.State.Node % 2 == 1;

        LockOrEmpty(runner, new PlayerId(0), odd
            ? [Slot("ACT-P01", CardPlacement.Hidden, 1), Slot("ACT-P04", CardPlacement.Open, 1)]
            : [Slot("ACT-P02", CardPlacement.Hidden, 1), Slot("ACT-P04", CardPlacement.Open, 1), Slot("ACT-P04", CardPlacement.Open, 1)]);

        LockOrEmpty(runner, new PlayerId(1), odd
            ? [Slot("ACT-C02", CardPlacement.Hidden, 1), Slot("ACT-C01", CardPlacement.Open, 2)]
            : [Slot("ACT-C10", CardPlacement.Open, 1), Slot("ACT-C10", CardPlacement.Open, 1), Slot("ACT-C10", CardPlacement.Open, 1)]);

        LockOrEmpty(runner, new PlayerId(2), odd
            ? [Slot("ACT-T01", CardPlacement.Open, 1), Slot("ACT-T12", CardPlacement.Open, 1), Slot("ACT-T01", CardPlacement.Open, 1)]
            : [Slot("ACT-T01", CardPlacement.Open, 1), Slot("ACT-T01", CardPlacement.Open, 1), Slot("ACT-T01", CardPlacement.Open, 1)]);
    }

    private static ActionSlotEntry Slot(string cardId, CardPlacement placement, int apCost, int? tutorTierK = null) =>
        new(cardId, placement, apCost, tutorTierK);

    private static void LockOrEmpty(Runner runner, PlayerId player, IReadOnlyList<ActionSlotEntry> slots)
    {
        var result = runner.Submit(player, new LockActions(slots), LockDto(slots));
        if (!result.IsAccepted)
        {
            runner.Submit(player, new LockActions([]), LockDto([]));
        }
    }

    private static Dictionary<string, object?> LockDto(IReadOnlyList<ActionSlotEntry> slots) => new()
    {
        ["intent"] = "lockActions",
        ["slots"] = slots
            .Select(static slot => new Dictionary<string, object?>
            {
                ["cardId"] = slot.CardId,
                ["placement"] = slot.Placement.ToString(),
                ["apCost"] = slot.ApCost,
                ["tutorTierK"] = slot.TutorTierK,
            })
            .ToArray(),
    };

    private static void AftermathStep(Runner runner)
    {
        var child = runner.State.GetChild(FamilyId.A);
        var hasDiary = runner.State.DiaryEntries.Any(entry => entry.Node == runner.State.Node && entry.Player == child.Id);
        if (!hasDiary)
        {
            var entryId = $"diary-{runner.State.Node}";
            runner.Submit(child.Id, new WriteDiary(entryId), new Dictionary<string, object?>
            {
                ["intent"] = "writeDiary",
                ["entryId"] = entryId,
            });
        }

        foreach (var player in runner.State.Players.Values.ToArray())
        {
            runner.Submit(player.Id, new ProceedToNextNode(), new Dictionary<string, object?> { ["intent"] = "proceedToNextNode" });
        }
    }

    private static void EarlyCollapseRun(Runner runner)
    {
        AcknowledgeAll(runner);

        runner.Advance(3_600_000); // System -> Communication
        runner.Advance(3_600_000); // Communication -> SecretAction
        runner.PatchInt(1, "child.san", 0);
        runner.Advance(3_600_000); // SecretAction -> RevealAndResolution（结算）
        runner.Advance(3_600_000); // RevealAndResolution 结束：SAN = 0 熔断直通 R13
        runner.Advance(11_000); // ScoreReveal -> VolunteerLockIn

        if (runner.State.EpilogueStage == EpilogueStage.VolunteerLockIn)
        {
            runner.Submit(new PlayerId(1), new SubmitVolunteerOption(true), new Dictionary<string, object?>
            {
                ["intent"] = "submitVolunteerOption",
                ["optionSelf"] = true,
            });
        }

        runner.Advance(3_600_000); // 一路到 Echo
    }

    private static void ForceLockRun(Runner runner)
    {
        AcknowledgeAll(runner);

        // 与 EndingsTests.RunToR12Aftermath 同构：孩子全程 3 张喘息、老师维持大盘、家长空过，
        // 让主角存活并停在 R12 余韵后，再抬高数值进入高分/强改志愿分支。
        for (var guard = 0; guard < 400; guard++)
        {
            if (runner.State.Node == NodeId.R12 && runner.State.Phase == TurnPhase.Aftermath)
            {
                break;
            }

            if (runner.State.Node == NodeId.R13)
            {
                throw new InvalidOperationException("喘息跑法未能存活到 R12。");
            }

            runner.Advance(3_600_000); // System -> Communication
            runner.Advance(3_600_000); // Communication -> SecretAction
            LockOrEmpty(runner, new PlayerId(0), []);
            LockOrEmpty(runner, new PlayerId(1),
            [
                Slot("ACT-C10", CardPlacement.Open, 1),
                Slot("ACT-C10", CardPlacement.Open, 1),
                Slot("ACT-C10", CardPlacement.Open, 1),
            ]);
            LockOrEmpty(runner, new PlayerId(2),
            [
                Slot("ACT-T01", CardPlacement.Open, 1),
                Slot("ACT-T01", CardPlacement.Open, 1),
                Slot("ACT-T01", CardPlacement.Open, 1),
            ]);
            runner.Advance(3_600_000); // Reveal -> Exam
            runner.Advance(3_600_000); // Exam -> Aftermath

            if (runner.State.Node == NodeId.R12)
            {
                break;
            }

            runner.Advance(3_600_000); // Aftermath -> 下一回合 System
        }

        PatchAllWin(runner);
        runner.Advance(3_600_000); // R12 Aftermath -> R13 ScoreReveal
        runner.Advance(11_000); // ScoreReveal -> VolunteerLockIn

        if (runner.State.EpilogueStage == EpilogueStage.VolunteerLockIn)
        {
            runner.Submit(new PlayerId(1), new SubmitVolunteerOption(true), new Dictionary<string, object?>
            {
                ["intent"] = "submitVolunteerOption",
                ["optionSelf"] = true,
            });
            runner.Submit(new PlayerId(2), new EndorseVolunteer(true), new Dictionary<string, object?>
            {
                ["intent"] = "endorseVolunteer",
                ["respectStudent"] = true,
            });
            runner.Submit(new PlayerId(0), new ForceLockVolunteer(), new Dictionary<string, object?>
            {
                ["intent"] = "forceLockVolunteer",
            });
        }

        runner.Advance(3_600_000);
    }

    private static void PatchAllWin(Runner runner)
    {
        runner.PatchInt(1, "child.san", 70);
        runner.PatchInt(1, "child.self", 70);
        runner.PatchInt(1, "child.sta", 80);
        runner.PatchInt(1, "child.trustP", 70);
        runner.PatchInt(1, "child.trustT", 70);
        runner.PatchInt(1, "child.trauma", 1);
        runner.PatchInt(1, "child.aca", 620);
        runner.PatchDecimal(0, "parent.fundK", "20");
        runner.PatchInt(0, "parent.anxP", 40);
        runner.PatchInt(0, "parent.empP", 70);
        runner.PatchInt(0, "parent.extP", 40);
        runner.PatchInt(2, "teacher.kpiT", 70);
        runner.PatchInt(2, "teacher.burnoutT", 30);
        runner.PatchInt(2, "teacher.idealT", 60);
    }

    private static void EpilogueRun(Runner runner, bool forceLock)
    {
        if (runner.State.Node != NodeId.R13)
        {
            return;
        }

        runner.Advance(11_000);

        if (runner.State.EpilogueStage != EpilogueStage.VolunteerLockIn || runner.State.EarlyCollapse)
        {
            runner.Advance(3_600_000);
            return;
        }

        runner.Submit(new PlayerId(1), new SubmitVolunteerOption(true), new Dictionary<string, object?>
        {
            ["intent"] = "submitVolunteerOption",
            ["optionSelf"] = true,
        });

        var teacher = runner.State.GetTeacher().Teacher!;
        runner.Submit(new PlayerId(2), new EndorseVolunteer(teacher.IdealT >= 50), new Dictionary<string, object?>
        {
            ["intent"] = "endorseVolunteer",
            ["respectStudent"] = teacher.IdealT >= 50,
        });

        if (forceLock)
        {
            runner.Submit(new PlayerId(0), new ForceLockVolunteer(), new Dictionary<string, object?>
            {
                ["intent"] = "forceLockVolunteer",
            });
        }

        runner.Advance(3_600_000);
    }

    private static bool HasOption(string eventId, Role role, string optionId)
    {
        var definition = _config.NodeEvents.Concat(_config.RandomEvents)
            .FirstOrDefault(candidate => string.Equals(candidate.Id, eventId, StringComparison.Ordinal));
        return definition is not null && definition.Options.Any(option => option.Role == role && option.Id == optionId);
    }

    // ---------------- RNG 参考序列 ----------------

    private static void ExportRngReference()
    {
        var seeds = new[] { 20261127, 1, -5, 2147483647, -2147483648 };
        var streams = new[] { "turn", "event" };
        var payload = new List<Dictionary<string, object?>>();

        foreach (var seed in seeds)
        {
            foreach (var stream in streams)
            {
                var doublesRng = SeededRng.Create(seed, stream);
                var doubles = new double[20];
                for (var index = 0; index < doubles.Length; index++)
                {
                    doubles[index] = doublesRng.NextDouble();
                }

                var intsRng = SeededRng.Create(seed, stream);
                var ints = new int[20];
                for (var index = 0; index < ints.Length; index++)
                {
                    ints[index] = intsRng.Next(-10, 10);
                }

                payload.Add(new Dictionary<string, object?>
                {
                    ["seed"] = seed,
                    ["stream"] = stream,
                    ["nextDouble"] = doubles,
                    ["next"] = ints,
                });
            }
        }

        File.WriteAllText(
            Path.Combine(_outputDir, "rng_reference.json"),
            JsonSerializer.Serialize(payload, JsonOut));
    }

    private static string FamilyName(FamilyId family) =>
        family.Value == 0 ? "-" : ((char)('A' + family.Value - 1)).ToString();

    // ---------------- 运行器与快照 ----------------

    private sealed class Runner
    {
        public Runner(MatchSetup setup) => Authority = new GameAuthority(setup);

        public GameAuthority Authority { get; }

        public AuthoritativeGameState State => Authority.State;

        public List<Dictionary<string, object?>> Steps { get; } = [];

        public List<Dictionary<string, object?>> Snapshots { get; } = [];

        public void Start()
        {
            Authority.Start();
            Steps.Add(new Dictionary<string, object?> { ["kind"] = "start" });
            Capture();
        }

        public IntentResult Submit(PlayerId player, PlayerIntent intent, Dictionary<string, object?> dto)
        {
            var result = Authority.Submit(player, intent);
            Steps.Add(new Dictionary<string, object?>
            {
                ["kind"] = "submit",
                ["player"] = player.Value,
                ["intent"] = dto,
                ["accepted"] = result.IsAccepted,
                ["reason"] = result.Reason,
            });
            Capture();
            return result;
        }

        public void Advance(long deltaMs)
        {
            Authority.Advance(TimeSpan.FromMilliseconds(deltaMs));
            Steps.Add(new Dictionary<string, object?>
            {
                ["kind"] = "advance",
                ["deltaMs"] = deltaMs,
            });
            Capture();
        }

        public void PatchInt(int playerId, string field, int value) => Patch(playerId, field, value.ToString(CultureInfo.InvariantCulture));

        public void PatchDecimal(int playerId, string field, string value) => Patch(playerId, field, value);

        private void Patch(int playerId, string field, string value)
        {
            var player = State.GetPlayer(new PlayerId(playerId));
            switch (field)
            {
                case "child.aca":
                    player.Child!.Academic.Aca = int.Parse(value, CultureInfo.InvariantCulture);
                    break;
                case "child.mod":
                    player.Child!.Academic.Mod = int.Parse(value, CultureInfo.InvariantCulture);
                    break;
                case "child.san":
                    player.Child!.San = int.Parse(value, CultureInfo.InvariantCulture);
                    break;
                case "child.self":
                    player.Child!.Self = int.Parse(value, CultureInfo.InvariantCulture);
                    break;
                case "child.sta":
                    player.Child!.Sta = int.Parse(value, CultureInfo.InvariantCulture);
                    break;
                case "child.trustP":
                    player.Child!.TrustP = int.Parse(value, CultureInfo.InvariantCulture);
                    break;
                case "child.trustT":
                    player.Child!.TrustT = int.Parse(value, CultureInfo.InvariantCulture);
                    break;
                case "child.trauma":
                    player.Child!.Trauma = int.Parse(value, CultureInfo.InvariantCulture);
                    break;
                case "parent.fundK":
                    player.Parent!.FundK = decimal.Parse(value, CultureInfo.InvariantCulture);
                    break;
                case "parent.anxP":
                    player.Parent!.AnxP = int.Parse(value, CultureInfo.InvariantCulture);
                    break;
                case "parent.empP":
                    player.Parent!.EmpP = int.Parse(value, CultureInfo.InvariantCulture);
                    break;
                case "parent.extP":
                    player.Parent!.ExtP = int.Parse(value, CultureInfo.InvariantCulture);
                    break;
                case "teacher.kpiT":
                    player.Teacher!.KpiT = int.Parse(value, CultureInfo.InvariantCulture);
                    break;
                case "teacher.burnoutT":
                    player.Teacher!.BurnoutT = int.Parse(value, CultureInfo.InvariantCulture);
                    break;
                case "teacher.idealT":
                    player.Teacher!.IdealT = int.Parse(value, CultureInfo.InvariantCulture);
                    break;
                default:
                    throw new ArgumentOutOfRangeException(nameof(field), field, "未支持的补丁字段。");
            }

            Steps.Add(new Dictionary<string, object?>
            {
                ["kind"] = "patch",
                ["playerId"] = playerId,
                ["field"] = field,
                ["value"] = value,
            });
            Capture();
        }

        private void Capture()
        {
            Snapshots.Add(new Dictionary<string, object?>
            {
                ["stepIndex"] = Steps.Count - 1,
                ["state"] = StateSnapshot(State),
            });
        }
    }

    private static Dictionary<string, object?> StateSnapshot(AuthoritativeGameState state)
    {
        var projection = new StateProjection(state, new FilterEngine());

        return new Dictionary<string, object?>
        {
            ["node"] = state.Node.ToString(),
            ["phase"] = state.Phase?.ToString(),
            ["epilogueStage"] = state.EpilogueStage?.ToString(),
            ["gameTimeMs"] = (long)state.GameTime.TotalMilliseconds,
            ["phaseDeadlineMs"] = state.PhaseDeadline is { } deadline ? (long)deadline.TotalMilliseconds : null,
            ["revision"] = state.Revision,
            ["earlyCollapse"] = state.EarlyCollapse,
            ["endingId"] = state.EndingId?.ToString(),
            ["scoreGaokao"] = state.ScoreGaokao,
            ["volunteer"] = state.Volunteer is { } volunteer
                ? new Dictionary<string, object?>
                {
                    ["earlyCollapse"] = volunteer.EarlyCollapse,
                    ["optionSelfSubmitted"] = volunteer.OptionSelfSubmitted,
                    ["parentForceLocked"] = volunteer.ParentForceLocked,
                }
                : null,
            ["verdict"] = VerdictSnapshot(state.Verdict),
            ["volunteerDraftSelf"] = state.VolunteerDraftSelf,
            ["volunteerForceLocked"] = state.VolunteerForceLocked,
            ["teacherEndorsedRespect"] = state.TeacherEndorsedRespect,
            ["echoCardIds"] = state.EchoCardIds.ToArray(),
            ["kpiBelowRedlineTurns"] = state.KpiBelowRedlineTurns,
            ["readyPlayers"] = state.ReadyPlayers.Select(static player => player.Value).OrderBy(static value => value).ToArray(),
            ["dropoutFamilies"] = state.DropoutFamilies.Select(FamilyName).OrderBy(static name => name, StringComparer.Ordinal).ToArray(),
            ["alertLevels"] = FamilyIds(state).Select(family => new Dictionary<string, object?>
            {
                ["family"] = FamilyName(family),
                ["level"] = state.GetAlertLevel(family),
            }).ToArray(),
            ["backupPhoneUses"] = FamilyIds(state).Select(family => new Dictionary<string, object?>
            {
                ["family"] = FamilyName(family),
                ["uses"] = state.BackupPhoneUses(family),
            }).ToArray(),
            ["eventTriggers"] = _config.RandomEvents
                .Select(static definition => definition.Id)
                .Where(id => state.EventTriggerCount(id) > 0)
                .Select(id => new Dictionary<string, object?>
                {
                    ["id"] = id,
                    ["count"] = state.EventTriggerCount(id),
                })
                .ToArray(),
            ["diaryEntries"] = state.DiaryEntries.Select(static entry => new Dictionary<string, object?>
            {
                ["node"] = entry.Node.ToString(),
                ["player"] = entry.Player.Value,
                ["entryId"] = entry.EntryId,
                ["gameTimeMs"] = (long)entry.GameTime.TotalMilliseconds,
            }).ToArray(),
            ["truthTimelineLength"] = state.TruthTimeline.Count,
            ["players"] = state.Players.Values.Select(PlayerSnapshot).ToArray(),
            ["currentTurn"] = state.CurrentTurn is { } ledger ? TurnSnapshot(ledger) : null,
            ["views"] = state.Players.Keys
                .Select(key => (object?)JsonSerializer.SerializeToElement(projection.ProjectFor(key), GameProtocol.Json))
                .ToArray(),
        };
    }

    private static IEnumerable<FamilyId> FamilyIds(AuthoritativeGameState state) =>
        state.Players.Values
            .Where(static player => player.Family != FamilyId.None)
            .Select(static player => player.Family)
            .Distinct()
            .OrderBy(static family => family.Value);

    private static Dictionary<string, object?> PlayerSnapshot(PlayerTruthState player) => new()
    {
        ["id"] = player.Id.Value,
        ["role"] = player.Role.ToString(),
        ["family"] = FamilyName(player.Family),
        ["archetypeId"] = player.ArchetypeId,
        ["child"] = player.Child is { } child
            ? new Dictionary<string, object?>
            {
                ["aca"] = child.Academic.Aca,
                ["rank"] = child.Academic.Rank,
                ["mod"] = child.Academic.Mod,
                ["san"] = child.San,
                ["self"] = child.Self,
                ["sta"] = child.Sta,
                ["trustP"] = child.TrustP,
                ["trustT"] = child.TrustT,
                ["trauma"] = child.Trauma,
            }
            : null,
        ["parent"] = player.Parent is { } parent
            ? new Dictionary<string, object?>
            {
                ["fundK"] = parent.FundK.ToString(CultureInfo.InvariantCulture),
                ["salaryPerRoundK"] = parent.SalaryPerRoundK.ToString(CultureInfo.InvariantCulture),
                ["anxP"] = parent.AnxP,
                ["empP"] = parent.EmpP,
                ["extP"] = parent.ExtP,
            }
            : null,
        ["teacher"] = player.Teacher is { } teacher
            ? new Dictionary<string, object?>
            {
                ["kpiT"] = teacher.KpiT,
                ["burnoutT"] = teacher.BurnoutT,
                ["idealT"] = teacher.IdealT,
                ["attnT"] = teacher.AttnT,
            }
            : null,
    };

    private static Dictionary<string, object?> TurnSnapshot(TurnLedger ledger) => new()
    {
        ["node"] = ledger.Node.ToString(),
        ["nodeEventId"] = ledger.NodeEventId,
        ["randomEventId"] = ledger.RandomEventId,
        ["eventChoices"] = ledger.EventChoices.ToDictionary(
            static pair => pair.Key,
            static pair => pair.Value.ToDictionary(
                static inner => inner.Key.Value.ToString(CultureInfo.InvariantCulture),
                static inner => inner.Value)),
        ["communication"] = ledger.Communication.ToDictionary(
            static pair => pair.Key.Value.ToString(CultureInfo.InvariantCulture),
            static pair => new Dictionary<string, object?>
            {
                ["valuedCards"] = pair.Value.ValuedCards,
                ["nonValuedMessages"] = pair.Value.NonValuedMessages,
                ["totalMessages"] = pair.Value.TotalMessages,
                ["lastSentAtMs"] = pair.Value.LastSentAt is { } last ? (long)last.TotalMilliseconds : null,
            }),
        ["messages"] = ledger.Messages.Select(static message => new Dictionary<string, object?>
        {
            ["id"] = message.Id,
            ["sender"] = message.Sender.Value,
            ["channel"] = message.Channel.ToString(),
            ["recipients"] = message.Recipients.Select(static recipient => recipient.Value).ToArray(),
            ["scriptCardId"] = message.ScriptCardId,
            ["phraseParts"] = message.PhraseParts.ToArray(),
            ["distortion"] = message.Distortion.ToDictionary(
                static pair => pair.Key.Value.ToString(CultureInfo.InvariantCulture),
                static pair => pair.Value.ToString()),
        }).ToArray(),
        ["examReports"] = ledger.ExamReports.ToDictionary(
            static pair => FamilyName(pair.Key),
            static pair => new Dictionary<string, object?>
            {
                ["aca"] = pair.Value.Aca,
                ["acaDelta"] = pair.Value.AcaDelta,
                ["mod"] = pair.Value.Mod,
                ["rank"] = pair.Value.Rank,
                ["linSiyuanAca"] = pair.Value.LinSiyuanAca,
                ["linSiyuanRank"] = pair.Value.LinSiyuanRank,
            }),
        ["childBaselines"] = ledger.ChildBaselines.ToDictionary(
            static pair => FamilyName(pair.Key),
            static pair => new Dictionary<string, object?>
            {
                ["aca"] = pair.Value.Academic.Aca,
                ["rank"] = pair.Value.Academic.Rank,
                ["mod"] = pair.Value.Academic.Mod,
                ["san"] = pair.Value.San,
                ["self"] = pair.Value.Self,
                ["sta"] = pair.Value.Sta,
                ["trustP"] = pair.Value.TrustP,
                ["trustT"] = pair.Value.TrustT,
                ["trauma"] = pair.Value.Trauma,
            }),
        ["teacherBaseline"] = ledger.TeacherBaseline is { } teacher
            ? new Dictionary<string, object?>
            {
                ["kpiT"] = teacher.KpiT,
                ["burnoutT"] = teacher.BurnoutT,
                ["idealT"] = teacher.IdealT,
                ["attnT"] = teacher.AttnT,
            }
            : null,
        ["academics"] = ledger.Academics.ToDictionary(
            static pair => FamilyName(pair.Key),
            static pair => new Dictionary<string, object?>
            {
                ["studyAp"] = pair.Value.StudyAp,
                ["restAp"] = pair.Value.RestAp,
                ["tutorK"] = pair.Value.TutorK.ToString(CultureInfo.InvariantCulture),
                ["classAp"] = pair.Value.ClassAp,
                ["focusAp"] = pair.Value.FocusAp,
                ["lifeAp"] = pair.Value.LifeAp,
                ["extraAca"] = pair.Value.ExtraAca,
                ["extraMod"] = pair.Value.ExtraMod,
                ["tutorFrustrated"] = pair.Value.TutorFrustrated,
            }),
        ["conflicts"] = ledger.Conflicts.Select(static conflict => new Dictionary<string, object?>
        {
            ["conflict"] = conflict.Conflict.ToString(),
            ["actor"] = conflict.Actor.Value,
            ["cardId"] = conflict.CardId,
            ["outcome"] = conflict.Outcome,
        }).ToArray(),
    };

    private static Dictionary<string, object?>? VerdictSnapshot(EndingVerdict? verdict) => verdict is null
        ? null
        : new Dictionary<string, object?>
        {
            ["round"] = verdict.Round.ToString(),
            ["phase"] = verdict.Phase,
            ["scoreGaokao"] = verdict.ScoreGaokao,
            ["verdicts"] = new Dictionary<string, object?>
            {
                ["WIN_C"] = verdict.Verdicts.WinChild,
                ["WIN_P"] = verdict.Verdicts.WinParent,
                ["parentWinTrack"] = verdict.Verdicts.ParentWinTrack.ToString(),
                ["WIN_T"] = verdict.Verdicts.WinTeacher,
            },
            ["winCombination"] = verdict.WinCombination.ToString(),
            ["endingSpectrum"] = verdict.EndingSpectrum.ToString(),
            ["endingId"] = verdict.EndingId.ToString(),
            ["truthTimelineUnlocked"] = verdict.TruthTimelineUnlocked,
        };
}
