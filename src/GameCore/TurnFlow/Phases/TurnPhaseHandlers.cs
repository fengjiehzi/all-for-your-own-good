using AFYG.GameCore.Actions;
using AFYG.GameCore.Authority;
using AFYG.GameCore.Communication;
using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Events;
using AFYG.GameCore.Npc;
using AFYG.GameCore.Numerics;
using AFYG.GameCore.Projection;
using AFYG.GameCore.State;

namespace AFYG.GameCore.TurnFlow.Phases;

/// <summary>
/// 阶段 1 · 通报与外部压迫（docs/01 §3.2、docs/03 §3.4、docs/05 §0）。
/// 发放工资与刚性开销、注入外部压力、播报固定节点事件并抽取随机事件，三方在本阶段完成 A/B 盲选。
/// </summary>
public sealed class SystemPhaseHandler() : TurnPhaseHandler(TurnPhase.System)
{
    /// <inheritdoc />
    public override void OnEntered(TurnPhaseContext context)
    {
        var state = context.State;
        var ledger = state.CurrentTurn ?? throw new InvalidOperationException("阶段 1 缺少回合账本。");
        ledger.NodeEventId = EventDeck.GetNodeEvent(state.Node, context.Config);
        ledger.RandomEventId = EventDeck.DrawRandomEvent(state, context.Config, context.Rng);

        foreach (var family in StatRouting.Families(state))
        {
            if (state.FindFamilyMember(family, Role.Parent)?.Parent is not { } parent)
            {
                continue;
            }

            var inDebt = parent.FundK < Rules.Parent.FundDebtBelow;
            parent.FundK = StatFormulas.FundAfterRound(parent, tutorK: 0m, rentK: 0m, overtime: false, inDebt, state.Node);
            parent.ExtP = StatFormulas.ExternalPressureAfterRound(parent, inDebt: false, state.Node);

            foreach (var delta in ReferenceEngine.ApplyPressure(state, context.Config, family))
            {
                StatRouting.Apply(state, family, delta);
            }
        }

        state.Touch();
    }

    /// <inheritdoc />
    public override IntentResult OnIntent(PlayerId player, PlayerIntent intent, TurnPhaseContext context)
    {
        var state = context.State;
        var ledger = state.CurrentTurn;
        if (ledger is null)
        {
            return IntentResult.Reject("当前回合账本不存在。");
        }

        if (state.FindPlayer(player) is not { } truth)
        {
            return IntentResult.Reject($"对局中不存在玩家 {player}。");
        }

        switch (intent)
        {
            case ChooseEventOption choose:
                if (!IsCurrentEvent(ledger, choose.EventId))
                {
                    return IntentResult.Reject($"事件 {choose.EventId} 不属于本回合。");
                }

                if (!HasOption(context.Config, choose.EventId, truth.Role, choose.OptionId))
                {
                    return IntentResult.Reject($"事件 {choose.EventId} 没有 {truth.Role} 的 {choose.OptionId} 分支。");
                }

                ledger.SetChoice(choose.EventId, player, choose.OptionId);
                return IntentResult.Ok;

            case Acknowledge:
                FillDefaults(ledger, context.Config, player, truth.Role);
                return IntentResult.Ok;

            default:
                return IntentResult.Reject($"{intent.GetType().Name} 不是阶段 1 的合法意图。");
        }
    }

    /// <inheritdoc />
    public override void OnTimeout(TurnPhaseContext context) => FillDefaultsForAll(context);

    /// <inheritdoc />
    public override void OnCompleted(TurnPhaseContext context) => FillDefaultsForAll(context);

    private static void FillDefaultsForAll(TurnPhaseContext context)
    {
        var ledger = context.State.CurrentTurn;
        if (ledger is null)
        {
            return;
        }

        foreach (var player in context.State.Players.Values)
        {
            FillDefaults(ledger, context.Config, player.Id, player.Role);
        }
    }

    private static void FillDefaults(TurnLedger ledger, GameConfig config, PlayerId player, Role role)
    {
        foreach (var eventId in new[] { ledger.NodeEventId, ledger.RandomEventId })
        {
            if (eventId is null || ledger.GetChoice(eventId, player) is not null)
            {
                continue;
            }

            var definition = FindEvent(config, eventId);
            ledger.SetChoice(eventId, player, definition.DefaultOptionId);
        }
    }

