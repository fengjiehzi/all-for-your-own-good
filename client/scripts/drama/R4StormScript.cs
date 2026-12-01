using AFYG.GameCore.Contracts;

namespace AFYG.Client.Drama;

/// <summary>
/// R4 · 高一下期末「第一次家长会风暴」（2017 年 7 月）三视角情景剧剧本。
/// 遵循林思远真源（592 分 / 第 4 名）、非反派化潜台词与克制写实演出。
/// </summary>
public static class R4StormScript
{
    public static IReadOnlyList<DramaBeat> Build(Role role) => role switch {
        Role.Child => BuildChildPerspective(),
        Role.Parent => BuildParentPerspective(),
        _ => BuildTeacherPerspective(),
    };

    private static IReadOnlyList<DramaBeat> BuildChildPerspective() => [
        new(
            Id: "c_01",
            SceneTitle: "场 1 · 高一(3)班走廊 · 17:45",
            Location: DramaLocation.Classroom,
            Actors: [
                new(ActorId.Teacher, StageSlot.Left, ActorMood.Exhausted, IsSpeaking: false),
                new(ActorId.Child, StageSlot.Right, ActorMood.Tense, IsSpeaking: false),
            ],
            Speaker: ActorId.None,
            Line: "2017 年 7 月，晚霞照得教室走廊闷热发烫。家长会刚散场，家长们还围在讲台前打听名次，你攥着折了一半的期末成绩单站在后门台阶上。",
            Subtext: "边上就是同桌林思远的考号：592 分，班级第 4 名；你的名字压在第 18 行，怎么看都扎眼。",
            PropCardTitle: "高一下期末成绩单（第 18 名）",
            PropCardBody: "你的估分区间：520~535（班级第 18 名）\n同桌 林思远：592 分（班级第 4 名）",
            NextBeatId: "c_02",
            SfxId: "sfx_school_bell_distant"),

        new(
            Id: "c_02",
            SceneTitle: "场 1 · 高一(3)班走廊 · 17:47",
            Location: DramaLocation.Classroom,
            Actors: [
                new(ActorId.Teacher, StageSlot.Left, ActorMood.Tense, IsSpeaking: true),
                new(ActorId.Child, StageSlot.Right, ActorMood.Tense, IsSpeaking: false),
            ],
            Speaker: ActorId.Teacher,
            Line: "“刚跟你家长在门口碰了个面。这回高一下期末掉到 18 名，暑假这轮衔接班可不能再松懈了，回家先把错题本补全。”",
            Subtext: "【老师背后压力】重点班保级线卡得紧，今天他一口气约谈了八位家长，嗓子早就哑了。",
            RedPen: new(1, "这回高一下期末掉到 18 名，暑假这轮衔接班可不能再松懈了", "【你考这点分拖了全班后腿，暑假别想歇，大人已经给你安排好了】"),
            Choices: [
                new(
                    "c1_explain",
                    "开口解释",
                    "“老师，我真没偷懒……后半学期每天熬到十二点半，写到最后脑子全是懵的。”",
                    "把实话摊出来试试 · 消耗少量精力",
                    new(San: +2, Self: +3, Sta: -2, TrustT: +5, IdealT: +2),
                    "c_03_explain",
                    "你没像平时那样硬憋着，试着把实在撑不住的实话说出了口。",
                    "sfx_paper_flip_card"),
                new(
                    "c1_obey",
                    "嘴上应承",
                    "“嗯，知道了老师。今晚回去我就把错题抄齐。”",
                    "省得当场挨说 · 憋伤自己心里",
                    new(San: -5, Self: -4, TrustT: -2, KpiT: +1),
                    "c_03_obey",
                    "你把想辩解的话全咽回肚子，照老样子拿一句“知道了”应付过去。",
                    "sfx_paper_flip_card"),
                new(
                    "c1_silent",
                    "低头走开",
                    "（把成绩单折巴折巴塞进校服兜，轻轻点了下头，转身往楼梯口走。）",
                    "先躲开这阵难堪 · 师生之间更生分",
                    new(Self: +2, San: -2, TrustT: -5, BurnoutT: +2),
                    "c_03_obey",
                    "走廊里全是同班同学和家长，你实在不想站在这儿让人围观。",
                    "sfx_door_creak_ajar"),
            ]),

        new(
            Id: "c_03_explain",
            SceneTitle: "场 1 · 高一(3)班走廊 · 17:49",
            Location: DramaLocation.Classroom,
            Actors: [
                new(ActorId.Teacher, StageSlot.Left, ActorMood.Warm, IsSpeaking: true),
                new(ActorId.Child, StageSlot.Right, ActorMood.Calm, IsSpeaking: false),
            ],
            Speaker: ActorId.Teacher,
            Line: "“……我也看见你眼底下发青了。别老死磕压轴偏题，把基础分拿稳比硬熬夜管用。今晚早点睡，你家长那边我替你缓和两句。”",
            Subtext: "【老师背后压力】这话在年级组教研会上根本没法明说，他还是压低嗓门递过来一张纸巾。",
            NextBeatId: "c_04"),

        new(
            Id: "c_03_obey",
            SceneTitle: "场 1 · 高一(3)班走廊 · 17:49",
            Location: DramaLocation.Classroom,
            Actors: [
                new(ActorId.Teacher, StageSlot.Left, ActorMood.Exhausted, IsSpeaking: true),
                new(ActorId.Child, StageSlot.Right, ActorMood.Hurt, IsSpeaking: false),
            ],
            Speaker: ActorId.Teacher,
            Line: "“行，知道抓紧就行。你妈在楼下等你呢，回去路上别犟嘴，大热天的大家都不容易。”",
            Subtext: "【老师背后压力】看你乖乖点头，他松了口气，也顺理成章觉得你心态挺稳，加点题量扛得住。",
            NextBeatId: "c_04"),

        new(
            Id: "c_04",
            SceneTitle: "场 2 · 客厅餐桌 · 19:40",
            Location: DramaLocation.LivingRoom,
            Actors: [
                new(ActorId.Parent, StageSlot.Left, ActorMood.Tense, IsSpeaking: true),
                new(ActorId.Child, StageSlot.Right, ActorMood.Tense, IsSpeaking: false),
            ],
            Speaker: ActorId.Parent,
            Line: "“坐下吃饭。刚才在教室门口班主任都跟我说了，人家林思远次次稳进前五！我就是怕你以后吃没学历的苦，才咬牙给你报了暑假双科强化班。”",
            Subtext: "【家长背后压力】餐桌边压着刚收到的房贷扣款短信和补习班收据，他怕稍微一松手，你下学期就被踢出重点班。",
            RedPen: new(1, "我就是怕你以后吃没学历的苦，才咬牙给你报了暑假双科强化班", "【考第 18 名就是不争气，花钱把你塞进补习班省得碍眼】"),
            PropCardTitle: "餐桌上的缴费单",
            PropCardBody: "高二暑期双科强化班：6,000 元\n备注：下周一开课，要求全勤",
            Choices: [
                new(
                    "c2_pushback",
                    "当场顶嘴",
                    "“张口闭口就是林思远！你们眼里除了排名表还有啥，看没看见我每天晚上几点睡的？”",
                    "把火气全顶回去 · 饭桌直接炸锅",
                    new(San: -7, Self: +4, TrustP: -9, AnxP: +8, EmpP: -4),
                    "c_05_clash",
                    "憋了一星期的委屈全冲口而出，你也知道这顿饭肯定吃不成了。",
                    "sfx_chopsticks_drop"),
                new(
                    "c2_negotiate",
                    "好好商量",
                    "“妈，我知道家里挣钱不容易。双科班排太满我真消化不了，能不能先报最差的那一科，留点空我自己整理错题？”",
                    "压着火气讲道理 · 看看家里肯不肯松口",
                    new(San: +4, Self: +5, Sta: +4, TrustP: +6, AnxP: -4, EmpP: +7),
                    "c_05_talk",
                    "你不想当场闹僵，试着跟家里讨一点喘气的空当。",
                    "sfx_paper_flip_card"),
                new(
                    "c2_swallow",
                    "闷头扒饭",
                    "（放轻筷子，埋头只扒碗里的白米饭，小声回了一句：“行，你们定吧，我吃饱了回屋写卷子。”）",
                    "躲过当场盘问 · 心里越憋越堵",
                    new(San: -6, Self: -8, TrustP: -4, AnxP: +3),
                    "c_05_cold",
                    "你甩下一句“你们定吧”，省得再吵，转身把自己关回屋里。",
                    "sfx_door_creak_ajar"),
            ]),

        new(
            Id: "c_05_clash",
            SceneTitle: "场 2 · 客厅餐桌 · 19:44",
            Location: DramaLocation.LivingRoom,
            Actors: [
                new(ActorId.Parent, StageSlot.Left, ActorMood.Hurt, IsSpeaking: true),
                new(ActorId.Child, StageSlot.Right, ActorMood.Hurt, IsSpeaking: false),
            ],
            Speaker: ActorId.Parent,
            Line: "“我天天在单位加班图个啥？不都是为了你！现在嫌我啰嗦，将来走上社会没人管你、到处碰壁的时候看你哭给谁看！”",
            Subtext: "【家长背后压力】筷子磕在碗边发出轻响，他气急的其实不是你顶嘴，是觉得自己拼命操心却讨了嫌。",
            NextBeatId: "c_06"),

        new(
            Id: "c_05_talk",
            SceneTitle: "场 2 · 客厅餐桌 · 19:44",
            Location: DramaLocation.LivingRoom,
            Actors: [
                new(ActorId.Parent, StageSlot.Left, ActorMood.Calm, IsSpeaking: true),
                new(ActorId.Child, StageSlot.Right, ActorMood.Calm, IsSpeaking: false),
            ],
            Speaker: ActorId.Parent,
            Line: "“……行吧，那暑假先报一科试试看。你快去冲个凉早点躺下，别坐书桌前又磨蹭到半夜。”",
            Subtext: "【家长背后压力】听你冒出一句“家里挣钱不容易”，他紧绷了一晚上的脸一下子缓和下来。",
            NextBeatId: "c_06"),

        new(
            Id: "c_05_cold",
            SceneTitle: "场 2 · 客厅餐桌 · 19:44",
            Location: DramaLocation.LivingRoom,
            Actors: [
                new(ActorId.Parent, StageSlot.Left, ActorMood.Tense, IsSpeaking: true),
                new(ActorId.Child, StageSlot.Right, ActorMood.Exhausted, IsSpeaking: false),
            ],
            Speaker: ActorId.Parent,
            Line: "“你这叫什么态度……问两句连声都不吭！去吧去吧，赶紧把数学卷子做了！”",
            Subtext: "【家长背后压力】你越闷头不说话，在他眼里越像是敷衍顶撞，心里的无名火反倒烧得更旺。",
            NextBeatId: "c_06"),

        new(
            Id: "c_06",
            SceneTitle: "场 3 · 深夜卧室书桌 · 22:35",
            Location: DramaLocation.BedroomNight,
            Actors: [
                new(ActorId.Child, StageSlot.Center, ActorMood.Exhausted, IsSpeaking: false),
            ],
            Speaker: ActorId.None,
            Line: "夜深了，台灯照着摊开的数学教辅，底下压着你画了一半的速写本。门缝外头隐隐传来家长压低嗓门发微信语音的动静。",
            Subtext: "眼皮直打架，今晚最后这点清醒工夫，你打算干点啥？",
            Choices: [
                new(
                    "c3_eavesdrop",
                    "门缝偷听",
                    "（故意把书页翻出响动打掩护，蹑手蹑脚凑到门缝边听外头的微信语音。）",
                    "ACT-C06 门缝偷听 · 截获零星关键词",
                    new(San: -3, Self: +2, Sta: -4, TrustP: -3),
                    "c_07_eavesdrop",
                    "外头什么都瞒着你，你只能自己凑到门边打听他们背地里商量了啥。",
                    "sfx_door_creak_ajar"),
                new(
                    "c3_sketch",
                    "偷画几笔",
                    "（反手轻按门锁，把教辅往旁边一推，从带锁抽屉里摸出速写本接着画。）",
                    "给自己透口气 · 恢复心理状态（小心查房）",
                    new(San: +6, Self: +9, Sta: +4),
                    "c_07_sketch",
                    "就画这十分钟，铅笔擦过纸面的时候，你才觉得脑子稍微清净了点。",
                    "sfx_drawer_lock"),
                new(
                    "c3_icebreak",
                    "端水缓和",
                    "（深吸一口气拧开门，拎着水壶走到客厅餐桌边：“妈，我写完两套题了，顺手给您也倒杯温水。”）",
                    "主动递个台阶 · 费精力但缓和关系",
                    new(San: +4, Self: +4, Sta: -6, TrustP: +9, AnxP: -7, EmpP: +8),
                    "c_07_icebreak",
                    "你自己也累得够呛，还是先推开门递了个台阶过去。",
                    "sfx_cup_set_down"),
            ]),

        new(
            Id: "c_07_eavesdrop",
            SceneTitle: "场 3 · 深夜卧室门后 · 22:38",
            Location: DramaLocation.BedroomNight,
            Actors: [
                new(ActorId.Child, StageSlot.Center, ActorMood.Tense, IsSpeaking: false),
            ],
            Speaker: ActorId.None,
            Line: "门外断断续续飘进来几个词：“……高二可不能松……补习班名额先占着……别让他老分心画那些没用的……”紧接着拖鞋声往这边来了，你赶紧缩回椅子上。",
            PropCardTitle: "【门缝偷听 · 零星字眼】",
            PropCardBody: "听清的词：[\"补习名额\", \"高二抓紧\", \"别分心\"]\n（没听见具体交多少钱，但家校私底下已经商量好要加码了）",
            NextBeatId: "c_end",
            SfxId: "sfx_wechat_receive"),

        new(
            Id: "c_07_sketch",
            SceneTitle: "场 3 · 深夜卧室书桌 · 22:40",
            Location: DramaLocation.BedroomNight,
            Actors: [
                new(ActorId.Child, StageSlot.Center, ActorMood.Warm, IsSpeaking: false),
            ],
            Speaker: ActorId.None,
            Line: "门锁轻咔一声扣上，客厅里的动静隔在了外头。台灯底下，你在速写本页脚画了一扇大敞的窗户，窗外头没有倒计时，也没有大红榜。",
            NextBeatId: "c_end",
            SfxId: "sfx_notebook_write"),

        new(
            Id: "c_07_icebreak",
            SceneTitle: "场 3 · 客厅水台边 · 22:40",
            Location: DramaLocation.LivingRoom,
            Actors: [
                new(ActorId.Parent, StageSlot.Left, ActorMood.Warm, IsSpeaking: true),
                new(ActorId.Child, StageSlot.Right, ActorMood.Warm, IsSpeaking: false),
            ],
            Speaker: ActorId.Parent,
            Line: "“……放桌边吧，你也别喝凉水伤胃。赶紧回去睡，明早妈给你煎个荷包蛋。”",
            Subtext: "【家长背后压力】他盯着水杯愣了两秒，顺手把手机里正要给补习机构确认续费的页面划掉了。",
            NextBeatId: "c_end",
            SfxId: "sfx_cup_set_down"),

        new(
            Id: "c_end",
            SceneTitle: "幕末余韵 · 2017 年 7 月这晚之后",
            Location: DramaLocation.BedroomNight,
            Actors: [
                new(ActorId.Child, StageSlot.Center, ActorMood.Calm, IsSpeaking: false),
            ],
            Speaker: ActorId.None,
            Line: "高一就这么过完了。窗外知了叫个没完，决定命运的高二马上要来。点下面看看今晚的《摘掉滤镜真相对照》。",
            IsEndingSummary: true,
            SfxId: "sfx_camera_shutter_memory"),
    ];

