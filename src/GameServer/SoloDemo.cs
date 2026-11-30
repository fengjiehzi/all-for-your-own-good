using System.Text.Json;
using System.Text.Json.Serialization;
using AFYG.GameCore.Actions;
using AFYG.GameCore.Authority;
using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Endings;
using AFYG.GameCore.Projection;
using AFYG.GameCore.State;

namespace AFYG.Server;

/// <summary>
/// 单机热座网页试玩版的服务端接口。
/// 一个浏览器页面依次操作家长 / 孩子 / 老师三个席位；GameCore 始终留在服务端，
/// 页面只消费 <see cref="ProjectedView"/>、公开配置表与本局终章复盘包。
/// </summary>
public static class SoloDemo
{
    private static readonly JsonSerializerOptions _json = new() {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        Converters = { new JsonStringEnumConverter() },
    };

    private static readonly GameConfig _config = GameConfig.LoadDefault();

    /// <summary>注册试玩接口。仅本机演示使用，不套用正式房间的 Bearer 令牌。</summary>
    public static void MapSoloDemo(this WebApplication app)
    {
        app.MapPost("/api/solo/new", (CreateRoomRequest request, RoomRegistry registry) =>
        {
            var setup = request.Mode == (int)MatchMode.Extended5
                ? MatchSetup.CreateExtended5(request.Seed)
                : MatchSetup.CreateStandard3(request.Seed);

            var room = registry.Create(setup, autoAdvance: false);

            // 试玩版跳过 R0 建卡已阅，三方直接进入 R1 第 1 阶段。
            foreach (var player in room.Authority.Players)
            {
                room.Authority.Submit(player, new Acknowledge());
            }

            return Results.Json(SoloNewResponse.From(room, _config), _json);
        });

        app.MapGet("/api/solo/{roomId:guid}/state", (Guid roomId, RoomRegistry registry) =>
            registry.Find(roomId) is { } room
                ? Results.Json(BuildState(room), _json)
                : Results.NotFound());

        app.MapPost("/api/solo/{roomId:guid}/intent", (Guid roomId, SoloIntentRequest request, RoomRegistry registry) =>
        {
            if (registry.Find(roomId) is not { } room)
            {
                return Results.NotFound();
            }

            var result = room.Authority.Submit(new PlayerId(request.PlayerId), request.Intent);
            return Results.Json(new IntentResponse(result.IsAccepted, result.Reason), _json);
        });

        app.MapPost("/api/solo/{roomId:guid}/advance", (Guid roomId, SoloAdvanceRequest request, RoomRegistry registry) =>
        {
            if (registry.Find(roomId) is not { } room)
            {
                return Results.NotFound();
            }

            room.Authority.Advance(TimeSpan.FromSeconds(Math.Clamp(request.Seconds, 0, 300)));
            return Results.Json(BuildState(room), _json);
        });
    }