    private static bool IsCurrentEvent(TurnLedger ledger, string eventId) =>
        string.Equals(ledger.NodeEventId, eventId, StringComparison.Ordinal)
        || string.Equals(ledger.RandomEventId, eventId, StringComparison.Ordinal);

    private static bool HasOption(GameConfig config, string eventId, Role role, string optionId)
    {
        var definition = FindEvent(config, eventId);
        return definition.Options.Any(option => option.Role == role && string.Equals(option.Id, optionId, StringComparison.Ordinal));
    }

    private static EventDefinition FindEvent(GameConfig config, string eventId) =>
        config.NodeEvents.Concat(config.RandomEvents).FirstOrDefault(nodeEvent => string.Equals(nodeEvent.Id, eventId, StringComparison.Ordinal))
        ?? throw new ConfigException($"未定义的事件：{eventId}");
}

/// <summary>
/// 阶段 2 · 双轨沟通与试探（docs/04 §3、§4）。
/// 校验轨道收发权限、话术卡前置条件与分层限流（D-02：带数值话术卡 2 张 + 无数值贴纸/短语 2 次，
/// 总消息 4 条，单次冷却 3s），把消息按收件人路由并结算牌面 <see cref="ScriptCardDefinition.Deltas"/>。
/// 手牌抽取尚未建模：本阶段直接以角色、轨道与前置条件作为出牌门槛。
/// </summary>
public sealed class CommunicationPhaseHandler() : TurnPhaseHandler(TurnPhase.Communication)
{
    private const int ValuedCardLimit = 2;

    private const int NonValuedMessageLimit = 2;

    private const int TotalMessageLimit = 4;

    private const int UnansweredTrackBPenalty = 3;

    private static readonly TimeSpan Cooldown = TimeSpan.FromSeconds(3);

    private static readonly FilterEngine Filter = new();

    /// <summary>校验并路由一条话术卡消息。</summary>
    public override IntentResult OnIntent(PlayerId player, PlayerIntent intent, TurnPhaseContext context)
    {
        var state = context.State;
        if (state.CurrentTurn is not { } ledger)
        {
            return IntentResult.Reject("当前回合账本不存在。");
        }

        if (state.FindPlayer(player) is not { } sender)
        {
            return IntentResult.Reject($"对局中不存在玩家 {player}。");
        }

        return intent switch {
            EndCommunication => IntentResult.Ok,
            PlayScriptCard play => Play(play, sender, ledger, context),
            _ => IntentResult.Reject($"{intent.GetType().Name} 不是阶段 2 的合法意图。"),
        };
    }

    /// <summary>阶段结束时切断输入：家长在轨道 B 发过话而老师零回复，记一次「未回复」（家长 ANX_P +3）。</summary>
    public override void OnCompleted(TurnPhaseContext context)
    {
        var state = context.State;
        if (state.CurrentTurn is not { } ledger)
        {
            return;
        }

        var teacher = state.GetTeacher();
        foreach (var parent in state.Players.Values.Where(static player => player.Role == Role.Parent))
        {
            var asked = ledger.Messages.Any(message => message.Sender == parent.Id && message.Channel == Channel.TrackB);
            var answered = ledger.Messages.Any(message =>
                message.Sender == teacher.Id && message.Channel == Channel.TrackB && message.Recipients.Contains(parent.Id));
            if (asked && !answered)
            {
                StatAccess.Apply(parent, new StatDelta(StatCode.ANX_P, UnansweredTrackBPenalty));
            }
        }
    }