    private static IReadOnlyList<DramaBeat> BuildParentPerspective() => [
        new(
            Id: "p_01",
            SceneTitle: "场 1 · 高一(3)班教室门口 · 17:42",
            Location: DramaLocation.Classroom,
            Actors: [
                new(ActorId.Parent, StageSlot.Left, ActorMood.Tense, IsSpeaking: false),
                new(ActorId.Teacher, StageSlot.Right, ActorMood.Exhausted, IsSpeaking: true),
            ],
            Speaker: ActorId.Teacher,
            Line: "“家长，这回期末他排第 18，离重点班保级线就差几分。你看同桌林思远稳在第 4 名 592 分，高二要是不抓紧，一滑下去就难追了。”",
            Subtext: "【你的背后压力】你刚请半天假扣了绩效赶过来，包里还揣着下个月 6,000 块补习费和房贷的账单。",
            PropCardTitle: "微信私聊 & 成绩估分条",
            PropCardBody: "孩子估分区间：515~540（班级第 18 名）\n同桌林思远：592 分（第 4 名）\n注：你并不知道孩子现在心里的承压和疲惫程度",
            Choices: [
                new(
                    "p1_push",
                    "当场表态",
                    "“王老师您放心！今晚回家我就给他把强化班报上，手机课外书全收干净。”",
                    "顺着老师话头严抓 · 自己更急、孩子更抵触",
                    new(AnxP: +7, EmpP: -4, KpiT: +3, TrustP: -5, San: -4),
                    "p_02_push",
                    "你在班主任跟前拍了胸脯，一路骑车回家满脑子都是绝对不能掉队。",
                    "sfx_wechat_send"),
                new(
                    "p1_ask",
                    "问问状态",
                    "“王老师，掉到 18 名我也着急，可孩子这阵子夜里老翻来覆去睡不着……他白天在班里精气神咋样？”",
                    "先问人再问分 · 稍微稳住点心神",
                    new(AnxP: -4, EmpP: +7, TrustP: +4, BurnoutT: +1),
                    "p_02_ask",
                    "你强压着心慌，头一回没光盯着名次，问了句孩子最近精气神怎么样。",
                    "sfx_paper_flip_card"),
                new(
                    "p1_compare",
                    "打听补课",
                    "“林思远那孩子是不是在外头报了一对一？多少钱都行，只要能拉回前十，我们咬牙也报。”",
                    "拿前排尖子生比着来 · 钱包和心气一起吃紧",
                    new(AnxP: +10, ExtP: +4, EmpP: -5, FundK: -3),
                    "p_02_push",
                    "生怕一步落后步步落后，你盘算着砸钱先把分数稳住。",
                    "sfx_wechat_send"),
            ]),

        new(
            Id: "p_02_push",
            SceneTitle: "场 1 · 教室走廊 · 17:46",
            Location: DramaLocation.Classroom,
            Actors: [
                new(ActorId.Parent, StageSlot.Left, ActorMood.Tense, IsSpeaking: false),
                new(ActorId.Teacher, StageSlot.Right, ActorMood.Tense, IsSpeaking: true),
            ],
            Speaker: ActorId.Teacher,
            Line: "“家里能这么配合就好办了。高二这一年最要紧，晚上作息您盯紧些，在学校我也多盯着他。”",
            NextBeatId: "p_03"),

        new(
            Id: "p_02_ask",
            SceneTitle: "场 1 · 教室走廊 · 17:46",
            Location: DramaLocation.Classroom,
            Actors: [
                new(ActorId.Parent, StageSlot.Left, ActorMood.Calm, IsSpeaking: false),
                new(ActorId.Teacher, StageSlot.Right, ActorMood.Warm, IsSpeaking: true),
            ],
            Speaker: ActorId.Teacher,
            Line: "“说实在的，他这几周下午上课确实有点发蔫。暑假补课别排得太死，先把觉睡足了，比硬刷两套卷子管用。”",
            NextBeatId: "p_03"),

        new(
            Id: "p_03",
            SceneTitle: "场 2 · 客厅餐桌 · 19:40",
            Location: DramaLocation.LivingRoom,
            Actors: [
                new(ActorId.Parent, StageSlot.Left, ActorMood.Tense, IsSpeaking: false),
                new(ActorId.Child, StageSlot.Right, ActorMood.Tense, IsSpeaking: false),
            ],
            Speaker: ActorId.Child,
            Line: "“……妈，我吃好了。刚才有道数学大题还差两步，我先回屋算完。”",
            Subtext: "【你眼里的孩子】碗里饭剩了一大半，眼神一直绕着成绩单躲，怎么看都像敷衍着想赶紧溜。",
            RedPen: new(2, "刚才有道数学大题还差两步，我先回屋算完", "【压根不想听我讲道理，考第 18 名还这副吊儿郎当的样】"),
            Choices: [
                new(
                    "p2_lecturing",
                    "拍板加课",
                    "“站住！吃两口就跑啥？看看林思远考 592，再看看你表哥陈子轩稳在 655 以上！这周六起强化班必须去上！”",
                    "花 6K 硬报补习班 · 狠狠扎伤孩子",
                    new(FundK: -6, AnxP: +8, EmpP: -6, San: -9, Self: -6, TrustP: -10, Trauma: +1),
                    "p_04_storm",
                    "吼出口那一秒你就觉着话说重了，可你真怕自己一心软，他就彻底泄劲了。",
                    "sfx_chopsticks_drop"),
                new(
                    "p2_guilt",
                    "掏心诉苦",
                    "“我跟你爸在单位熬夜加班、省吃俭用不都是为了供你念书？你自己不争气，对得起家里人吗？”",
                    "拿家里辛苦逼他听话 · 娘俩一块儿憋屈",
                    new(AnxP: +4, EmpP: -2, San: -7, Self: -7, TrustP: -6),
                    "p_04_cold",
                    "你心里也委屈得慌，账单和单位的破事谁也没法帮着扛，只能拿辛苦去压他上进。",
                    "sfx_wechat_send"),
                new(
                    "p2_listen",
                    "缓口说话",
                    "“先别急着起座，把碗里的汤喝完。下午开家长会我确实急了点……是不是最近天天熬太晚，脑子转不动了？”",
                    "自己先软下来 · 屋里气氛松快些，可你心里还是打鼓",
                    new(AnxP: -8, EmpP: +12, San: +7, Self: +5, TrustP: +10),
                    "p_04_warm",
                    "你把嘴边那堆排名数字咽回去了，头一回好好端详了一眼对面坐着的孩子。",
                    "sfx_cup_set_down"),
            ]),

        new(
            Id: "p_04_storm",
            SceneTitle: "场 2 · 客厅餐桌 · 19:45",
            Location: DramaLocation.LivingRoom,
            Actors: [
                new(ActorId.Parent, StageSlot.Left, ActorMood.Hurt, IsSpeaking: false),
                new(ActorId.Child, StageSlot.Right, ActorMood.Hurt, IsSpeaking: true),
            ],
            Speaker: ActorId.Child,
            Line: "“行，你们爱报就报吧！反正我考多少分都比不过林思远跟我表哥！”（他一把推开椅子转身进屋，门在身后砰地甩上了。）",
            NextBeatId: "p_05"),

        new(
            Id: "p_04_cold",
            SceneTitle: "场 2 · 客厅餐桌 · 19:45",
            Location: DramaLocation.LivingRoom,
            Actors: [
                new(ActorId.Parent, StageSlot.Left, ActorMood.Exhausted, IsSpeaking: false),
                new(ActorId.Child, StageSlot.Right, ActorMood.Exhausted, IsSpeaking: true),
            ],
            Speaker: ActorId.Child,
            Line: "“……对不起。我去写卷子了。”（他埋着头，声音小得跟蚊子哼似的，一眼都没往你这边看。）",
            NextBeatId: "p_05"),

        new(
            Id: "p_04_warm",
            SceneTitle: "场 2 · 客厅餐桌 · 19:45",
            Location: DramaLocation.LivingRoom,
            Actors: [
                new(ActorId.Parent, StageSlot.Left, ActorMood.Warm, IsSpeaking: false),
                new(ActorId.Child, StageSlot.Right, ActorMood.Warm, IsSpeaking: true),
            ],
            Speaker: ActorId.Child,
            Line: "“……嗯，后半学期物理电磁学老卡壳，越熬夜越慌。妈，暑假补习班我能只报物理这一科吗？”",
            NextBeatId: "p_05"),

        new(
            Id: "p_05",
            SceneTitle: "场 3 · 卧室门外走廊 · 22:30",
            Location: DramaLocation.LivingRoom,
            Actors: [
                new(ActorId.Parent, StageSlot.Center, ActorMood.Tense, IsSpeaking: false),
            ],
            Speaker: ActorId.None,
            Line: "22:30，客厅只留着玄关那盏暗黄小灯。他房门掩着一条缝，屋里静悄悄的，听不出是在写卷子还是在发呆。",
            Choices: [
                new(
                    "p3_raid",
                    "推门查房",
                    "（直接拧开门把手走进去：“这么晚了别躲屋里玩手机，把练习册拿出来我瞧瞧！”）",
                    "ACT-P01 突击查房 · 抓现行或落一身愧疚",
                    new(AnxP: +3, EmpP: +4, San: -5, TrustP: -8),
                    "p_06_raid",
                    "门推开一看，他正趴在满桌卷子里写题，你鼻子一下就酸了。",
                    "sfx_door_creak_ajar"),
                new(
                    "p3_milk",
                    "端杯热奶",
                    "（热了半杯纯牛奶，轻敲两下门等里面应了声，放到门边矮柜上：“喝完赶紧睡，明早不催你早起。”）",
                    "ACT-P07 温柔托底 · 明显缓和母子关系",
                    new(AnxP: -9, EmpP: +10, San: +8, Sta: +6, TrustP: +9),
                    "p_06_milk",
                    "你站在门口忍住没往里闯，留了半杯热牛奶，谁也没下不来台。",
                    "sfx_cup_set_down"),
                new(
                    "p3_wechat",
                    "私聊老师",
                    "（忍住没推门，坐回餐桌给班主任发微信：“王老师，孩子今晚闷着头一句话不说，我真不知道咋沟通了。”）",
                    "轨道 B 家校私聊 · 自己踏实点，却给老师添了压",
                    new(AnxP: -3, EmpP: +2, BurnoutT: +4, KpiT: +2),
                    "p_06_wechat",
                    "大晚上的，你把这份无助一股脑转给了同样还没歇下的班主任。",
                    "sfx_wechat_send"),
            ]),

        new(
            Id: "p_06_raid",
            SceneTitle: "场 3 · 卧室门边 · 22:33",
            Location: DramaLocation.BedroomNight,
            Actors: [
                new(ActorId.Parent, StageSlot.Left, ActorMood.Hurt, IsSpeaking: false),
                new(ActorId.Child, StageSlot.Right, ActorMood.Exhausted, IsSpeaking: false),
            ],
            Speaker: ActorId.None,
            Line: "门推开，桌上没手机也没漫画书，台灯底下摊着本写了大半的数学错题本。他猛地一惊抬头看你，眼里全是戒备。",
            NextBeatId: "p_end",
            SfxId: "sfx_lamp_switch_buzz"),

        new(
            Id: "p_06_milk",
            SceneTitle: "场 3 · 卧室门外 · 22:33",
            Location: DramaLocation.LivingRoom,
            Actors: [
                new(ActorId.Parent, StageSlot.Center, ActorMood.Warm, IsSpeaking: false),
            ],
            Speaker: ActorId.None,
            Line: "过了几秒，门缝悄悄拉开一点，那杯热牛奶被端了进去，里头轻轻飘出一句：“谢谢妈。”",
            NextBeatId: "p_end",
            SfxId: "sfx_cup_set_down"),

        new(
            Id: "p_06_wechat",
            SceneTitle: "场 3 · 客厅餐桌 · 22:33",
            Location: DramaLocation.LivingRoom,
            Actors: [
                new(ActorId.Parent, StageSlot.Center, ActorMood.Exhausted, IsSpeaking: false),
            ],
            Speaker: ActorId.None,
            Line: "微信那头隔了半分钟才弹回一行字：“收到，家长您先沉住气，明天午休我找他单独聊五分钟。”",
            NextBeatId: "p_end",
            SfxId: "sfx_wechat_receive"),

        new(
            Id: "p_end",
            SceneTitle: "幕末余韵 · 2017 年 7 月这晚之后",
            Location: DramaLocation.LivingRoom,
            Actors: [
                new(ActorId.Parent, StageSlot.Center, ActorMood.Calm, IsSpeaking: false),
            ],
            Speaker: ActorId.None,
            Line: "客厅挂钟走过十一点。当爹妈的嘴上说着“为你好”，落到孩子耳朵里到底成了什么味？点下面看看《摘掉滤镜真相对照》。",
            IsEndingSummary: true,
            SfxId: "sfx_camera_shutter_memory"),
    ];