    private static SoloStateResponse BuildState(Room room)
    {
        var authority = room.Authority;
        var state = authority.State;
        var ledger = state.CurrentTurn;

        var events = new List<SoloEventInfo>();
        if (ledger is not null)
        {
            if (ledger.NodeEventId is { } nodeEventId)
            {
                events.Add(ToEventInfo(FindEvent(nodeEventId), isRandom: false));
            }

            if (ledger.RandomEventId is { } randomEventId)
            {
                events.Add(ToEventInfo(FindEvent(randomEventId), isRandom: true));
            }
        }

        var plans = state.Phase is TurnPhase.RevealAndResolution or TurnPhase.ExamAndRanking or TurnPhase.Aftermath
            ? state.SecretPlans.Values
                .OrderBy(plan => plan.Player.Value)
                .Select(plan => new SoloPlanInfo(
                    plan.Player.Value,
                    [.. plan.Entries.Select(entry => new SoloPlanEntry(
                        entry.CardId,
                        _config.GetActionCard(entry.CardId).Name,
                        entry.Placement,
                        entry.ApCost,
                        entry.TutorTierK))]))
                .ToArray()
            : null;

        var messages = ledger?.Messages
            .Select(message => new SoloMessageInfo(
                message.Id,
                message.Sender.Value,
                RoleName(state.GetPlayer(message.Sender).Role),
                message.Channel,
                message.Channel.GetChineseName(),
                [.. message.Recipients.Select(recipient => recipient.Value)],
                message.ScriptCardId,
                message.ScriptCardId is null ? null : _config.GetScriptCard(message.ScriptCardId).Line,
                message.PhraseParts))
            .ToArray() ?? [];

        var conflicts = ledger?.Conflicts
            .Select(conflict => new SoloConflictInfo(
                conflict.Conflict,
                conflict.Actor.Value,
                conflict.CardId,
                _config.GetActionCard(conflict.CardId).Name,
                conflict.Outcome))
            .ToArray() ?? [];

        var examReports = ledger?.ExamReports
            .OrderBy(pair => pair.Key.Value)
            .Select(pair => new SoloExamReportInfo(
                pair.Key.ToString(),
                pair.Value.Aca,
                pair.Value.AcaDelta,
                pair.Value.Mod,
                pair.Value.Rank,
                pair.Value.LinSiyuanAca,
                pair.Value.LinSiyuanRank))
            .ToArray() ?? [];

        return new SoloStateResponse(
            room.Id,
            state.Mode,
            state.Seed,
            state.Node,
            state.Node.GetStandardName(),
            state.Node.GetAct().GetActName(),
            state.Node == NodeId.R13,
            DescribePhaseKey(state),
            DescribePhaseLabel(state),
            RemainingSeconds(state),
            state.Revision,
            [.. state.Players.Values
                .OrderBy(player => player.Id.Value)
                .Select(player => new SoloPlayerInfo(
                    player.Id.Value,
                    player.Role,
                    RoleName(player.Role),
                    player.Family.ToString(),
                    player.ArchetypeId,
                    _config.GetArchetype(player.ArchetypeId).Name,
                    state.ReadyPlayers.Contains(player.Id),
                    state.IsPlayerFrozen(player.Id)))],
            [.. authority.Players.Select(authority.ProjectFor)],
            events,
            BuildCatalog(),
            messages,
            conflicts,
            examReports,
            plans,
            [.. authority.Players.Select(player => new SoloApInfo(player.Value, AvailableAp(state, player)))],
            BuildEpilogue(room));
    }

    private static SoloEpilogueInfo? BuildEpilogue(Room room)
    {
        var authority = room.Authority;
        var state = authority.State;
        if (state.Node != NodeId.R13)
        {
            return null;
        }

        var ending = state.EndingId is { } id ? id.Get() : null;
        var timeline = authority.TryGetTruthTimeline();
        IReadOnlyList<SoloEchoCardInfo>? echoCards = state.EchoCardIds.Count == 0
            ? null
            : [.. state.EchoCardIds.Select(ToEchoCard)];

        return new SoloEpilogueInfo(
            state.EpilogueStage,
            state.EpilogueStage is { } stage ? DescribeStage(stage) : "终章",
            state.ScoreGaokao,
            state.EarlyCollapse,
            state.Verdict,
            state.EndingId,
            ending?.Title,
            ending?.Spectrum,
            new SoloVolunteerInfo(state.VolunteerDraftSelf, state.VolunteerForceLocked, state.TeacherEndorsedRespect),
            echoCards,
            timeline is null
                ? null
                : [.. timeline.Select(snapshot => new SoloTruthEntry(
                    snapshot.Node,
                    snapshot.Phase?.ToString(),
                    Math.Round(snapshot.GameTime.TotalSeconds, 1),
                    [.. snapshot.Players.Values
                        .OrderBy(player => player.Id.Value)
                        .Select(ToTruthPlayer)]))],
            timeline is null
                ? null
                : [.. state.DiaryEntries.Select(entry => new SoloDiaryEntry(
                    entry.Node,
                    entry.Player.Value,
                    entry.EntryId,
                    Math.Round(entry.GameTime.TotalSeconds, 1)))]);
    }