    private static IntentResult Play(PlayScriptCard intent, PlayerTruthState sender, TurnLedger ledger, TurnPhaseContext context)
    {
        var state = context.State;
        if (state.ReadyPlayers.Contains(sender.Id))
        {
            return IntentResult.Reject("已点「结束沟通」，本阶段不能再发言。");
        }

        var definition = context.Config.ScriptCards.FirstOrDefault(card => string.Equals(card.Id, intent.CardId, StringComparison.Ordinal));
        if (definition is null)
        {
            return IntentResult.Reject($"未定义的话术卡：{intent.CardId}。");
        }

        if (!definition.ApplicableRoles.Contains(sender.Role))
        {
            return IntentResult.Reject($"话术卡 {definition.Id} 不适用于 {sender.Role}。");
        }

        if (!definition.Channels.Contains(intent.Channel))
        {
            return IntentResult.Reject($"话术卡 {definition.Id} 不能在{intent.Channel.GetChineseName()}使用。");
        }

        if (!ChannelPolicy.CanSend(sender, intent.Channel, state.Mode))
        {
            return IntentResult.Reject($"当前身份无权在{intent.Channel.GetChineseName()}发言。");
        }

        if (!MeetsRequirements(definition, sender))
        {
            return IntentResult.Reject($"话术卡 {definition.Id} 的前置条件未满足。");
        }

        var recipients = ChannelPolicy.GetRecipients(sender, intent.Channel, state);
        if (recipients.Count == 0)
        {
            return IntentResult.Reject($"{intent.Channel.GetChineseName()}当前没有收件人。");
        }

        var usage = Usage(ledger, sender.Id);
        if (QuotaRejection(usage, definition, state.GameTime) is { } rejected)
        {
            return rejected;
        }

        ApplyEffects(context, sender, recipients, definition);

        usage.TotalMessages++;
        if (definition.IsValued)
        {
            usage.ValuedCards++;
        }
        else
        {
            usage.NonValuedMessages++;
        }

        usage.LastSentAt = state.GameTime;

        var distortion = recipients.ToDictionary(
            recipient => recipient,
            recipient => RedPenDistortion.Evaluate(sender, state.GetPlayer(recipient), state, Filter, filterPiercingActive: false));
        ledger.Messages.Add(new ChatMessage(
            ledger.Messages.Count + 1,
            sender.Id,
            intent.Channel,
            recipients,
            definition.Id,
            intent.PhraseParts) { Distortion = distortion });

        return IntentResult.Ok;
    }

    private static CommunicationUsage Usage(TurnLedger ledger, PlayerId player)
    {
        if (!ledger.Communication.TryGetValue(player, out var usage))
        {
            usage = new CommunicationUsage();
            ledger.Communication[player] = usage;
        }

        return usage;
    }

    private static IntentResult? QuotaRejection(CommunicationUsage usage, ScriptCardDefinition card, TimeSpan now)
    {
        if (usage.TotalMessages >= TotalMessageLimit)
        {
            return IntentResult.Reject($"本阶段消息已达 {TotalMessageLimit} 条上限。");
        }

        if (card.IsValued && usage.ValuedCards >= ValuedCardLimit)
        {
            return IntentResult.Reject($"带数值话术卡已达 {ValuedCardLimit} 张上限。");
        }

        if (!card.IsValued && usage.NonValuedMessages >= NonValuedMessageLimit)
        {
            return IntentResult.Reject($"无数值贴纸/短语已达 {NonValuedMessageLimit} 次上限。");
        }

        if (usage.LastSentAt is { } last && now - last < Cooldown)
        {
            return IntentResult.Reject("发送冷却 3 秒未结束。");
        }

        return null;
    }

    private static bool MeetsRequirements(ScriptCardDefinition card, PlayerTruthState sender) =>
        card.Requirements.All(group => group.AnyMatches(code => StatAccess.Read(sender, code)));

    private static void ApplyEffects(TurnPhaseContext context, PlayerTruthState sender, IReadOnlyList<PlayerId> recipients, ScriptCardDefinition card)
    {
        var state = context.State;
        IReadOnlyList<FamilyId> families = sender.Role == Role.Teacher
            ? [.. recipients
                .Select(recipient => state.GetPlayer(recipient).Family)
                .Where(static family => family != FamilyId.None)
                .Distinct()]
            : [sender.Family];

        foreach (var delta in card.Deltas)
        {
            if (Stats.Get(delta.Code).Domain == StatDomain.Teacher)
            {
                StatAccess.Apply(state.GetTeacher(), delta);
                continue;
            }

            foreach (var family in families)
            {
                StatRouting.Apply(state, family, delta);
            }
        }
    }
}

