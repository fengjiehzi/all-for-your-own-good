using AFYG.Client.Art;
using AFYG.GameCore.Actions;
using AFYG.GameCore.Authority;
using AFYG.GameCore.Communication;
using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Projection;

namespace AFYG.Client.Drama;

/// <summary>舞台道具卡：只呈现本端当下合法可见的信息，不承载任何他方真值。</summary>
public sealed record StageProp(string Title, string Body);

/// <summary>选项对应的卡面类型：行动牌 / 话术卡 / 事件插画。</summary>
public enum StageChoiceArt
{
    /// <summary>无卡面。</summary>
    None = 0,

    /// <summary>768×1024 行动牌。</summary>
    ActionCard = 1,

    /// <summary>话术卡卡面。</summary>
    ScriptCard = 2,

    /// <summary>1920×1080 事件插画。</summary>
    Event = 3,
}

/// <summary>舞台选项：文案只用于演出，提交时走真实 <see cref="PlayerIntent"/>。</summary>
public sealed record StageChoice(
    string Label,
    string Hint,
    PlayerIntent Intent,
    string SfxId,
    string? ArtId = null,
    StageChoiceArt ArtKind = StageChoiceArt.None);

/// <summary>某一视角在某一阶段的完整演出场景。</summary>
public sealed record StageScene(
    string SceneTitle,
    DramaLocation Location,
    IReadOnlyList<ActorPlacement> Actors,
    ActorId Speaker,
    string Line,
    string Subtext,
    StageProp? Prop,
    IReadOnlyList<StageChoice> Choices,
    string ReadyText,
    PlayerIntent ReadyIntent,
    string SceneKey = "",
    string? PropArtId = null,
    string? EventArtId = null);

/// <summary>
/// 方案 B 的舞台导演：把权威端下发的 <see cref="ProjectedView"/> 翻译成一场戏。
/// <list type="bullet">
/// <item><description>视角 → 台词与站位：同一阶段，家长 / 孩子 / 老师看到的是不同的戏。</description></item>
/// <item><description>阶段 → 场景与道具：6 阶段各有一场，编号与 <see cref="TurnPhase"/> 一致。</description></item>
/// <item><description>选择 → 真实 Intent：事件盲选、话术卡、行动牌、阶段就绪全部走 GameCore 校验。</description></item>
/// </list>
/// R4 是已定稿的定制剧本；其余回合用「节点事件标题 + 阶段模板」演出，等待逐章内容替换。
/// 本类只读裁剪视图与配置表，不接触任何权威真值。
/// </summary>
public sealed class DramaDirector
{
    private readonly GameConfig _config;

    /// <summary>创建导演。</summary>
    /// <param name="config">配置表，用于取回合事件、话术卡与行动牌的公开文案。</param>
    public DramaDirector(GameConfig config) => _config = config;

    /// <summary>按视角与阶段生成演出场景。</summary>
    public StageScene DirectionFor(Role role, ProjectedView view)
    {
        ArgumentNullException.ThrowIfNull(view);

        var phase = Enum.TryParse<TurnPhase>(view.Phase, out var parsed) ? parsed : TurnPhase.System;
        var scene = view.Round == NodeId.R4
            ? StormScene(role, phase)
            : ChapterScene(role, phase, view.Round);

        return scene with {
            SceneKey = ArtCatalog.SceneKeyFor(view.Round, phase, role),
            PropArtId = scene.PropArtId ?? ArtCatalog.PropIdFor(scene.Prop?.Title, scene.Prop?.Body),
            EventArtId = scene.EventArtId ?? (view.Round is >= NodeId.R1 and <= NodeId.R12 ? view.Round.ToString() : null),
        };
    }

    // R4 · 第一次家长会风暴：已定稿的定制剧本