    private static IReadOnlyList<DramaBeat> BuildTeacherPerspective() => [
        new(
            Id: "t_01",
            SceneTitle: "场 1 · 高一(3)班讲台前 · 17:40",
            Location: DramaLocation.Classroom,
            Actors: [
                new(ActorId.Teacher, StageSlot.Left, ActorMood.Exhausted, IsSpeaking: false),
                new(ActorId.Parent, StageSlot.Right, ActorMood.Tense, IsSpeaking: false),
            ],
            Speaker: ActorId.None,
            Line: "2017 年 7 月家长会刚散，教务处就通报了年级一本率考核线：你带的 3 班重点线人数排在年级第四，门口还有三位家长排着队等你给个说法。",
            Subtext: "【你的现实约束】每回合只有 3 点精力配额（ATTN_T），至少得留 1 点稳住全班 50 号人的平均分大盘。",
            PropCardTitle: "高一(3)班 · 教务处红笔花名册",
            PropCardBody: "学霸 林思远：592 分（班级第 4 名，稳冲清北苗子）\n重点关注临界生（主角）：528 分（第 18 名，较上次下滑 4 名）",
            NextBeatId: "t_02",
            SfxId: "sfx_school_bell_distant"),

        new(
            Id: "t_02",
            SceneTitle: "场 2 · 夜晚教师办公室 · 20:15",
            Location: DramaLocation.TeacherOffice,
            Actors: [
                new(ActorId.Teacher, StageSlot.Left, ActorMood.Exhausted, IsSpeaking: false),
                new(ActorId.Parent, StageSlot.Right, ActorMood.Tense, IsSpeaking: true),
            ],
            Speaker: ActorId.Parent,
            Line: "【微信私聊弹窗】“王老师您好，大晚上打扰您了！孩子这回掉到 18 名，我急得整宿合不上眼，他上课是不是老走神？明天您能不能盯严点，我们再给他加个高价强化班？”",
            Subtext: "【你眼里的消息】家长群的焦虑全压到你这头来了，他们哪知道你今天光期末卷就批了一百五十份。",
            RedPen: new(1, "我急得整宿合不上眼，他上课是不是老走神？明天您能不能盯严点", "【分数掉下来就是你老师没盯到位，再不提分家长群要闹了】"),
            Choices: [
                new(
                    "t1_kpi_push",
                    "顺话加码",
                    "“家长您放心，高二前绝不能松弦。周末强化班抓紧报上，在班里我也每天抽查他背诵和错题。”",
                    "先安抚家长保住考核 · 自己更累、学生压力更大",
                    new(KpiT: +5, BurnoutT: +7, IdealT: -5, AnxP: +6, San: -6, TrustT: -5),
                    "t_03_push",
                    "你顺着家长的心思回了句最保险的话，可自己和那孩子肩上都又多了一副担子。",
                    "sfx_wechat_send"),
                new(
                    "t1_protect",
                    "实话护着",
                    "“家长先别上火，他这回滑坡主要是最近睡得太差、弦绷太紧。暑假补课千万别排满，先让他喘两天，状态稳住了分自然上来。”",
                    "讲句实在良心话 · 冒着被嫌“抓得不严”的风险",
                    new(KpiT: -2, BurnoutT: +2, IdealT: +7, AnxP: -6, EmpP: +6, San: +5, TrustT: +6),
                    "t_03_protect",
                    "你顶着家长可能投诉“不够负责”的风险，替那个快绷断的孩子说了句实在话。",
                    "sfx_wechat_send"),
                new(
                    "t1_diplomatic",
                    "稳妥官话",
                    "“高一期末全班都在适应期，一本线压力都大。先跟着学校复习进度走，家里做好饭菜后勤就行。”",
                    "省心维稳 · 少给自己揽事，但家长未必踏实",
                    new(KpiT: +2, BurnoutT: -3, AnxP: +3),
                    "t_03_diplomatic",
                    "你用一套滴水不漏的标准回复挡回了过度催促，好留点精力应付明早七点的早读。",
                    "sfx_wechat_send"),
            ]),

        new(
            Id: "t_03_push",
            SceneTitle: "场 2 · 夜晚教师办公室 · 20:18",
            Location: DramaLocation.TeacherOffice,
            Actors: [
                new(ActorId.Teacher, StageSlot.Left, ActorMood.Tense, IsSpeaking: false),
                new(ActorId.Parent, StageSlot.Right, ActorMood.Calm, IsSpeaking: true),
            ],
            Speaker: ActorId.Parent,
            Line: "“太谢谢您了王老师！那我就放心交给他妈去缴费了，麻烦您平时多严管着点！”",
            NextBeatId: "t_04"),

        new(
            Id: "t_03_protect",
            SceneTitle: "场 2 · 夜晚教师办公室 · 20:18",
            Location: DramaLocation.TeacherOffice,
            Actors: [
                new(ActorId.Teacher, StageSlot.Left, ActorMood.Warm, IsSpeaking: false),
                new(ActorId.Parent, StageSlot.Right, ActorMood.Calm, IsSpeaking: true),
            ],
            Speaker: ActorId.Parent,
            Line: "“……听您这么讲我心里有底了，那今晚我好好跟孩子商量商量，不硬逼着报两科了。”",
            NextBeatId: "t_04"),

        new(
            Id: "t_03_diplomatic",
            SceneTitle: "场 2 · 夜晚教师办公室 · 20:18",
            Location: DramaLocation.TeacherOffice,
            Actors: [
                new(ActorId.Teacher, StageSlot.Left, ActorMood.Exhausted, IsSpeaking: false),
                new(ActorId.Parent, StageSlot.Right, ActorMood.Tense, IsSpeaking: true),
            ],
            Speaker: ActorId.Parent,
            Line: "“行行行，辛苦您了。那周末我还是先去外头机构听两节试听课吧。”",
            NextBeatId: "t_04"),

        new(
            Id: "t_04",
            SceneTitle: "场 3 · 教师办公室加班夜 · 22:20",
            Location: DramaLocation.TeacherOffice,
            Actors: [
                new(ActorId.Teacher, StageSlot.Center, ActorMood.Exhausted, IsSpeaking: false),
            ],
            Speaker: ActorId.None,
            Line: "22:20，整层教学楼就剩你办公室还亮着日光灯。你刚划出 1 点精力（ATTN_T）编完明天全班的复习讲义，手里还剩最后一点精力：",
            Subtext: "花名册第 18 名边上贴着一张明天约谈的便利贴，搪瓷杯里的浓茶早就凉透了。",
            Choices: [
                new(
                    "t2_talk_child",
                    "私下宽心",
                    "（给那孩子留张免抄错题的小纸条：“明天午休来办公室坐五分钟，别带卷子，咱俩聊聊最近咋缓过来。”）",
                    "ACT-T05 私下护航 · 明显拉近师生信任",
                    new(IdealT: +7, BurnoutT: +4, San: +6, Self: +4, TrustT: +10),
                    "t_05_care",
                    "忙了一整天，你还是决定把最后这点心思留给那个差点被排名压垮的十六岁孩子。",
                    "sfx_notebook_write"),
                new(
                    "t2_overtime_kpi",
                    "死磕排名",
                    "（端起冷茶灌了一口，接着批完班级前十名的压轴加练卷，把全班平均分再往上拽两分。）",
                    "保住年级考核红线 · 自己熬得快散架",
                    new(KpiT: +7, BurnoutT: +10, IdealT: -5),
                    "t_05_kpi",
                    "红笔写干了一支又换一支。年级主任要的平均分保住了，你却觉得眼皮发沉、心里发木。",
                    "sfx_red_pen_slash"),
                new(
                    "t2_rest",
                    "关灯回家",
                    "（合上红笔花名册，伸手关掉顶灯拎起包：“今儿就到这儿，我得先睡个整觉，明早才能扛住班里这五十号人。”）",
                    "ACT-T04 个人休整 · 缓一缓职业倦怠",
                    new(BurnoutT: -14, IdealT: +2),
                    "t_05_rest",
                    "你既当不了圣人也不想熬成机器，拉灭电灯走出了教学楼。",
                    "sfx_lamp_switch_buzz"),
            ]),

        new(
            Id: "t_05_care",
            SceneTitle: "场 3 · 夜晚教师办公室 · 22:25",
            Location: DramaLocation.TeacherOffice,
            Actors: [
                new(ActorId.Teacher, StageSlot.Left, ActorMood.Warm, IsSpeaking: false),
                new(ActorId.Child, StageSlot.Right, ActorMood.Warm, IsSpeaking: false),
            ],
            Speaker: ActorId.None,
            Line: "你把那张免抄错题的纸条夹进明早要发下去的作业本最底下。窗外操场漆黑安静，一张小纸条换不来明天立竿见影涨分，可至少能拉这孩子一把。",
            NextBeatId: "t_end",
            SfxId: "sfx_paper_flip_card"),

        new(
            Id: "t_05_kpi",
            SceneTitle: "场 3 · 夜晚教师办公室 · 22:45",
            Location: DramaLocation.TeacherOffice,
            Actors: [
                new(ActorId.Teacher, StageSlot.Center, ActorMood.Exhausted, IsSpeaking: false),
            ],
            Speaker: ActorId.None,
            Line: "在最后一份卷子右上角落下红字总分时，你盯了半晌，居然想不起来背面印着的是哪道大题。",
            NextBeatId: "t_end",
            SfxId: "sfx_red_pen_slash"),

        new(
            Id: "t_05_rest",
            SceneTitle: "场 3 · 教学楼走廊灯灭 · 22:25",
            Location: DramaLocation.TeacherOffice,
            Actors: [
                new(ActorId.Teacher, StageSlot.Center, ActorMood.Calm, IsSpeaking: false),
            ],
            Speaker: ActorId.None,
            Line: "啪嗒一声，办公室日光灯灭了。晚风顺着楼梯口吹上来，你长舒一口气，觉得高二这一年自己还能陪这帮孩子接着扛。",
            NextBeatId: "t_end",
            SfxId: "sfx_lamp_switch_buzz"),

        new(
            Id: "t_end",
            SceneTitle: "幕末余韵 · 2017 年 7 月这晚之后",
            Location: DramaLocation.TeacherOffice,
            Actors: [
                new(ActorId.Teacher, StageSlot.Center, ActorMood.Calm, IsSpeaking: false),
            ],
            Speaker: ActorId.None,
            Line: "家长会的风波总算消停。夹在年级一本率考核、家长微信群和五十个半大孩子中间，你交出了今晚的答卷。点下面查看《摘掉滤镜真相对照》。",
            IsEndingSummary: true,
            SfxId: "sfx_camera_shutter_memory"),
    ];
}