/// <summary>
/// 阶段 3 · 暗置规划（docs/01 §3.2、docs/05 §3）。
/// 校验每张牌的角色、置牌方式、AP 消耗与出牌前置条件，总消耗不得超过可用 AP
/// （基础 3 AP；孩子 STA &lt; 30 时 2 AP；老师取 ATTN_T）。
/// 超时按 D-03 保留已放卡槽，剩余空 AP 补零大额开销、零创伤的默认保守牌；
/// 「老师至少留 1 AP 给全班大盘」只是建议，未打 ACT-T01 的代价在阶段 6 结算。
/// </summary>
public sealed class SecretActionPhaseHandler() : TurnPhaseHandler(TurnPhase.SecretAction)
{
    private const string TutorCardId = "ACT-P03";

    private const string ParentFallbackCardId = "ACT-P04";

    private const string ChildFallbackCardId = "ACT-C01";

    private const string ChildExhaustedFallbackCardId = "ACT-C10";

    private const string TeacherFallbackCardId = "ACT-T01";

    /// <summary>校验并封存本回合行动方案。</summary>
    public override IntentResult OnIntent(PlayerId player, PlayerIntent intent, TurnPhaseContext context)
    {
        if (intent is not LockActions lockActions)
        {
            return IntentResult.Reject($"{intent.GetType().Name} 不是阶段 3 的合法意图。");
        }

        var state = context.State;
        if (state.CurrentTurn is null)
        {
            return IntentResult.Reject("当前回合账本不存在。");
        }

        if (state.FindPlayer(player) is not { } truth)
        {
            return IntentResult.Reject($"对局中不存在玩家 {player}。");
        }

        var budget = AvailableAp(truth);
        var spent = 0;
        foreach (var slot in lockActions.Slots)
        {
            var card = context.Config.ActionCards.FirstOrDefault(candidate => string.Equals(candidate.Id, slot.CardId, StringComparison.Ordinal));
            if (card is null)
            {
                return IntentResult.Reject($"未定义的行动牌：{slot.CardId}。");
            }

            if (card.Role != truth.Role)
            {
                return IntentResult.Reject($"行动牌 {card.Id} 不属于 {truth.Role}。");
            }

            if (slot.Placement != card.Placement)
            {
                return IntentResult.Reject($"行动牌 {card.Id} 的置牌方式应为 {card.Placement}。");
            }

            if (!TryResolveApCost(card, slot, state.Node, out var apCost, out var reason))
            {
                return IntentResult.Reject(reason);
            }

            if (slot.ApCost != apCost)
            {
                return IntentResult.Reject($"行动牌 {card.Id} 应消耗 {apCost} AP，申报 {slot.ApCost} AP。");
            }

            if (!MeetsRequirements(card, truth))
            {
                return IntentResult.Reject($"行动牌 {card.Id} 的前置条件未满足。");
            }

            if (truth.Parent is { } parent && IsDebtLocked(parent, card))
            {
                return IntentResult.Reject($"家庭资金 {parent.FundK}K 已陷入债务危机，无法再打耗钱牌 {card.Id}。");
            }

            spent += apCost;
            if (spent > budget)
            {
                return IntentResult.Reject($"本回合可用 {budget} AP，方案已超出。");
            }
        }

        state.SetSecretPlan(new SecretPlan(player, lockActions.Slots, IsLocked: true));
        return IntentResult.Ok;
    }

    /// <summary>超时兜底：保留已封存方案，未封存者按 D-03 补默认保守牌。</summary>
    public override void OnTimeout(TurnPhaseContext context)
    {
        var state = context.State;
        if (state.CurrentTurn is null)
        {
            return;
        }

        foreach (var truth in state.Players.Values)
        {
            if (state.IsPlayerFrozen(truth.Id) || state.SecretPlans.ContainsKey(truth.Id))
            {
                continue;
            }

            state.SetSecretPlan(new SecretPlan(truth.Id, FillFallback(truth, context.Config), IsLocked: true));
        }
    }

    private static int AvailableAp(PlayerTruthState player) => player.Role switch {
        Role.Child when player.Child is { Sta: < Rules.ActionPoints.ChildExhaustedBelow } => Rules.ActionPoints.ChildExhausted,
        Role.Teacher => player.Teacher?.AttnT ?? Rules.ActionPoints.Base,
        _ => Rules.ActionPoints.Base,
    };