    private StageScene StormScene(Role role, TurnPhase phase) => phase switch {
        TurnPhase.System => role switch {
            Role.Child => new StageScene(
                "场 1 · 高一(3)班走廊 · 17:45",
                DramaLocation.Classroom,
                [
                    new(ActorId.Teacher, StageSlot.Left, ActorMood.Exhausted),
                    new(ActorId.Child, StageSlot.Right, ActorMood.Tense),
                ],
                ActorId.Teacher,
                "“家长会刚散。这次期末的名次你自己心里有数——暑假这轮衔接班不能再松了，回去先把错题本补齐。”",
                "你听见的是当众点名；走廊另一头，老师刚送走今天的第八位家长，嗓子已经哑了。",
                new StageProp("高一下期末成绩单", "名次已落定，具体数字要到阶段 5 才会公布。\n同桌林思远：班级前四。"),
                EventChoices(role, NodeId.R4),
                "已阅 · 走向家长",
                new Acknowledge()),

            Role.Parent => new StageScene(
                "场 1 · 高一(3)班走廊 · 17:47",
                DramaLocation.Classroom,
                [
                    new(ActorId.Teacher, StageSlot.Left, ActorMood.Tense, IsSpeaking: true),
                    new(ActorId.Parent, StageSlot.Right, ActorMood.Tense),
                ],
                ActorId.Teacher,
                "“家长，孩子这次期末掉出了前列。暑假双科强化班最好现在就定下来，别等高二开学再补。”",
                "手机里躺着房贷短信和还没缴费的单子。你怕的不是这一次名次，是三年后的分岔口。",
                new StageProp("家长会散场时塞进手里的单子", "高二暑期强化双科班：6,000 元\n下周一开课 · 建议全勤"),
                EventChoices(role, NodeId.R4),
                "已阅 · 去接孩子",
                new Acknowledge()),

            _ => new StageScene(
                "场 1 · 年级组办公室 · 17:20",
                DramaLocation.TeacherOffice,
                [new(ActorId.Teacher, StageSlot.Center, ActorMood.Exhausted)],
                ActorId.None,
                "教务处备忘录压在红笔花名册下：重点班末位淘汰预警名单，下次月考后更新。今天你已经约谈了八个家长。",
                "保级红线、升学率、家长群里的未读消息——你也是这套筛选机器里的一颗螺丝。",
                new StageProp("红笔花名册 · 家长会散场", "末位预警：3 人\n待约谈：8 个家庭\n校方红线：下次月考后复核"),
                EventChoices(role, NodeId.R4),
                "已阅 · 去走廊",
                new Acknowledge()),
        },

        TurnPhase.Communication => role switch {
            Role.Child => new StageScene(
                "场 2 · 三方同屏 · 走廊尽头",
                DramaLocation.Classroom,
                [
                    new(ActorId.Teacher, StageSlot.Left, ActorMood.Tense),
                    new(ActorId.Child, StageSlot.Center, ActorMood.Tense),
                    new(ActorId.Parent, StageSlot.Right, ActorMood.Tense, IsSpeaking: true),
                ],
                ActorId.Parent,
                "“你先说。当着老师的面，这次到底怎么回事？”",
                "120 秒沟通窗口：你说出口的每个字，都会按家长与老师各自的滤镜被听见。",
                null,
                [ScriptChoice("CARD_DEF_01", Channel.TrackA), ScriptChoice("CARD_DEF_02", Channel.TrackA)],
                "结束沟通 · 把剩下的话咽回去",
                new EndCommunication()),

            Role.Parent => new StageScene(
                "场 2 · 三方同屏 · 走廊尽头",
                DramaLocation.Classroom,
                [
                    new(ActorId.Teacher, StageSlot.Left, ActorMood.Tense),
                    new(ActorId.Child, StageSlot.Center, ActorMood.Hurt, IsSpeaking: true),
                    new(ActorId.Parent, StageSlot.Right, ActorMood.Tense),
                ],
                ActorId.Child,
                "“……我每天也学到很晚。”声音很轻，像怕被谁听见。",
                "你能看见的只有他低头的样子；看不见的是他昨晚两点才合上的错题本。",
                null,
                [ScriptChoice("CARD_COMP_02", Channel.TrackA), ScriptChoice("CARD_GUILT_01", Channel.TrackA)],
                "结束沟通 · 等回家再说",
                new EndCommunication()),

            _ => new StageScene(
                "场 2 · 三方同屏 · 走廊尽头",
                DramaLocation.Classroom,
                [
                    new(ActorId.Teacher, StageSlot.Left, ActorMood.Tense),
                    new(ActorId.Child, StageSlot.Center, ActorMood.Hurt),
                    new(ActorId.Parent, StageSlot.Right, ActorMood.Tense, IsSpeaking: true),
                ],
                ActorId.Parent,
                "“老师，您说句话，我们家长一定配合。”",
                "两个人都在等你定性。你的一句话，会决定今晚那张餐桌的温度。",
                null,
                [ScriptChoice("CARD_COMP_05", Channel.TrackA), ScriptChoice("CARD_ATK_04", Channel.TrackA)],
                "结束沟通 · 让家长先带孩子回去",
                new EndCommunication()),
        },

        TurnPhase.SecretAction => role switch {
            Role.Child => new StageScene(
                "场 3 · 深夜卧室 · 22:40",
                DramaLocation.BedroomNight,
                [new(ActorId.Child, StageSlot.Center, ActorMood.Exhausted)],
                ActorId.None,
                "台灯下，错题本翻到一半又合上。明天仅有的那点力气，你准备怎么分配？",
                "暗置方案：另外两方看不到你的选择，阶段 4 才会翻牌。",
                new StageProp("带锁抽屉里的速写本", "抽屉没锁，但你已经很久没打开。"),
                ActionChoices("ACT-C10", "ACT-C02"),
                "封存空方案 · 直接睡",
                new LockActions([])),

            Role.Parent => new StageScene(
                "场 3 · 客厅 · 23:10",
                DramaLocation.LivingRoom,
                [new(ActorId.Parent, StageSlot.Center, ActorMood.Exhausted)],
                ActorId.None,
                "客厅只剩冰箱的嗡嗡声。这个月的钱和力气，你准备花在哪？",
                "暗置方案：孩子与老师看不到你的选择，阶段 4 才会翻牌。",
                new StageProp("餐桌上的账单", "房贷扣款日：3 天后\n补习班缴费截止：下周一"),
                ActionChoices("ACT-P04", "ACT-P01"),
                "封存空方案 · 什么也不做",
                new LockActions([])),

            _ => new StageScene(
                "场 3 · 年级组办公室 · 23:05",
                DramaLocation.TeacherOffice,
                [new(ActorId.Teacher, StageSlot.Center, ActorMood.Exhausted)],
                ActorId.None,
                "灯管闪了一下。花名册、教案和校领导的未读消息摊在桌上，你准备把关注分给谁？",
                "暗置方案：家长与孩子看不到你的选择，阶段 4 才会翻牌。",
                new StageProp("红笔花名册", "关注配额有限。\n全班大盘与个别约谈，只能先选一个。"),
                ActionChoices("ACT-T01", "ACT-T04"),
                "封存空方案 · 关灯下班",
                new LockActions([])),
        },

        TurnPhase.RevealAndResolution => new StageScene(
            "场 4 · 三方同屏 · 牌面翻开",
            DramaLocation.Classroom,
            [
                new(ActorId.Teacher, StageSlot.Left, ActorMood.Tense),
                new(ActorId.Child, StageSlot.Center, ActorMood.Hurt),
                new(ActorId.Parent, StageSlot.Right, ActorMood.Tense),
            ],
            ActorId.None,
            "灯亮起。暗置的牌一张张翻到桌面上，冲突在沉默里结算。",
            "规则结算已在权威端完成；这里只呈现它落在三个人脸上的样子。",
            null,
            [],
            "跳过演示",
            new SkipPlayback()),

        TurnPhase.ExamAndRanking => new StageScene(
            "场 5 · 三方同屏 · 成绩单落定",
            DramaLocation.Classroom,
            [
                new(ActorId.Teacher, StageSlot.Left, ActorMood.Calm),
                new(ActorId.Child, StageSlot.Center, ActorMood.Hurt),
                new(ActorId.Parent, StageSlot.Right, ActorMood.Tense),
            ],
            ActorId.None,
            "成绩单被推到桌面中央。分数与名次落定——但三个人看到的，不是同一个数字。",
            "本端的成绩区间与名次只在裁剪视图允许的范围内呈现。",
            null,
            [],
            "收起成绩单",
            new DismissReport()),

        _ => role switch {
            Role.Child => new StageScene(
                "场 6 · 家 · 23:30",
                DramaLocation.LivingRoom,
                [
                    new(ActorId.Parent, StageSlot.Left, ActorMood.Tense),
                    new(ActorId.Child, StageSlot.Right, ActorMood.Hurt),
                ],
                ActorId.None,
                "夜里十一点半，房门虚掩着一条缝。客厅的灯还亮着，没人先开口。",
                "余韵阶段：认知滤镜按各自这一晚的经历更新。",
                null,
                [],
                "进入下一节点",
                new ProceedToNextNode()),

            Role.Parent => new StageScene(
                "场 6 · 家 · 23:30",
                DramaLocation.LivingRoom,
                [
                    new(ActorId.Parent, StageSlot.Left, ActorMood.Tense),
                    new(ActorId.Child, StageSlot.Right, ActorMood.Hurt),
                ],
                ActorId.None,
                "你收拾着碗筷，听见孩子房间里椅子挪动的声音。今晚的话，说对了吗？",
                "余韵阶段：认知滤镜按各自这一晚的经历更新。",
                null,
                [],
                "进入下一节点",
                new ProceedToNextNode()),

            _ => new StageScene(
                "场 6 · 年级组办公室 · 23:40",
                DramaLocation.TeacherOffice,
                [new(ActorId.Teacher, StageSlot.Center, ActorMood.Exhausted)],
                ActorId.None,
                "办公室只剩你一盏灯。花名册合上前，你又看了一眼那个下滑的名字。",
                "余韵阶段：认知滤镜按各自这一晚的经历更新。",
                null,
                [],
                "进入下一节点",
                new ProceedToNextNode()),
        },
    };

