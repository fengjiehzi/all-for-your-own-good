using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Numerics;
using AFYG.GameCore.Rng;
using AFYG.GameCore.State;
using AFYG.GameCore.TurnFlow;

namespace AFYG.GameCore.Actions;

/// <summary>一项指标的增减量。</summary>
public readonly record struct StatDelta(StatCode Code, decimal Delta);

/// <summary>一张被翻开的行动牌及其出牌人。</summary>
/// <param name="Player">出牌人。</param>
/// <param name="Entry">卡槽记录。</param>
public sealed record RevealEntry(PlayerId Player, ActionSlotEntry Entry);

/// <summary>
/// 翻牌与冲突结算（docs/01 §4）。全部在权威端执行。
/// 顺序：结算阶段 1 的事件盲选 → 汇总行动牌参数 → 按 P1→P4 顺位判定 C-01–C-08 →
/// 套 STA/SAN/SELF 公式并叠加直接增量，ACA/MOD 增量暂存给阶段 5。
/// 10 秒对质 QTE 尚未建模：冲突按各分支的默认结果即时结算并写入账本。
/// </summary>
public static class ActionResolver
{
    /// <summary>按 P1→P4 顺位排出翻牌顺序；同顺位按玩家编号，保证同种子可复现。</summary>
    public static IReadOnlyList<RevealEntry> OrderReveals(IReadOnlyDictionary<PlayerId, SecretPlan> plans, GameConfig config)
    {
        ArgumentNullException.ThrowIfNull(plans);
        ArgumentNullException.ThrowIfNull(config);

        var entries = new List<RevealEntry>();
        foreach (var plan in plans.Values)
        {
            foreach (var entry in plan.Entries)
            {
                entries.Add(new RevealEntry(plan.Player, entry));
            }
        }

        return [.. entries
            .OrderBy(entry => config.GetActionCard(entry.Entry.CardId).Priority)
            .ThenBy(static entry => entry.Player.Value)
            .ThenBy(static entry => entry.Entry.CardId, StringComparer.Ordinal)];
    }

    /// <summary>结算整回合的明置翻牌：事件、行动牌、冲突与孩子身心状态。</summary>
    public static void ResolveTurn(AuthoritativeGameState state, GameConfig config, IGameRng rng, TurnLedger ledger)
    {
        ArgumentNullException.ThrowIfNull(state);
        ArgumentNullException.ThrowIfNull(config);
        ArgumentNullException.ThrowIfNull(rng);
        ArgumentNullException.ThrowIfNull(ledger);

        new TurnResolution(state, config, rng, ledger).Run();
    }

    /// <summary>单个家庭在本回合的行动参数与暂存增量。</summary>
    private sealed class FamilyTurn
    {
        public int StudyAp { get; set; }

        public int RestAp { get; set; }

        public decimal TutorK { get; set; }

        public decimal RentK { get; set; }

        public bool Overtime { get; set; }

        public int ClassAp { get; set; }

        public int FocusAp { get; set; }

        public int LifeAp { get; set; }

        public int ExtraAca { get; set; }

        public int ExtraMod { get; set; }

        public bool TutorFrustrated { get; set; }

        public HashSet<string> ParentTags { get; } = new(StringComparer.Ordinal);

        public HashSet<string> ChildTags { get; } = new(StringComparer.Ordinal);

        /// <summary>本回合直接生效（公式之外）的增减项。</summary>
        public List<StatDelta> Direct { get; } = [];

        public TurnAcademicInput ToInput() =>
            new(StudyAp, RestAp, TutorK, ClassAp, FocusAp, LifeAp, ExtraAca, ExtraMod, TutorFrustrated);
    }

    private sealed class TurnResolution
    {
        private readonly AuthoritativeGameState _state;
        private readonly GameConfig _config;
        private readonly IGameRng _rng;
        private readonly TurnLedger _ledger;
        private readonly Dictionary<FamilyId, FamilyTurn> _turns = [];
        private readonly List<StatDelta> _teacherDirect = [];
        private readonly HashSet<string> _teacherTags = new(StringComparer.Ordinal);

        public TurnResolution(AuthoritativeGameState state, GameConfig config, IGameRng rng, TurnLedger ledger)
        {
            _state = state;
            _config = config;
            _rng = rng;
            _ledger = ledger;
        }

