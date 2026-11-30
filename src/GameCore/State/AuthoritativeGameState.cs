using AFYG.GameCore.Actions;
using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Endings;

namespace AFYG.GameCore.State;

/// <summary>
/// 权威状态（docs/08 §1.2 的 AuthoritativeGameState）。整个对局只有它持有完整真值。
/// 任何广播之前必须经 <c>StateProjection.ProjectFor</c> 裁剪；这个对象本身永远不离开权威端。
/// </summary>
public sealed class AuthoritativeGameState
{
    private readonly Dictionary<PlayerId, SecretPlan> _secretPlans = [];

    private readonly List<TruthSnapshot> _truthTimeline = [];

    private readonly Dictionary<PlayerId, PlayerTruthState> _players;

    private readonly HashSet<PlayerId> _readyPlayers = [];

    private readonly HashSet<FamilyId> _dropoutFamilies = [];

    private readonly Dictionary<string, int> _eventTriggers = [];

    private readonly Dictionary<FamilyId, int> _alertLevels = [];

    private readonly Dictionary<FamilyId, NodeId> _alertNodes = [];

    private readonly Dictionary<FamilyId, int> _backupPhoneUses = [];

    private readonly List<DiaryEntry> _diaryEntries = [];

    private int _kpiBelowRedlineTurns;

    private AuthoritativeGameState(MatchSetup setup, Dictionary<PlayerId, PlayerTruthState> players)
    {
        Mode = setup.Mode;
        Seed = setup.Seed;
        _players = players;
    }

    /// <summary>对局编号。</summary>
    public MatchId MatchId { get; private init; } = new(Guid.NewGuid());

    /// <summary>3 人局或 5 人局。</summary>
    public MatchMode Mode { get; }

    /// <summary>随机种子。同一 seed + 同一串意图必须复现同一局。</summary>
    public int Seed { get; }

    /// <summary>当前节点。</summary>
    public NodeId Node { get; internal set; } = NodeId.R0;

    /// <summary>当前回合阶段；R0 与 R13 为 null。</summary>
    public TurnPhase? Phase { get; internal set; }

    /// <summary>R13 终章子阶段；其余节点为 null。</summary>
    public EpilogueStage? EpilogueStage { get; internal set; }

    /// <summary>权威端累计时钟，由宿主的 <c>Advance</c> 推进，不依赖墙钟。</summary>
    public TimeSpan GameTime { get; internal set; }

    /// <summary>当前阶段的截止时刻（以 <see cref="GameTime"/> 计）。</summary>
    public TimeSpan? PhaseDeadline { get; internal set; }

    /// <summary>本阶段已就绪的玩家。阶段 3 中即「已锁定」。</summary>
    public IReadOnlySet<PlayerId> ReadyPlayers => _readyPlayers;

    /// <summary>是否因孩子 SAN = 0 提前触发停摆熔断。</summary>
    public bool EarlyCollapse { get; internal set; }

    /// <summary>结局定型后才有值。</summary>
    public EndingId? EndingId { get; internal set; }

    /// <summary>R13 高考总分；未进入终章结算时为 null。</summary>
    public int? ScoreGaokao { get; internal set; }

    /// <summary>R13 志愿填报锁死博弈的结果。</summary>
    public VolunteerOutcome? Volunteer { get; internal set; }

    /// <summary>R13 双层终局结算视图。</summary>
    public EndingVerdict? Verdict { get; internal set; }

    /// <summary>R13 志愿博弈中孩子提交的草稿是否为自主方向；null 表示尚未提交。</summary>
    public bool? VolunteerDraftSelf { get; internal set; }

    /// <summary>家长是否已发动「动用验证码强改锁死志愿」。</summary>
    public bool VolunteerForceLocked { get; internal set; }

    /// <summary>老师是否打出《尊重学生志向背书》；null 表示尚未背书。</summary>
    public bool? TeacherEndorsedRespect { get; internal set; }

    /// <summary>R13 十年后代际回响卡编号（孩子、家长、老师各 1 张）。</summary>
    public IReadOnlyList<string> EchoCardIds { get; internal set; } = [];

    /// <summary>本回合的临时账本；R0 与 R13 为 null。</summary>
    public TurnLedger? CurrentTurn { get; internal set; }

    /// <summary>每次状态变化自增，宿主据此决定是否需要重新下发视图。</summary>
    public long Revision { get; private set; }

    /// <summary>全部玩家的真值。</summary>
    public IReadOnlyDictionary<PlayerId, PlayerTruthState> Players => _players;