    /// <summary>
    /// 实际 AP 消耗。ACT-P03 按补习档位计价：3K 档 1 AP，6K / 10K 档 2 AP，且 10K 档从高二（R5）起开放。
    /// </summary>
    private static bool TryResolveApCost(ActionCardDefinition card, ActionSlotEntry slot, NodeId node, out int apCost, out string reason)
    {
        apCost = card.ApCost;
        reason = string.Empty;
        if (!string.Equals(card.Id, TutorCardId, StringComparison.Ordinal))
        {
            return true;
        }

        if (slot.TutorTierK is not (3 or 6 or 10))
        {
            reason = $"{card.Id} 需要 3K / 6K / 10K 补习档位。";
            return false;
        }

        if (slot.TutorTierK == 10 && node < NodeId.R5)
        {
            reason = "10K 档从高二（R5）起开放。";
            return false;
        }

        apCost = slot.TutorTierK == 3 ? 1 : 2;
        return true;
    }

    private static bool MeetsRequirements(ActionCardDefinition card, PlayerTruthState player) =>
        card.Requirements.All(group => group.AnyMatches(code => StatAccess.Read(player, code)));

    /// <summary>债务危机（FUND &lt; 0K）时封锁固定支出型行动牌；补习费走阶段 6 的债务危机结算。</summary>
    private static bool IsDebtLocked(ParentTruth parent, ActionCardDefinition card) =>
        parent.FundK < Rules.Parent.FundDebtBelow
        && card.Deltas.Any(static delta => delta.Code == StatCode.FUND && delta.Delta < 0);

    private static IReadOnlyList<ActionSlotEntry> FillFallback(PlayerTruthState truth, GameConfig config)
    {
        var cardId = truth.Role switch {
            Role.Parent => ParentFallbackCardId,
            Role.Teacher => TeacherFallbackCardId,
            _ => truth.Child is { Sta: < Rules.ActionPoints.ChildExhaustedBelow } ? ChildExhaustedFallbackCardId : ChildFallbackCardId,
        };

        var card = config.GetActionCard(cardId);
        var budget = AvailableAp(truth);
        var slots = new List<ActionSlotEntry>();
        for (var spent = 0; spent + card.ApCost <= budget; spent += card.ApCost)
        {
            slots.Add(new ActionSlotEntry(card.Id, card.Placement, card.ApCost));
        }

        return slots;
    }
}

/// <summary>
/// 阶段 4 · 明置翻牌与冲突结算（docs/01 §4）。
/// 解封暗置槽位，按 P1→P4 顺位逐张翻牌并判定 C-01–C-08，然后套 STA/SAN/SELF 公式；
/// ACA/MOD 增量暂存到阶段 5 的成绩单结算。10 秒对质 QTE 尚未建模。
/// </summary>
public sealed class RevealPhaseHandler() : TurnPhaseHandler(TurnPhase.RevealAndResolution)
{
    /// <summary>先让连续无冲突的家庭警觉衰减，再结算整回合翻牌。</summary>
    public override void OnEntered(TurnPhaseContext context)
    {
        var state = context.State;
        if (state.CurrentTurn is not { } ledger)
        {
            return;
        }

        foreach (var family in StatRouting.Families(state))
        {
            state.DecayAlertLevel(family);
        }

        ActionResolver.ResolveTurn(state, context.Config, context.Rng, ledger);
    }
}