        public void Run()
        {
            var families = StatRouting.Families(_state);
            foreach (var family in families)
            {
                _turns[family] = new FamilyTurn();
                if (_state.FindFamilyMember(family, Role.Child)?.Child is { } child)
                {
                    _ledger.ChildBaselines[family] = child.DeepCopy();
                }
            }

            _ledger.TeacherBaseline = _state.GetTeacher().Teacher!.DeepCopy();

            ApplyEventChoices(families);
            AggregatePlans(families);
            ResolveConflicts(families);
            SettleEconomics(families);
            SettlePhysicalAndMental(families);

            foreach (var delta in _teacherDirect)
            {
                StatAccess.Apply(_state.GetTeacher(), delta);
            }

            foreach (var family in families)
            {
                _ledger.Academics[family] = _turns[family].ToInput();
            }
        }

        /// <summary>把本回合所有人的事件盲选结果折算成增减项（ACA/MOD 暂存到阶段 5）。</summary>
        private void ApplyEventChoices(IReadOnlyList<FamilyId> families)
        {
            foreach (var eventId in new[] { _ledger.NodeEventId, _ledger.RandomEventId })
            {
                if (eventId is null)
                {
                    continue;
                }

                var definition = FindEvent(eventId);
                foreach (var player in _state.Players.Values)
                {
                    var optionId = _ledger.GetChoice(eventId, player.Id);
                    var option = definition.Options.FirstOrDefault(candidate =>
                        candidate.Role == player.Role && string.Equals(candidate.Id, optionId, StringComparison.Ordinal));
                    if (option is null)
                    {
                        continue;
                    }

                    foreach (var delta in option.Deltas)
                    {
                        if (player.Role == Role.Teacher)
                        {
                            if (Stats.Get(delta.Code).Domain == StatDomain.Teacher)
                            {
                                _teacherDirect.Add(delta);
                                continue;
                            }

                            foreach (var family in families)
                            {
                                Collect(family, delta);
                            }

                            continue;
                        }

                        if (_turns.ContainsKey(player.Family))
                        {
                            Collect(player.Family, delta);
                        }
                    }
                }
            }
        }

        /// <summary>汇总三方方案：孩子学习/休息点、家长补习档位与加班、老师大盘与关注配额，同时收集牌面增量。</summary>
        private void AggregatePlans(IReadOnlyList<FamilyId> families)
        {
            var teacherPlan = _state.SecretPlans.GetValueOrDefault(_state.GetTeacher().Id);
            var teacherAggregate = new FamilyTurn();
            if (teacherPlan is not null)
            {
                foreach (var slot in teacherPlan.Entries)
                {
                    var card = _config.GetActionCard(slot.CardId);
                    _teacherTags.Add(card.ConflictTag ?? string.Empty);
                    teacherAggregate.ClassAp += card.ClassAp;
                    teacherAggregate.FocusAp += card.FocusAp;
                    teacherAggregate.LifeAp += card.LifeAp;
                    foreach (var delta in card.Deltas)
                    {
                        if (Stats.Get(delta.Code).Domain == StatDomain.Teacher)
                        {
                            _teacherDirect.Add(delta);
                            continue;
                        }

                        foreach (var family in families)
                        {
                            Collect(family, delta);
                        }
                    }
                }
            }

            foreach (var family in families)
            {
                var turn = _turns[family];
                turn.ClassAp = teacherAggregate.ClassAp;
                turn.FocusAp = teacherAggregate.FocusAp;
                turn.LifeAp = teacherAggregate.LifeAp;

                var parent = _state.FindFamilyMember(family, Role.Parent);
                if (parent is not null && _state.SecretPlans.GetValueOrDefault(parent.Id) is { } parentPlan)
                {
                    foreach (var slot in parentPlan.Entries)
                    {
                        var card = _config.GetActionCard(slot.CardId);
                        turn.ParentTags.Add(card.ConflictTag ?? string.Empty);
                        turn.RentK += card.RentK;
                        turn.Overtime |= card.Overtime;
                        if (string.Equals(card.Id, "ACT-P03", StringComparison.Ordinal))
                        {
                            turn.TutorK = Math.Max(turn.TutorK, slot.TutorTierK ?? card.TutorTierK);
                        }

                        foreach (var delta in card.Deltas)
                        {
                            Collect(family, delta);
                        }
                    }
                }

                var child = _state.FindFamilyMember(family, Role.Child);
                if (child is not null && _state.SecretPlans.GetValueOrDefault(child.Id) is { } childPlan)
                {
                    foreach (var slot in childPlan.Entries)
                    {
                        var card = _config.GetActionCard(slot.CardId);
                        turn.ChildTags.Add(card.ConflictTag ?? string.Empty);
                        turn.StudyAp += card.StudyAp;
                        turn.RestAp += card.RestAp;
                        foreach (var delta in card.Deltas)
                        {
                            Collect(family, delta);
                        }
                    }
                }
            }
        }