    // R1–R3、R5–R12：用本回合事件标题与阶段模板演出，等待逐章定制剧本替换
    private StageScene ChapterScene(Role role, TurnPhase phase, NodeId round)
    {
        var eventTitle = _config.GetNodeEvent(round).Title;
        var roleLine = role switch {
            Role.Child => "你",
            Role.Parent => "家长",
            _ => "班主任",
        };

        var scene = phase switch {
            TurnPhase.System => new StageScene(
                "场 1 · 事件落桌",
                DramaLocation.Classroom,
                role switch {
                    Role.Child => [
                        new(ActorId.Teacher, StageSlot.Left, ActorMood.Tense),
                        new(ActorId.Child, StageSlot.Right, ActorMood.Tense),
                    ],
                    Role.Parent => [
                        new(ActorId.Teacher, StageSlot.Left, ActorMood.Tense),
                        new(ActorId.Parent, StageSlot.Right, ActorMood.Tense),
                    ],
                    _ => [new(ActorId.Teacher, StageSlot.Center, ActorMood.Tense)],
                },
                ActorId.None,
                $"本回合：{eventTitle}。它先以一条消息、一张单据或一次点名，落到这个家里。",
                $"这是{roleLine}这一回合必须接住的第一件事；另外两方已经在心里算了自己的账。",
                new StageProp(eventTitle, $"节点 {round} · {round.GetAct().GetActName()}\n本回合固定事件"),
                EventChoices(role, round),
                "已阅 · 进入本回合",
                new Acknowledge()),

            TurnPhase.Communication => new StageScene(
                "场 2 · 三方同屏",
                DramaLocation.Classroom,
                [
                    new(ActorId.Teacher, StageSlot.Left, ActorMood.Tense),
                    new(ActorId.Child, StageSlot.Center, ActorMood.Tense),
                    new(ActorId.Parent, StageSlot.Right, ActorMood.Tense),
                ],
                ActorId.None,
                "沟通窗口打开：三个人都在场，但每个人听见的版本都不一样。",
                "说出口的话会按各自的滤镜被听见；沉默也会被听见。",
                null,
                CommunicationChoices(role),
                "结束沟通",
                new EndCommunication()),

            TurnPhase.SecretAction => new StageScene(
                "场 3 · 关灯之后",
                role == Role.Child ? DramaLocation.BedroomNight : role == Role.Parent ? DramaLocation.LivingRoom : DramaLocation.TeacherOffice,
                [new(role == Role.Child ? ActorId.Child : role == Role.Parent ? ActorId.Parent : ActorId.Teacher, StageSlot.Center, ActorMood.Exhausted)],
                ActorId.None,
                "灯关掉以后，每个人都要独自做一个不会当场说出口的决定。",
                "暗置方案：另外两方看不到你的选择，阶段 4 才会翻牌。",
                null,
                role switch {
                    Role.Child => ActionChoices("ACT-C10", "ACT-C02"),
                    Role.Parent => ActionChoices("ACT-P04", "ACT-P01"),
                    _ => ActionChoices("ACT-T01", "ACT-T04"),
                },
                "封存空方案 · 什么都不做",
                new LockActions([])),

            TurnPhase.RevealAndResolution => new StageScene(
                "场 4 · 牌面翻开",
                DramaLocation.Classroom,
                [
                    new(ActorId.Teacher, StageSlot.Left, ActorMood.Tense),
                    new(ActorId.Child, StageSlot.Center, ActorMood.Hurt),
                    new(ActorId.Parent, StageSlot.Right, ActorMood.Tense),
                ],
                ActorId.None,
                "这一回合的暗牌被一张张翻到桌面上，冲突按规则结算。",
                "结算已经在权威端完成；舞台上看到的是它留在三个人脸上的痕迹。",
                null,
                [],
                "跳过演示",
                new SkipPlayback()),

            TurnPhase.ExamAndRanking => new StageScene(
                "场 5 · 成绩落定",
                DramaLocation.Classroom,
                [
                    new(ActorId.Teacher, StageSlot.Left, ActorMood.Calm),
                    new(ActorId.Child, StageSlot.Center, ActorMood.Hurt),
                    new(ActorId.Parent, StageSlot.Right, ActorMood.Tense),
                ],
                ActorId.None,
                "这一回合的分数与名次落定，但三个人看到的不是同一个数字。",
                "本端的成绩区间与名次只在裁剪视图允许的范围内呈现。",
                null,
                [],
                "收起成绩",
                new DismissReport()),

            _ => new StageScene(
                "场 6 · 余韵",
                role == Role.Teacher ? DramaLocation.TeacherOffice : DramaLocation.LivingRoom,
                role switch {
                    Role.Child => [
                        new(ActorId.Parent, StageSlot.Left, ActorMood.Tense),
                        new(ActorId.Child, StageSlot.Right, ActorMood.Hurt),
                    ],
                    Role.Parent => [
                        new(ActorId.Parent, StageSlot.Left, ActorMood.Tense),
                        new(ActorId.Child, StageSlot.Right, ActorMood.Hurt),
                    ],
                    _ => [new(ActorId.Teacher, StageSlot.Center, ActorMood.Exhausted)],
                },
                ActorId.None,
                "夜里，家里或办公室只剩一盏灯。这个回合结束了，但滤镜还在。",
                "余韵阶段：认知滤镜按各自这一回合的经历更新。",
                null,
                [],
                "进入下一节点",
                new ProceedToNextNode()),
        };

        return scene;
    }