    /// <summary>本回合的暗置方案真值，阶段 4 才解封。</summary>
    public IReadOnlyDictionary<PlayerId, SecretPlan> SecretPlans => _secretPlans;

    /// <summary>R0–R12 逐回合真值快照，仅权威端持有。</summary>
    public IReadOnlyList<TruthSnapshot> TruthTimeline => _truthTimeline;

    /// <summary>R1–R12 阶段 6 写下的加密日记碎片，仅权威端持有，R13 复盘时随真相时间轴下发。</summary>
    public IReadOnlyList<DiaryEntry> DiaryEntries => _diaryEntries;

    /// <summary>KPI_T 已连续低于校方红线的回合数；触发约谈警告后清零。</summary>
    public int KpiBelowRedlineTurns => _kpiBelowRedlineTurns;

    /// <summary>
    /// 真相时间轴是否已解锁。必须同时满足：已到 R13、结局已定型、
    /// 且状态机已跃迁到 <see cref="EpilogueStage.TruthReview"/>（docs/08 §2.1）。
    /// </summary>
    public bool IsTruthTimelineUnlocked =>
        Node == NodeId.R13 && EndingId is not null && EpilogueStage.HasValue && EpilogueStage.Value >= Contracts.EpilogueStage.TruthReview;

    /// <summary>已因孩子 SAN = 0 触发停摆休学熔断并被冻结的家庭集合（对应各家庭独立的 <c>isDropout</c> 标志，D-06 / D-07）。</summary>
    public IReadOnlySet<FamilyId> DropoutFamilies => _dropoutFamilies;

    /// <summary>是否有任意孩子已 SAN = 0（停摆休学崩盘）。</summary>
    public bool HasChildAtCollapse => _players.Values.Any(static player => player.Child?.San == Rules.Child.SanCollapse);

    /// <summary>
    /// 是否所有孩子均已 SAN = 0（或所在家庭均已停摆冻结）。
    /// 3 人局等价于唯一孩子崩盘；5 人局仅当双生均崩盘时才为 true 并触发全局提前切入 R13（D-07 / T-14）。
    /// </summary>
    public bool AllChildrenAtCollapse
    {
        get
        {
            var hasAnyChild = false;
            foreach (var player in _players.Values)
            {
                if (player.Role != Role.Child)
                {
                    continue;
                }

                hasAnyChild = true;
                if (player.Child?.San != Rules.Child.SanCollapse && !_dropoutFamilies.Contains(player.Family))
                {
                    return false;
                }
            }

            return hasAnyChild;
        }
    }

    /// <summary>当前未因休学冻结、仍参与回合就绪推进的活跃玩家人数。</summary>
    public int ActivePlayerCount => _players.Values.Count(player => !IsPlayerFrozen(player.Id));

    /// <summary>
    /// 终局判定的主角家庭：3 人局即唯一家庭；5 人局取首个未停摆家庭，全部停摆时退回家庭 A
    /// （5 人局双层双轨结局尚未建模，此处只承载单轨结算）。
    /// </summary>
    public FamilyId PrimaryFamily
    {
        get
        {
            var family = _players.Values
                .Where(player => player.Role == Role.Child && player.Family != FamilyId.None && !_dropoutFamilies.Contains(player.Family))
                .OrderBy(static player => player.Family.Value)
                .Select(static player => player.Family)
                .FirstOrDefault();
            return family != FamilyId.None ? family : FamilyId.A;
        }
    }

    /// <summary>判断某家庭是否已因孩子 SAN = 0 停摆冻结（<c>isDropout == true</c>）。</summary>
    public bool IsFamilyDropout(FamilyId family) => _dropoutFamilies.Contains(family);

    /// <summary>判断某玩家是否因所属家庭已休学冻结而退出后续学业回合。</summary>
    public bool IsPlayerFrozen(PlayerId id) =>
        _players.TryGetValue(id, out var player) && player.Family != FamilyId.None && _dropoutFamilies.Contains(player.Family);

    /// <summary>按建卡参数与配置表创建 R0 初始状态。</summary>
    /// <exception cref="ArgumentException">原型与阵营不匹配。</exception>
    public static AuthoritativeGameState CreateNew(MatchSetup setup, GameConfig config)
    {
        ArgumentNullException.ThrowIfNull(setup);
        ArgumentNullException.ThrowIfNull(config);
        setup.Validate();

        var players = new Dictionary<PlayerId, PlayerTruthState>(setup.Players.Count);
        foreach (var player in setup.Players)
        {
            var archetype = config.GetArchetype(player.ArchetypeId);
            if (archetype.Role != player.Role)
            {
                throw new ArgumentException($"角色原型 {archetype.Id} 属于 {archetype.Role}，不能用于 {player.Role} 玩家 {player.Id}。", nameof(setup));
            }

            players.Add(player.Id, CreatePlayer(player, archetype));
        }

        return new AuthoritativeGameState(setup, players);
    }