        /// <summary>判定 C-01–C-08 并结算冲突本身的额外修正（docs/01 §4.2）。</summary>
        private void ResolveConflicts(IReadOnlyList<FamilyId> families)
        {
            foreach (var family in families)
            {
                var turn = _turns[family];
                var parent = _state.FindFamilyMember(family, Role.Parent);
                var child = _state.FindFamilyMember(family, Role.Child)?.Child;
                if (parent?.Parent is not { } parentTruth || child is null)
                {
                    continue;
                }

                var parentId = parent.Id;

                if (Has(turn.ParentTags, "P1_Probe") && Has(turn.ChildTags, "P2_Feign"))
                {
                    ResolveFeign(family, child, parentId);
                }

                if (Has(turn.ParentTags, "P1_Probe") && Has(turn.ChildTags, "P3_Study"))
                {
                    Collect(family, new StatDelta(StatCode.EMP_P, 6));
                    Collect(family, new StatDelta(StatCode.ANX_P, -4));
                    if (!Has(turn.ParentTags, "P4_Nurture"))
                    {
                        Collect(family, new StatDelta(StatCode.STA, -5));
                        turn.ExtraMod -= 3;
                    }

                    _ledger.Conflicts.Add(new ConflictRecord(ConflictId.C_02, parentId, "ACT-P01", "撞上真刷题（误伤）"));
                }

                if ((Has(turn.ParentTags, "P1_Probe") || Has(turn.ParentTags, "P1_Purge")) && (Has(turn.ChildTags, "P3_Hobby") || Has(turn.ChildTags, "P2_Diary")))
                {
                    ResolveSeizure(family, parentTruth, Has(turn.ParentTags, "P1_Purge"), parentId);
                }

                if (Has(turn.ParentTags, "P1_Probe") && Has(turn.ChildTags, "P4_Rest"))
                {
                    ResolveRestMisread(family, parentTruth, parentId);
                }

                if (Has(turn.ParentTags, "P1_Confiscate") && Has(turn.ChildTags, "P2_BackupPhone"))
                {
                    ResolveBackupPhone(family, turn, parentId);
                }

                if (Has(turn.ParentTags, "P1_Confiscate") && (Has(turn.ChildTags, "P2_Diary") || Has(turn.ChildTags, "P3_PeerAsk")))
                {
                    Collect(family, new StatDelta(StatCode.SELF, -8));
                    Collect(family, new StatDelta(StatCode.TRUST_P, -12));
                    Collect(family, new StatDelta(StatCode.SAN, -6));
                    Collect(family, new StatDelta(StatCode.EMP_P, 4));
                    _ledger.Conflicts.Add(new ConflictRecord(ConflictId.C_06, parentId, "ACT-P02", "空挥没收（尊严受损）"));
                }

                if (Has(turn.ParentTags, "P3_Tutor") && (Has(turn.ChildTags, "P3_NumbObey") || Has(turn.ChildTags, "P3_Silence")))
                {
                    turn.TutorFrustrated = true;
                    Collect(family, new StatDelta(StatCode.STA, -12));
                    Collect(family, new StatDelta(StatCode.SAN, -8));
                    Collect(family, new StatDelta(StatCode.ANX_P, 15));
                    Collect(family, new StatDelta(StatCode.EXT_P, 8));
                    _ledger.Conflicts.Add(new ConflictRecord(ConflictId.C_07, parentId, "ACT-P03", "消极拒收（提分折损）"));
                }

                if (Has(turn.ParentTags, "P1_Alliance") && Has(_teacherTags, "P1_Complain") && Has(turn.ChildTags, "P2_Stealth"))
                {
                    ResolveStealth(family, parentTruth, child, parentId);
                }
            }
        }