    private static SoloCatalog BuildCatalog() => new(
        [.. _config.ActionCards.Select(card => new SoloActionCardInfo(
            card.Id,
            card.Name,
            card.Role,
            card.Placement,
            card.ApCost,
            card.Priority,
            card.TutorTierK == 0 ? null : card.TutorTierK,
            [.. card.Deltas.Select(delta => new SoloDeltaInfo(delta.Code, delta.Delta))]))],
        [.. _config.ScriptCards.Select(card => new SoloScriptCardInfo(
            card.Id,
            card.ApplicableRoles,
            card.Channels,
            card.Line,
            card.OvertIntent,
            card.TrueEffect,
            card.IsValued,
            [.. card.Deltas.Select(delta => new SoloDeltaInfo(delta.Code, delta.Delta))]))]);

    private static SoloEventInfo ToEventInfo(EventDefinition definition, bool isRandom) => new(
        definition.Id,
        definition.Title,
        isRandom,
        definition.DefaultOptionId,
        [.. definition.Options.Select(option => new SoloEventOptionInfo(
            option.Id,
            option.Role,
            option.Label,
            [.. option.Deltas.Select(delta => new SoloDeltaInfo(delta.Code, delta.Delta))]))]);

    private static EventDefinition FindEvent(string eventId) =>
        _config.NodeEvents.Concat(_config.RandomEvents)
            .FirstOrDefault(definition => string.Equals(definition.Id, eventId, StringComparison.Ordinal))
        ?? throw new ConfigException($"未定义的事件：{eventId}");

    private static int AvailableAp(AuthoritativeGameState state, PlayerId player)
    {
        var truth = state.GetPlayer(player);
        return truth.Role switch {
            Role.Child when truth.Child is { } child => StateProjection.AvailableActionPoints(child),
            Role.Teacher => truth.Teacher?.AttnT ?? Rules.ActionPoints.Base,
            _ => Rules.ActionPoints.Base,
        };
    }

    private static string DescribePhaseKey(AuthoritativeGameState state) => state.Node == NodeId.R13
        ? state.EpilogueStage?.ToString() ?? "Epilogue"
        : state.Phase?.ToString() ?? "Prologue";

    private static string DescribePhaseLabel(AuthoritativeGameState state) => state.Node == NodeId.R13
        ? state.EpilogueStage is { } stage ? $"终章 · {DescribeStage(stage)}" : "终章"
        : state.Phase is { } phase ? $"阶段 {(int)phase} · {PhaseRules.Get(phase).ChineseName}" : "序幕 · 建卡";

    private static string DescribeStage(EpilogueStage stage) => stage switch {
        EpilogueStage.ScoreReveal => "成绩放榜",
        EpilogueStage.VolunteerLockIn => "志愿填报锁死博弈",
        EpilogueStage.Settlement => "双层结局判定",
        EpilogueStage.TruthReview => "真相揭晓复盘",
        _ => "十年后回响",
    };

    private static double? RemainingSeconds(AuthoritativeGameState state) =>
        state.PhaseDeadline is { } deadline
            ? Math.Round(Math.Max(0, (deadline - state.GameTime).TotalSeconds), 1)
            : null;

    private static string RoleName(Role role) => role switch {
        Role.Parent => "家长",
        Role.Child => "孩子",
        _ => "班主任",
    };

    private static SoloTruthPlayer ToTruthPlayer(PlayerTruthState player) => new(
        player.Id.Value,
        player.Role,
        player.Family.ToString(),
        player.ArchetypeId,
        player.Child?.Academic.Aca,
        player.Child?.Academic.Rank,
        player.Child?.Academic.Mod,
        player.Child?.San,
        player.Child?.Self,
        player.Child?.Sta,
        player.Child?.TrustP,
        player.Child?.TrustT,
        player.Child?.Trauma,
        player.Parent?.FundK,
        player.Parent?.AnxP,
        player.Parent?.EmpP,
        player.Parent?.ExtP,
        player.Teacher?.KpiT,
        player.Teacher?.BurnoutT,
        player.Teacher?.IdealT,
        player.Teacher?.AttnT);