    /// <summary>取玩家真值；不存在时抛出异常。</summary>
    public PlayerTruthState GetPlayer(PlayerId id) =>
        _players.TryGetValue(id, out var player) ? player : throw new InvalidOperationException($"对局中不存在玩家 {id}。");

    /// <summary>取玩家真值；不存在时返回 null。</summary>
    public PlayerTruthState? FindPlayer(PlayerId id) => _players.GetValueOrDefault(id);

    /// <summary>某家庭的全部成员。</summary>
    public IReadOnlyList<PlayerTruthState> GetFamily(FamilyId family) =>
        [.. _players.Values.Where(player => player.Family == family)];

    /// <summary>取某家庭的孩子。</summary>
    public PlayerTruthState GetChild(FamilyId family)
    {
        var child = _players.Values.FirstOrDefault(player => player.Family == family && player.Role == Role.Child);
        return child ?? throw new InvalidOperationException($"家庭 {family} 没有孩子。");
    }

    /// <summary>取某家庭指定阵营的成员；不存在时返回 null。</summary>
    public PlayerTruthState? FindFamilyMember(FamilyId family, Role role) =>
        _players.Values.FirstOrDefault(player => player.Family == family && player.Role == role);

    /// <summary>取唯一的班主任。</summary>
    public PlayerTruthState GetTeacher() =>
        _players.Values.FirstOrDefault(static player => player.Role == Role.Teacher)
        ?? throw new InvalidOperationException("对局中没有老师。");

    private static PlayerTruthState CreatePlayer(PlayerSetup player, ArchetypeDefinition archetype)
    {
        decimal Initial(StatCode code) => ResolveInitial(archetype, code);

        return player.Role switch {
            Role.Parent => new PlayerTruthState {
                Id = player.Id,
                Role = player.Role,
                Family = player.Family,
                ArchetypeId = archetype.Id,
                Parent = new ParentTruth {
                    FundK = Initial(StatCode.FUND),
                    SalaryPerRoundK = archetype.SalaryPerRoundK ?? Rules.Parent.SalaryBaselineK,
                    AnxP = (int)Initial(StatCode.ANX_P),
                    EmpP = (int)Initial(StatCode.EMP_P),
                    ExtP = (int)Initial(StatCode.EXT_P),
                },
            },
            Role.Child => new PlayerTruthState {
                Id = player.Id,
                Role = player.Role,
                Family = player.Family,
                ArchetypeId = archetype.Id,
                Child = new ChildTruth {
                    Academic = new AcademicTruth { Aca = (int)Initial(StatCode.ACA) },
                    San = (int)Initial(StatCode.SAN),
                    Self = (int)Initial(StatCode.SELF),
                    Sta = (int)Initial(StatCode.STA),
                    TrustP = (int)Initial(StatCode.TRUST_P),
                    TrustT = (int)Initial(StatCode.TRUST_T),
                    Trauma = (int)Initial(StatCode.TRAUMA),
                },
            },
            _ => new PlayerTruthState {
                Id = player.Id,
                Role = player.Role,
                Family = player.Family,
                ArchetypeId = archetype.Id,
                Teacher = new TeacherTruth {
                    KpiT = (int)Initial(StatCode.KPI_T),
                    BurnoutT = (int)Initial(StatCode.BURNOUT_T),
                    IdealT = (int)Initial(StatCode.IDEAL_T),
                    AttnT = (int)Initial(StatCode.ATTN_T),
                },
            },
        };
    }

    private static decimal ResolveInitial(ArchetypeDefinition archetype, StatCode code) =>
        archetype.Stats.TryGetValue(code, out var value) ? code.Clamp(value) : Stats.Get(code).InitialValue ?? 0m;

    internal void Touch() => Revision++;

    internal void MarkReady(PlayerId player, bool isReady)
    {
        if (isReady)
        {
            _readyPlayers.Add(player);
        }
        else
        {
            _readyPlayers.Remove(player);
        }

        Touch();
    }

    internal void ClearReady()
    {
        _readyPlayers.Clear();
    }