        private void ResolveFeign(FamilyId family, ChildTruth child, PlayerId parentId)
        {
            var success = child.TrustP >= 40 && _state.GetAlertLevel(family) == 0;
            if (!success)
            {
                success = _rng.NextDouble() >= 0.65;
            }

            if (success)
            {
                Collect(family, new StatDelta(StatCode.ANX_P, -5));
                Collect(family, new StatDelta(StatCode.SAN, 2));
                _ledger.Conflicts.Add(new ConflictRecord(ConflictId.C_01, parentId, "ACT-P01", "伪装成功"));
                return;
            }

            Collect(family, new StatDelta(StatCode.SAN, -12));
            Collect(family, new StatDelta(StatCode.SELF, -8));
            Collect(family, new StatDelta(StatCode.TRUST_P, -15));
            Collect(family, new StatDelta(StatCode.TRAUMA, 1));
            Collect(family, new StatDelta(StatCode.ANX_P, 12));
            Collect(family, new StatDelta(StatCode.EMP_P, -10));
            _state.RaiseAlertLevel(family);
            _ledger.Conflicts.Add(new ConflictRecord(ConflictId.C_01, parentId, "ACT-P01", "当场识破"));
        }

        private void ResolveSeizure(FamilyId family, ParentTruth parent, bool purged, PlayerId parentId)
        {
            var half = parent.EmpP >= 60;
            var scale = half ? 0.5m : 1m;
            Collect(family, new StatDelta(StatCode.SAN, -16 * scale));
            Collect(family, new StatDelta(StatCode.SELF, -15 * scale));
            Collect(family, new StatDelta(StatCode.TRUST_P, -18 * scale));
            Collect(family, new StatDelta(StatCode.ANX_P, 14 * scale));
            if (!half)
            {
                Collect(family, new StatDelta(StatCode.TRAUMA, purged ? 2 : 1));
            }

            _ledger.Conflicts.Add(new ConflictRecord(ConflictId.C_03, parentId, purged ? "ACT-P05" : "ACT-P01", half ? "手停在半空（伤害减半）" : "当场没收"));
        }

        private void ResolveRestMisread(FamilyId family, ParentTruth parent, PlayerId parentId)
        {
            if (parent.AnxP >= 60)
            {
                Collect(family, new StatDelta(StatCode.SAN, -10));
                Collect(family, new StatDelta(StatCode.TRUST_P, -10));
                Collect(family, new StatDelta(StatCode.STA, -14));
                _ledger.Conflicts.Add(new ConflictRecord(ConflictId.C_04, parentId, "ACT-P01", "误读偷懒（回血失效）"));
                return;
            }

            if (parent.EmpP >= 50)
            {
                Collect(family, new StatDelta(StatCode.STA, 4));
                Collect(family, new StatDelta(StatCode.TRUST_P, 8));
                Collect(family, new StatDelta(StatCode.EMP_P, 5));
                _ledger.Conflicts.Add(new ConflictRecord(ConflictId.C_04, parentId, "ACT-P01", "替孩子关灯（微光）"));
            }
        }

        private void ResolveBackupPhone(FamilyId family, FamilyTurn turn, PlayerId parentId)
        {
            var probe = Has(turn.ParentTags, "P1_Probe");
            var exposed = _state.BackupPhoneUses(family) > 0 || probe
                ? _rng.NextDouble() < 0.5
                : false;
            _state.RecordBackupPhoneUse(family);

            if (!exposed)
            {
                Collect(family, new StatDelta(StatCode.ANX_P, -6));
                Collect(family, new StatDelta(StatCode.STA, -8));
                turn.ExtraMod -= 4;
                _ledger.Conflicts.Add(new ConflictRecord(ConflictId.C_05, parentId, "ACT-P02", "瞒天过海"));
                return;
            }

            Collect(family, new StatDelta(StatCode.TRUST_P, -20));
            Collect(family, new StatDelta(StatCode.SAN, -15));
            Collect(family, new StatDelta(StatCode.TRAUMA, 1));
            _state.SetAlertLevel(family, 2);
            _ledger.Conflicts.Add(new ConflictRecord(ConflictId.C_05, parentId, "ACT-P02", "双机暴露"));
        }