    // 固定事件的 A/B 盲选（文案来自配置表，提交为 ChooseEventOption）
    private IReadOnlyList<StageChoice> EventChoices(Role role, NodeId round)
    {
        var nodeEvent = _config.GetNodeEvent(round);
        return [.. nodeEvent.Options
            .Where(option => option.Role == role)
            .Select(option => new StageChoice(
                option.Label,
                "事件盲选 · 阶段 4 才结算",
                new ChooseEventOption(nodeEvent.Id, option.Id),
                "sfx_paper_flip_card",
                nodeEvent.Id,
                StageChoiceArt.Event))];
    }

    private IReadOnlyList<StageChoice> CommunicationChoices(Role role) => role switch {
        Role.Child => [ScriptChoice("CARD_DEF_01", Channel.TrackA), ScriptChoice("CARD_DEF_02", Channel.TrackA)],
        Role.Parent => [ScriptChoice("CARD_COMP_02", Channel.TrackA), ScriptChoice("CARD_GUILT_01", Channel.TrackA)],
        _ => [ScriptChoice("CARD_COMP_05", Channel.TrackA), ScriptChoice("CARD_ATK_04", Channel.TrackA)],
    };

    private IReadOnlyList<StageChoice> ActionChoices(string firstId, string secondId) =>
        [ActionChoice(firstId), ActionChoice(secondId)];

    private StageChoice ScriptChoice(string cardId, Channel channel)
    {
        var card = _config.GetScriptCard(cardId);
        return new StageChoice(
            card.Line,
            $"话术卡 · {card.OvertIntent} · {channel.GetChineseName()}",
            new PlayScriptCard(card.Id, channel, [card.Line]),
            "sfx_wechat_send",
            card.Id,
            StageChoiceArt.ScriptCard);
    }

    private StageChoice ActionChoice(string cardId)
    {
        var card = _config.GetActionCard(cardId);
        var placement = card.Placement == CardPlacement.Open ? "明置" : "暗置";
        return new StageChoice(
            card.Name,
            $"行动牌 · {placement} · {card.ApCost} AP",
            new LockActions([new ActionSlotEntry(card.Id, card.Placement, card.ApCost)]),
            "sfx_stamp_seal",
            card.Id,
            StageChoiceArt.ActionCard);
    }
}