    /// <summary>
    /// 检测并将所有 <c>SAN == 0</c> 的孩子所属家庭标记为停摆冻结（<c>isDropout = true</c>），返回本次新增冻结的家庭数量。
    /// </summary>
    internal int FreezeCollapsedFamilies()
    {
        var newlyFrozen = 0;
        foreach (var player in _players.Values)
        {
            if (player.Role == Role.Child
                && player.Child?.San == Rules.Child.SanCollapse
                && player.Family != FamilyId.None
                && _dropoutFamilies.Add(player.Family))
            {
                newlyFrozen++;
            }
        }

        if (newlyFrozen > 0)
        {
            Touch();
        }

        return newlyFrozen;
    }

    internal void BeginTurn(NodeId node) => CurrentTurn = new TurnLedger(node);

    /// <summary>某随机事件在本局已触发过几次。</summary>
    public int EventTriggerCount(string eventId) => _eventTriggers.GetValueOrDefault(eventId);

    /// <summary>某家庭内部的潜行警觉等级（0–2，权威端内部维护，docs/04 §3.3）。</summary>
    public int GetAlertLevel(FamilyId family) => _alertLevels.GetValueOrDefault(family);

    /// <summary>某家庭本局已启用备用机的次数（C-05「首次瞒天过海」判定用）。</summary>
    public int BackupPhoneUses(FamilyId family) => _backupPhoneUses.GetValueOrDefault(family);

    /// <summary>记录一次备用机启用。</summary>
    internal void RecordBackupPhoneUse(FamilyId family) => _backupPhoneUses[family] = BackupPhoneUses(family) + 1;

    /// <summary>抬高警觉等级（上限 2），记录本次冲突所在节点。</summary>
    internal void RaiseAlertLevel(FamilyId family)
    {
        _alertLevels[family] = Math.Min(2, GetAlertLevel(family) + 1);
        _alertNodes[family] = Node;
        Touch();
    }

    /// <summary>将某家庭的警觉等级直接置为指定值并记录节点。</summary>
    internal void SetAlertLevel(FamilyId family, int level)
    {
        _alertLevels[family] = Math.Clamp(level, 0, 2);
        _alertNodes[family] = Node;
        Touch();
    }

    /// <summary>连续 2 个节点没有新冲突时警觉衰减 1 级。</summary>
    internal void DecayAlertLevel(FamilyId family)
    {
        if (GetAlertLevel(family) <= 0 || (int)Node - (int)_alertNodes.GetValueOrDefault(family) < 2)
        {
            return;
        }

        _alertLevels[family] = GetAlertLevel(family) - 1;
        _alertNodes[family] = Node;
        Touch();
    }

    internal void RecordEventTrigger(string eventId) =>
        _eventTriggers[eventId] = _eventTriggers.GetValueOrDefault(eventId) + 1;

    /// <summary>孩子本回合（本阶段）是否已写过日记；每回合只允许 1 条。</summary>
    internal bool HasDiaryEntry(NodeId node, PlayerId player) =>
        _diaryEntries.Any(entry => entry.Node == node && entry.Player == player);

    /// <summary>记录一条加密日记碎片。</summary>
    internal void RecordDiary(PlayerId player, string entryId)
    {
        _diaryEntries.Add(new DiaryEntry(Node, player, entryId, GameTime));
        Touch();
    }

    /// <summary>
    /// 登记一次 KPI 红线检定：连续低于红线达到 <see cref="Rules.Teacher.KpiRedlineWarningTurns"/> 个回合时返回 true
    /// 并清零计数（对应校领导约谈警告的 BURNOUT_T +10）。
    /// </summary>
    internal bool RegisterKpiRedlineCheck(bool belowRedline)
    {
        if (!belowRedline)
        {
            _kpiBelowRedlineTurns = 0;
            return false;
        }

        _kpiBelowRedlineTurns++;
        if (_kpiBelowRedlineTurns < Rules.Teacher.KpiRedlineWarningTurns)
        {
            return false;
        }

        _kpiBelowRedlineTurns = 0;
        return true;
    }

    internal void SetSecretPlan(SecretPlan plan)
    {
        _secretPlans[plan.Player] = plan;
        Touch();
    }

    internal void ClearSecretPlans() => _secretPlans.Clear();

    internal void RecordTruthSnapshot() => _truthTimeline.Add(new TruthSnapshot(
        Node,
        Phase,
        GameTime,
        _players.ToDictionary(static pair => pair.Key, static pair => pair.Value.DeepCopy())));
}