    private static SoloEchoCardInfo ToEchoCard(string id)
    {
        var (subject, title, text) = EchoCards.GetValueOrDefault(id, ("未知", id, "缺少回响卡文案。"));
        return new SoloEchoCardInfo(id, subject, title, text);
    }

    /// <summary>docs/06 §6.2 的 9 张十年后代际回响卡文案。</summary>
    private static readonly IReadOnlyDictionary<string, (string Subject, string Title, string Text)> EchoCards =
        new Dictionary<string, (string, string, string)> {
            ["ECHO-K01"] = ("孩子", "脱口而出的原话", "周六下午辅导七岁的女儿写奥数题，她擦了三遍草稿纸还是算错。一股熟悉的焦躁猛地冲上天灵盖，我听见自己冷着声音脱口而出：‘这么简单的题都错，你脑子天天想什么呢？我辛辛苦苦加班供你上补习班是为了什么？’话音刚落，女儿吓得把铅笔掉在地上。我僵在书桌前，突然听见十年前客厅里那个一模一样的声音。"),
            ["ECHO-K02"] = ("孩子", "仅剩银行卡的联络", "休学一年或毕业参加工作后，我在南方一座永远潮湿的沿海城市租下了一间带阳台的公寓。手机里置顶的家族群依然被屏蔽着消息提醒。每个月发工资那天，我会准时给家里账户转一笔养老金，备注‘一切安好，勿念’——就像当年他们按月往我卡里打生活费一样，客气、精准、互不打扰。"),
            ["ECHO-K03"] = ("孩子", "画展角落的旧画册", "二十八岁这年，我参与设计的城市旧书店改造项目拿到了第一个行业小奖。展台最角落的玻璃柜里，静静躺着那本高二时被折了一角的速写本。晚上打视频电话给老家时，我把镜头对准那块展板笑了笑；屏幕那头他还是习惯性问了一句‘做这个累不累、赚不赚钱’，但停顿两秒后，又小声补了一句‘挺好看的，比当年画得稳多了’。"),
            ["ECHO-P01"] = ("家长", "删了五遍的微信框", "退休后的日子突然变得很长。昨天在超市看见当年孩子最爱吃的牌子出了新款小面包，我拍照发过去，在输入框里打了一句‘最近工作别太拼，记得按时吃早饭’，写完盯着看了一会儿，又把‘别忘了多攒点钱’那半句一字一字删掉了。屏幕上方显示了十秒‘对方正在输入’，最后发回来一张表情包——我拿着老花镜笑了一下午。"),
            ["ECHO-P02"] = ("家长", "无人居住的婚房", "亲戚每次聚会依然会提起我家当年那段拼尽全力的备考岁月，每次我都配合着笑得很体面。只有每年大年初二下午，我一个人坐在宽敞却安静过头的客厅里，擦着茶几底下当年那张旧成绩单与录取通知书复印件——手机通讯录里，我们已经整整四个月没有打过一通超过三分钟的电话。"),
            ["ECHO-P03"] = ("家长", "熄灭的微信群角标", "前几天老同学群里又有人晒自家孙子上名校早教班的视频，我划过去点了个赞，然后起身去阳台给那盆养了十年的绿萝浇水。前几天孩子带女朋友回来吃饭，客厅里飘着红烧肉的香味，谁也没问对方年薪多少、什么时候买房。原来把‘为他好’的担子放下来以后，我自己的人生也才刚刚开始。"),
            ["ECHO-T01"] = ("班主任", "抽屉深处的铁皮盒", "又送走了一届高三，教研室墙上的光荣榜又换了一批新照片。深夜整理旧教案时，在铁皮柜最底格摸到了当年那个班级全员的体检表和几张已经褪色的奖状。我对着镜子揉了揉发胀的太阳穴，忽然已经分不清，这十年里我究竟是成就了更多学生，还是亲手把一批批鲜活的孩子送进了同一副模子里。"),
            ["ECHO-T02"] = ("班主任", "普通班走廊的喜糖", "被调到高一普通班和年级行政岗位已经十年了，职称也早已不再往最前面挤。上周五放学时教学楼外有人喊我名字——是十年前那个差点被重点班末位淘汰的孩子，手里提着一盒喜糖，说特意挑了一天不耽误我晚自习的时候来送请柬。他说：‘老师，你当年在办公桌前帮我拦住那顿骂，让我记到了现在。’"),
            ["ECHO-T03"] = ("班主任", "同学聚会的第一杯茶", "十年同学聚会的包厢里闹哄哄的，大家早就不再聊当年模拟考差几分够到哪条线。散席前那个曾经在百日誓师后躲在楼梯间哭过的学生走过来，把一杯热茶放在我面前：‘老师，我现在也在一所中学教美术了，每次有学生交白卷发呆，我都会先问他是不是昨晚没睡好。’那一刻，走廊外十年前的铃声好像又轻轻响了一声。"),
        };
}