/// <summary>
/// 阶段 5 · 学业/大考结算（docs/03 §3.1–§3.2）。
/// 读取阶段 4 暂存的学业参数与 S<sub>t-1</sub> 快照，按 ACA → MOD → RANK 的顺序结算并落盘成绩单；
/// SAN = 0 的停摆家庭学业冻结、排名直接记 50。
/// </summary>
public sealed class ExamPhaseHandler() : TurnPhaseHandler(TurnPhase.ExamAndRanking)
{
    /// <summary>结算本回合的学业实力、发挥修正与班级排名。</summary>
    public override void OnEntered(TurnPhaseContext context)
    {
        var state = context.State;
        if (state.CurrentTurn is not { } ledger)
        {
            return;
        }

        var distribution = context.Config.GetDistribution(state.Node);
        var teacherBaseline = ledger.TeacherBaseline ?? state.GetTeacher().Teacher!.DeepCopy();

        foreach (var family in StatRouting.Families(state))
        {
            if (state.FindFamilyMember(family, Role.Child)?.Child is not { } child)
            {
                continue;
            }

            var baseline = ledger.ChildBaselines.GetValueOrDefault(family) ?? child.DeepCopy();
            var input = ledger.Academics.GetValueOrDefault(family)
                ?? new TurnAcademicInput(0, 0, 0m, 0, 0, 0, 0, 0, false);

            var collapsed = child.San == Rules.Child.SanCollapse;
            var aca = collapsed ? baseline.Academic.Aca : SettleAca(state.Node, baseline, input, teacherBaseline);
            var mod = collapsed ? 0 : Math.Clamp(StatFormulas.ExamMod(child, context.Rng) + input.ExtraMod, -50, 30);
            var rank = collapsed || aca == 0 ? 50 : StatFormulas.Rank(aca, mod, distribution);

            child.Academic.Aca = aca;
            child.Academic.Mod = mod;
            child.Academic.Rank = rank;

            ledger.ExamReports[family] = new ExamReport(
                aca,
                aca - baseline.Academic.Aca,
                mod,
                rank,
                distribution.LinSiyuanAca,
                distribution.LinSiyuanRank);
        }
    }

    private static int SettleAca(NodeId node, ChildTruth baseline, TurnAcademicInput input, TeacherTruth teacherBaseline)
    {
        var study = StatFormulas.StudyGain(input.StudyAp, baseline);
        var tutor = StatFormulas.TutorGain(input.TutorK, baseline);
        if (input.TutorFrustrated)
        {
            tutor = Math.Min(3, tutor);
        }

        var teacherGain = StatFormulas.TeacherGain(input.FocusAp, baseline, teacherBaseline);
        var value = baseline.Academic.Aca
            + study
            + tutor
            + teacherGain
            + StatFormulas.ClassGain(input.ClassAp)
            - StatFormulas.ForgettingPenalty(node)
            + input.ExtraAca;
        return Math.Clamp(value, 0, 750);
    }
}

/// <summary>
/// 阶段 6 · 余韵与认知滤镜更新（docs/01 §3.2、docs/03 §3.4–§3.5、docs/04 §2.1）。
/// 按拓扑序结算家长 ANX_P/EMP_P（期末 FUND &lt; 0K 追加 EXT_P +12）与老师 KPI_T/BURNOUT_T/IDEAL_T，
/// 并检定 KPI 连续两回合跌破校方红线（追加 BURNOUT_T +10）。
/// 滤镜等级由 <see cref="FilterEngine"/> 在裁剪视图时按当前指标现算，无需在此刷新。
/// SAN = 0 的熔断检定由状态机在本阶段结束后统一处理。
/// </summary>
public sealed class AftermathPhaseHandler() : TurnPhaseHandler(TurnPhase.Aftermath)
{
    private const int DebtShockExt = 12;

    private const int KpiWarningBurnout = 10;

    /// <summary>结算家长情绪与老师绩效/心态。</summary>
    public override void OnEntered(TurnPhaseContext context)
    {
        var state = context.State;
        if (state.CurrentTurn is not { } ledger)
        {
            return;
        }

        var teacherBaseline = ledger.TeacherBaseline ?? state.GetTeacher().Teacher!.DeepCopy();
        var classAp = 0;
        var lifeAp = 0;
        var worstRank = 0;

        foreach (var family in StatRouting.Families(state))
        {
            if (state.FindFamilyMember(family, Role.Parent)?.Parent is not { } parent)
            {
                continue;
            }

            if (ledger.Academics.TryGetValue(family, out var input))
            {
                classAp = Math.Max(classAp, input.ClassAp);
                lifeAp = Math.Max(lifeAp, input.LifeAp);
            }

            var rank = ledger.ExamReports.TryGetValue(family, out var report) ? report.Rank : 50;
            worstRank = Math.Max(worstRank, rank);

            // Step 4 的 EMP_P 读取期初 ANX_P，必须先于 ANX_P 结算。
            var empathy = StatFormulas.EmpathyAfterRound(parent, actionDelta: 0m);

            // Step 1 的期末债务冲击：FUND < 0K 时追加 EXT_P +12，随后 ANX_P 会读取其溢出部分。
            if (parent.FundK < Rules.Parent.FundDebtBelow)
            {
                parent.ExtP = Math.Clamp(parent.ExtP + DebtShockExt, 0, 100);
            }

            parent.AnxP = StatFormulas.AnxietyAfterRound(parent, rank, socialDelta: 0m, reliefDelta: 0m);
            parent.EmpP = empathy;
        }

        SettleTeacher(state, ledger, teacherBaseline, classAp, lifeAp, worstRank);
        state.Touch();
    }