        private void ResolveStealth(FamilyId family, ParentTruth parent, ChildTruth child, PlayerId parentId)
        {
            var probability = 0.55;
            if (child.Self >= 60)
            {
                probability += 0.10;
            }

            probability -= 0.15 * _state.GetAlertLevel(family);
            if (parent.AnxP >= 70)
            {
                probability -= 0.15;
            }

            if (_turns[family].Overtime || parent.ExtP >= 65)
            {
                probability += 0.15;
            }

            probability = Math.Clamp(probability, 0.15, 0.90);

            if (_rng.NextDouble() < probability)
            {
                Collect(family, new StatDelta(StatCode.TRUST_P, -10));
                Collect(family, new StatDelta(StatCode.SAN, -6));
                _ledger.Conflicts.Add(new ConflictRecord(ConflictId.C_08, parentId, "ACT-P06", "截获合谋"));
                return;
            }

            Collect(family, new StatDelta(StatCode.TRUST_P, -15));
            Collect(family, new StatDelta(StatCode.ANX_P, 12));
            Collect(family, new StatDelta(StatCode.SAN, -10));
            _state.RaiseAlertLevel(family);
            _ledger.Conflicts.Add(new ConflictRecord(ConflictId.C_08, parentId, "ACT-P06", "当场抓包"));
        }

        /// <summary>补习费、陪读租金与加班收入在出牌后结算（阶段 1 只结算工资与刚性开销）。</summary>
        private void SettleEconomics(IReadOnlyList<FamilyId> families)
        {
            foreach (var family in families)
            {
                var parent = _state.FindFamilyMember(family, Role.Parent)?.Parent;
                if (parent is null)
                {
                    continue;
                }

                var turn = _turns[family];
                parent.FundK -= turn.TutorK + turn.RentK;
                if (turn.Overtime)
                {
                    parent.FundK += 4m;
                    StatAccess.Apply(_state.FindFamilyMember(family, Role.Parent)!, new StatDelta(StatCode.EXT_P, -3));
                }
            }
        }

        /// <summary>套 STA/SAN/SELF 公式（读取期初快照），再叠加公式之外的直接增量。</summary>
        private void SettlePhysicalAndMental(IReadOnlyList<FamilyId> families)
        {
            foreach (var family in families)
            {
                var child = _state.FindFamilyMember(family, Role.Child)?.Child;
                if (child is null || !_ledger.ChildBaselines.TryGetValue(family, out var baseline))
                {
                    continue;
                }

                var turn = _turns[family];
                child.Sta = StatFormulas.StaminaAfterRound(turn.StudyAp, turn.RestAp, turn.TutorK, baseline, _state.Node);
                child.San = StatFormulas.SanityAfterRound(baseline, turn.StudyAp, turn.RestAp, turn.TutorK, rawRelationalPressure: 0m);
                child.Self = StatFormulas.SelfAfterRound(baseline, turn.RestAp, forcedComplianceDelta: 0m);

                foreach (var delta in turn.Direct)
                {
                    StatRouting.Apply(_state, family, delta);
                }
            }
        }

        /// <summary>收拢一条增减项：老师域单独一次结算，ACA/MOD 暂存到阶段 5，其余留待公式之后叠加。</summary>
        private void Collect(FamilyId family, StatDelta delta)
        {
            if (Stats.Get(delta.Code).Domain == StatDomain.Teacher)
            {
                _teacherDirect.Add(delta);
                return;
            }

            var turn = _turns[family];
            switch (delta.Code)
            {
                case StatCode.ACA:
                    turn.ExtraAca += (int)delta.Delta;
                    return;
                case StatCode.MOD:
                    turn.ExtraMod += (int)delta.Delta;
                    return;
                default:
                    turn.Direct.Add(delta);
                    return;
            }
        }

        private EventDefinition FindEvent(string eventId) =>
            _config.NodeEvents.Concat(_config.RandomEvents)
                .FirstOrDefault(definition => string.Equals(definition.Id, eventId, StringComparison.Ordinal))
            ?? throw new ConfigException($"未定义的事件：{eventId}");

        private static bool Has(HashSet<string> tags, string tag) => tags.Contains(tag);
    }
}