/// <summary>创建试玩房的响应。</summary>
internal sealed record SoloNewResponse(Guid RoomId, MatchMode Mode, int Seed, IReadOnlyList<SoloSeatInfo> Seats)
{
    public static SoloNewResponse From(Room room, GameConfig config)
    {
        var state = room.Authority.State;
        return new SoloNewResponse(
            room.Id,
            state.Mode,
            state.Seed,
            [.. state.Players.Values
                .OrderBy(player => player.Id.Value)
                .Select(player => new SoloSeatInfo(
                    player.Id.Value,
                    player.Role,
                    player.Family.ToString(),
                    player.ArchetypeId,
                    config.GetArchetype(player.ArchetypeId).Name))]);
    }
}

/// <summary>一个席位。</summary>
internal sealed record SoloSeatInfo(int PlayerId, Role Role, string Family, string ArchetypeId, string ArchetypeName);

/// <summary>试玩状态包。</summary>
internal sealed record SoloStateResponse(
    Guid RoomId,
    MatchMode Mode,
    int Seed,
    NodeId Round,
    string RoundName,
    string ActName,
    bool IsEpilogue,
    string PhaseKey,
    string PhaseLabel,
    double? SecondsLeft,
    long Revision,
    IReadOnlyList<SoloPlayerInfo> Players,
    IReadOnlyList<ProjectedView> Views,
    IReadOnlyList<SoloEventInfo> Events,
    SoloCatalog Catalog,
    IReadOnlyList<SoloMessageInfo> Messages,
    IReadOnlyList<SoloConflictInfo> Conflicts,
    IReadOnlyList<SoloExamReportInfo> ExamReports,
    IReadOnlyList<SoloPlanInfo>? Plans,
    IReadOnlyList<SoloApInfo> Ap,
    SoloEpilogueInfo? Epilogue);

/// <summary>一名玩家在当前回合的公开状态。</summary>
internal sealed record SoloPlayerInfo(
    int PlayerId,
    Role Role,
    string RoleName,
    string Family,
    string ArchetypeId,
    string ArchetypeName,
    bool IsReady,
    bool IsFrozen);

/// <summary>本回合事件（固定 + 随机）。</summary>
internal sealed record SoloEventInfo(
    string Id,
    string Title,
    bool IsRandom,
    string DefaultOptionId,
    IReadOnlyList<SoloEventOptionInfo> Options);

/// <summary>事件分支。</summary>
internal sealed record SoloEventOptionInfo(string Id, Role Role, string Label, IReadOnlyList<SoloDeltaInfo> Deltas);

/// <summary>一项数值增减。</summary>
internal sealed record SoloDeltaInfo(StatCode Code, decimal Delta);

/// <summary>公开配置表。</summary>
internal sealed record SoloCatalog(
    IReadOnlyList<SoloActionCardInfo> ActionCards,
    IReadOnlyList<SoloScriptCardInfo> ScriptCards);