    /// <summary>WriteDiary 为 0 AP 的免费动作，孩子每回合限 1 条；ProceedToNextNode 表示本阶段已就绪。</summary>
    public override IntentResult OnIntent(PlayerId player, PlayerIntent intent, TurnPhaseContext context)
    {
        var state = context.State;
        if (state.FindPlayer(player) is not { } truth)
        {
            return IntentResult.Reject($"对局中不存在玩家 {player}。");
        }

        switch (intent)
        {
            case ProceedToNextNode:
                return IntentResult.Ok;

            case WriteDiary diary:
                if (truth.Role != Role.Child)
                {
                    return IntentResult.Reject("只有孩子可以写加密日记。");
                }

                if (string.IsNullOrWhiteSpace(diary.EntryId))
                {
                    return IntentResult.Reject("日记碎片编号不能为空。");
                }

                if (state.HasDiaryEntry(state.Node, player))
                {
                    return IntentResult.Reject("本回合已写过加密日记，每回合只能写 1 条。");
                }

                state.RecordDiary(player, diary.EntryId);
                return IntentResult.Ok;

            default:
                return IntentResult.Reject($"{intent.GetType().Name} 不是阶段 6 的合法意图。");
        }
    }

    /// <summary>
    /// Step 5：KPI 读取本期排位与期初 BURNOUT_T 拖累，红线检定后再结算 BURNOUT_T，
    /// 最后用期初 BURNOUT_T 判定 IDEAL_T 侵蚀。老师身上已生效的牌面/事件增量通过当前值保留。
    /// </summary>
    private static void SettleTeacher(
        AuthoritativeGameState state,
        TurnLedger ledger,
        TeacherTruth baseline,
        int classAp,
        int lifeAp,
        int worstRank)
    {
        var teacher = state.GetTeacher().Teacher!;

        // KPI 用当前累计值 + 期初倦怠拖累；IDEAL 用当前累计值 + 期初倦怠侵蚀。
        var anchor = new TeacherTruth {
            KpiT = teacher.KpiT,
            BurnoutT = baseline.BurnoutT,
            IdealT = teacher.IdealT,
            AttnT = teacher.AttnT,
        };

        var collapsed = state.HasChildAtCollapse;
        var kpi = StatFormulas.KpiAfterRound(anchor, classAp, worstRank, collapsed);

        var burnout = StatFormulas.BurnoutAfterRound(teacher, lifeAp, eventDelta: 0m);
        if (state.RegisterKpiRedlineCheck(kpi < Rules.Teacher.KpiRedline(state.Node)))
        {
            burnout = Math.Clamp(burnout + KpiWarningBurnout, 0, 100);
        }

        teacher.KpiT = kpi;
        teacher.BurnoutT = burnout;
        teacher.IdealT = StatFormulas.IdealAfterRound(anchor, actionDelta: 0m);
    }
}

/// <summary>默认的阶段处理器装配。实现某个阶段时，只替换这里对应的那一项。</summary>
public static class TurnPhaseHandlers
{
    /// <summary>按 R1–R12 的 6 个阶段各提供一个处理器。</summary>
    public static IReadOnlyList<ITurnPhaseHandler> CreateDefault() =>
    [
        new SystemPhaseHandler(),
        new CommunicationPhaseHandler(),
        new SecretActionPhaseHandler(),
        new RevealPhaseHandler(),
        new ExamPhaseHandler(),
        new AftermathPhaseHandler(),
    ];
}