/// <summary>行动牌。</summary>
internal sealed record SoloActionCardInfo(
    string Id,
    string Name,
    Role Role,
    CardPlacement Placement,
    int ApCost,
    RevealPriority Priority,
    int? TutorTierK,
    IReadOnlyList<SoloDeltaInfo> Deltas);

/// <summary>话术卡。</summary>
internal sealed record SoloScriptCardInfo(
    string Id,
    IReadOnlyList<Role> ApplicableRoles,
    IReadOnlyList<Channel> Channels,
    string Line,
    string OvertIntent,
    string TrueEffect,
    bool IsValued,
    IReadOnlyList<SoloDeltaInfo> Deltas);

/// <summary>阶段 2 已发送的消息。</summary>
internal sealed record SoloMessageInfo(
    long Id,
    int Sender,
    string SenderRole,
    Channel Channel,
    string ChannelName,
    IReadOnlyList<int> Recipients,
    string? ScriptCardId,
    string? CardLine,
    IReadOnlyList<string> PhraseParts);

/// <summary>阶段 4 的冲突记录。</summary>
internal sealed record SoloConflictInfo(
    ConflictId Conflict,
    int Actor,
    string CardId,
    string CardName,
    string Outcome);

/// <summary>阶段 5 的成绩单。</summary>
internal sealed record SoloExamReportInfo(
    string Family,
    int Aca,
    int AcaDelta,
    int Mod,
    int Rank,
    int LinSiyuanAca,
    int LinSiyuanRank);

/// <summary>阶段 4 以后解封的暗置方案。</summary>
internal sealed record SoloPlanInfo(int PlayerId, IReadOnlyList<SoloPlanEntry> Entries);

/// <summary>暗置方案的一张牌。</summary>
internal sealed record SoloPlanEntry(
    string CardId,
    string CardName,
    CardPlacement Placement,
    int ApCost,
    int? TutorTierK);

/// <summary>本回合可用行动点。</summary>
internal sealed record SoloApInfo(int PlayerId, int Budget);

/// <summary>R13 终章。</summary>
internal sealed record SoloEpilogueInfo(
    EpilogueStage? Stage,
    string StageName,
    int? ScoreGaokao,
    bool EarlyCollapse,
    EndingVerdict? Verdict,
    EndingId? EndingId,
    string? EndingTitle,
    EndingSpectrum? Spectrum,
    SoloVolunteerInfo Volunteer,
    IReadOnlyList<SoloEchoCardInfo>? EchoCards,
    IReadOnlyList<SoloTruthEntry>? Truth,
    IReadOnlyList<SoloDiaryEntry>? Diary);

/// <summary>志愿博弈状态。</summary>
internal sealed record SoloVolunteerInfo(bool? DraftSelf, bool ForceLocked, bool? EndorsedRespect);

/// <summary>一张回响卡。</summary>
internal sealed record SoloEchoCardInfo(string Id, string Subject, string Title, string Text);

/// <summary>某回合结束时的真值快照。</summary>
internal sealed record SoloTruthEntry(NodeId Round, string? Phase, double Seconds, IReadOnlyList<SoloTruthPlayer> Players);

/// <summary>真值快照中的一名玩家。</summary>
internal sealed record SoloTruthPlayer(
    int PlayerId,
    Role Role,
    string Family,
    string ArchetypeId,
    int? Aca,
    int? Rank,
    int? Mod,
    int? San,
    int? Self,
    int? Sta,
    int? TrustP,
    int? TrustT,
    int? Trauma,
    decimal? FundK,
    int? AnxP,
    int? EmpP,
    int? ExtP,
    int? KpiT,
    int? BurnoutT,
    int? IdealT,
    int? AttnT);

/// <summary>一条加密日记。</summary>
internal sealed record SoloDiaryEntry(NodeId Round, int PlayerId, string EntryId, double Seconds);

/// <summary>提交意图的请求体。</summary>
internal sealed record SoloIntentRequest(int PlayerId, PlayerIntent Intent);

/// <summary>手动推进时钟的请求体。</summary>
internal sealed record SoloAdvanceRequest(double Seconds);
