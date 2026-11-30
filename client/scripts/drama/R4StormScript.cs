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
            Line: "2017 年 7 月，晚霞把教室走廊照得发烫。家长会刚散场，家长们围在讲台前，你攥着折叠了一半的期末成绩单站在后门台阶上。",
            Subtext: "旁边就是同桌林思远的考号——592 分，班级第 4 名；你的名字压在第 18 行，像一块没擦干净的粉笔印。",
            PropCardTitle: "高一下期末成绩单（第 18 名）",
            PropCardBody: "你的成绩区间：520~535（排名 18）\n同桌 林思远：592 分（班级第 4 名）",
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
            Line: "“刚和你家长在门口聊了几句。这次高一下期末掉到 18 名，暑假这轮衔接班不能再松了，明天回去先把错题本补齐。”",
            Subtext: "【老师背后压力】重点班保级红线就在眼前，他一天已经约谈了八个家长，嗓子哑得发紧。",
            RedPen: new(1, "这次高一下期末掉到 18 名，暑假这轮衔接班不能再松了", "【你在拖全班后腿，家长和老师已经替你定好暑假】"),
            Choices: [
                new(
                    "c1_explain",
                    "坦诚试探",
                    "“老师，我不是没学……后半学期每天熬到十二点半，卷子做到最后脑子都是空白的。”",
                    "试探老师真实态度 · 消耗少量精力",
                    new(San: +2, Self: +3, Sta: -2, TrustT: +5, IdealT: +2),
                    "c_03_explain",
                    "你尝试把疲惫说出口，而不是用沉默硬扛。",
                    "sfx_paper_flip_card"),
                new(
                    "c1_obey",
                    "表面顺从",
                    "“嗯，知道了，老师。今晚回去我就把错题抄完。”",
                    "避免当场起冲突 · 消耗自身心理防线",
                    new(San: -5, Self: -4, TrustT: -2, KpiT: +1),
                    "c_03_obey",
                    "你咽下了所有解释，用最省事的『知道了』保护自己。",
                    "sfx_paper_flip_card"),
                new(
                    "c1_silent",
                    "低头避让",
                    "（把成绩单折进校服兜里，只轻轻点了一下头，转身先往楼梯口走。）",
                    "保住自我空间 · 降低师生沟通温度",
                    new(Self: +2, San: -2, TrustT: -5, BurnoutT: +2),
                    "c_03_obey",
                    "你不想在同学和家长围观的走廊里被当场公开处刑。",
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
            Line: "“……我看见你黑眼圈了。别死啃偏题，基础分保住比硬熬夜管用。回去好好睡一觉，家长那边我去缓和一下。”",
            Subtext: "【老师背后压力】这句话在年级组 KPI 会上是不能明说的，但他还是压低声音递了一张纸巾。",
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
            Line: "“行，态度端正就行。家长在楼下等你了，回去路上别顶嘴，大热天的都不容易。”",
            Subtext: "【老师背后压力】你的顺从让他松了口气，却也让他把你当成了『情绪稳定、只需加练』的普通学生。",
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
            Line: "“坐下吃饭。刚才在家长会门口我听班主任说了——林思远这次又是全班前五，我就怕你以后吃没学历的苦，才给你报了强化双科班。”",
            Subtext: "【家长背后压力】桌上摊着刚收到的房贷短信和补习班缴费单，他怕自己一旦放松，你就真的滑出重点班。",
            RedPen: new(1, "我就怕你以后吃没学历的苦，才给你报了强化双科班", "【考第 18 名就是不争气，花钱把你关进补习班才算交代】"),
            PropCardTitle: "餐桌上的缴费单",
            PropCardBody: "高二暑期强化双科班：6,000 元\n备注：下周一开课，建议全勤",
            Choices: [
                new(
                    "c2_pushback",
                    "情绪反击",
                    "“又是林思远！你们眼里是不是只有名次表，根本看不见我每天晚上几点睡的？”",
                    "宣泄委屈 · 剧烈消耗亲子信任与防线",
                    new(San: -7, Self: +4, TrustP: -9, AnxP: +8, EmpP: -4),
                    "c_05_clash",
                    "你终于把压了一周的委屈喊了出来，哪怕明知会引爆餐桌。",
                    "sfx_chopsticks_drop"),
                new(
                    "c2_negotiate",
                    "克制协商",
                    "“妈，我知道家里挣钱不容易。强化班太累我真的吸收不了，能不能只补最弱的一科，留点时间自己消化？”",
                    "有理有据争取喘息 · 需要高共情配合",
                    new(San: +4, Self: +5, Sta: +4, TrustP: +6, AnxP: -4, EmpP: +7),
                    "c_05_talk",
                    "你试图在不撕破脸的前提下，替自己争取一点喘息权。",
                    "sfx_paper_flip_card"),
                new(
                    "c2_swallow",
                    "沉默扒饭",
                    "（把筷子放轻，低头只夹眼前那盘青菜，小声回了一句：『随便你们安排吧，我吃饱了先回屋写作业。』）",
                    "保底不被追问 · 自我认同持续磨损",
                    new(San: -6, Self: -8, TrustP: -4, AnxP: +3),
                    "c_05_cold",
                    "你用『随便你们』关上了沟通的门，把情绪全部退回卧室。",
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
            Line: "“我天天加班图什么？还不是为你好！你现在嫌我烦，等将来进社会碰壁的时候谁心疼你！”",
            Subtext: "【家长背后压力】筷子落在碗沿的声音发抖——他最怕的不是你顶嘴，而是自己拼命付出却被当成敌人。",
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
            Line: "“……行吧，那先报一科试试。你先去洗澡休息，别一坐下来就熬到半夜。”",
            Subtext: "【家长背后压力】听到你说『挣钱不容易』那一刻，他紧绷了半天的肩膀突然塌下来半寸。",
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
            Line: "“什么态度这是……连话都不肯好好说一句。去吧去吧，把数学卷子先做了！”",
            Subtext: "【家长背后压力】你的沉默在他的滤镜里被读成了『敷衍和抗拒』，焦虑反而又往上窜了一截。",
            NextBeatId: "c_06"),

        new(
            Id: "c_06",
            SceneTitle: "场 3 · 深夜卧室书桌 · 22:35",
            Location: DramaLocation.BedroomNight,
            Actors: [
                new(ActorId.Child, StageSlot.Center, ActorMood.Exhausted, IsSpeaking: false),
            ],
            Speaker: ActorId.None,
            Line: "夜深了，台灯冷光照在摊开的数学教辅上，下面压着你画了一半的速写本。门缝外隐约传来家长压低声音发微信语音的动静。",
            Subtext: "精力所剩无几，你决定今晚这最后一点清醒时间怎么过。",
            Choices: [
                new(
                    "c3_eavesdrop",
                    "暗箱侦查",
                    "（把书翻出沙沙声做掩护，轻手轻脚贴近门缝听几句外面的微信语音。）",
                    "ACT-C06 门缝偷听 · 获取脱敏关键词碎片",
                    new(San: -3, Self: +2, Sta: -4, TrustP: -3),
                    "c_07_eavesdrop",
                    "在被全面屏蔽信息的房间里，你试图自己摸清大人背地里达成了什么决定。",
                    "sfx_door_creak_ajar"),
                new(
                    "c3_sketch",
                    "暗箱自保",
                    "（反手轻轻扣上门锁，把教辅推到一边，抽出带锁抽屉里的速写本接着画。）",
                    "守护自我认同 · 恢复心理防线（有被查房风险）",
                    new(San: +6, Self: +9, Sta: +4),
                    "c_07_sketch",
                    "画笔落在纸上的那十分钟，你觉得自己重新变回了完整的『人』，而不只是名次。",
                    "sfx_drawer_lock"),
                new(
                    "c3_icebreak",
                    "推门破冰",
                    "（深吸一口气拧开门，拿着空水杯走到客厅桌前：『妈，我刚写完两套题，给您也倒杯水吧。』）",
                    "主动破冰缓冲 · 极耗精力但修复关系",
                    new(San: +4, Self: +4, Sta: -6, TrustP: +9, AnxP: -7, EmpP: +8),
                    "c_07_icebreak",
                    "尽管自己也快撑不住，你还是先迈出了试探和解的一步。",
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
            Line: "门外只零星飘进几个词：『……高二不能松……补习班先占名额……别让他分心画那些……』随后拖鞋声朝这头走近，你迅速缩回书桌前。",
            PropCardTitle: "【门缝偷听 · 脱敏关键词碎片】",
            PropCardBody: "截获碎片：[\"补习名额\", \"高二收紧\", \"别分心\"]\n（未见具体转账数字，但察觉家校私聊已达成加码共识）",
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
            Line: "门锁扣上的轻微咔哒声隔开了客厅的声响。台灯下，你在速写本角落画了一扇透着晚风的窗户——外面没有倒计时牌，也没有排名表。",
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
            Line: "“……放这儿吧，你也别喝太凉的。早点睡，明天早上我给你煎个蛋。”",
            Subtext: "【家长背后压力】他盯着水杯看了两秒，把正准备发给补习机构确认续费的页面按灭了。",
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
            Line: "高一结束了。窗外蝉鸣彻夜不停，真正的分水岭高二正在前方亮起。点击下方查看本幕《剥除滤镜真相对照》。",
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
            Line: "“孩子家长，这次期末他排第 18，离重点班保级线就差几分。同桌林思远稳在第 4 名 592 分，高二再不抓紧很容易滑下去。”",
            Subtext: "【你的背后压力】你刚请假扣了半天绩效赶来开会，手里还攥着下个月 6,000 元补习班和房贷的对账单。",
            PropCardTitle: "微信私聊 & 成绩估算条",
            PropCardBody: "孩子估分区间：515~540（班级第 18 名）\n同桌林思远：592 分（第 4 名）\n备注：你并不知道孩子当前的真实心理防线与疲惫度",
            Choices: [
                new(
                    "p1_push",
                    "表态严管",
                    "“王老师您放心！今晚回去我就给他加码强化班，手机和闲书全收起来。”",
                    "迎合老师绩效焦虑 · 推高自身焦虑并折损共情",
                    new(AnxP: +7, EmpP: -4, KpiT: +3, TrustP: -5, San: -4),
                    "p_02_push",
                    "你在老师面前立下了军令状，回去的路上满脑子都是不能落后。",
                    "sfx_wechat_send"),
                new(
                    "p1_ask",
                    "询问状态",
                    "“老师，18 名我们是着急，但孩子最近夜里总失眠……他在班里上课精神到底怎么样？”",
                    "克制共情求证 · 略微放缓焦虑斜率",
                    new(AnxP: -4, EmpP: +7, TrustP: +4, BurnoutT: +1),
                    "p_02_ask",
                    "你强压着慌张，第一次在成绩之外问起孩子的精神状态。",
                    "sfx_paper_flip_card"),
                new(
                    "p1_compare",
                    "攀比打探",
                    "“林思远那孩子是不是报了外边的一对一？不管花多少钱，只要能拉回前十，我们咬牙也报。”",
                    "外部比较点燃攀比 · 资金与焦虑双重承压",
                    new(AnxP: +10, ExtP: +4, EmpP: -5, FundK: -3),
                    "p_02_push",
                    "『不能输在起跑线』的恐慌占了上风，你决定用资金换确定性。",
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
            Line: "“有您这句话配合就好办了。高二这一年最关键，家里盯紧作息，学校这边我也多盯着他点。”",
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
            Line: "“说实话，他这几周下午确实有点打蔫。补课别排太满，先把睡眠保住，比硬刷两套卷子强。”",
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
            Line: "“……妈，我吃好了。刚才那道大题我还差两步，先回屋接着写。”",
            Subtext: "【孩子在你的滤镜下】他碗里的饭几乎没动一半，眼神一直躲着成绩单，像是在刻意敷衍你的关心。",
            RedPen: new(2, "刚才那道大题我还差两步，先回屋接着写", "【根本不想听我说话，考第 18 名还这副散漫态度】"),
            Choices: [
                new(
                    "p2_lecturing",
                    "加码施压",
                    "“站住！才吃几口就走？你看看林思远考了 592 分，你表哥陈子轩更是早就稳在 655 以上！这周六开始加报强化班！”",
                    "耗资 6K 强推补习 · 严重刺伤孩子防线与信任",
                    new(FundK: -6, AnxP: +8, EmpP: -6, San: -9, Self: -6, TrustP: -10, Trauma: +1),
                    "p_04_storm",
                    "话一出口你就觉得重了，但你害怕一旦心软，孩子就会彻底松懈。",
                    "sfx_chopsticks_drop"),
                new(
                    "p2_guilt",
                    "苦心愧疚牌",
                    "“我跟你爸在单位熬夜加班，省吃俭用就为了供你读书。你不求上进，对得起我们这个家吗？”",
                    "以苦情换顺从 · 双方心理同时内耗",
                    new(AnxP: +4, EmpP: -2, San: -7, Self: -7, TrustP: -6),
                    "p_04_cold",
                    "你真的觉得委屈——没人看见你背后的账单和职场压力，只能用牺牲感去唤醒孩子。",
                    "sfx_wechat_send"),
                new(
                    "p2_listen",
                    "放下身段",
                    "“先别急着走，把汤喝完。今天家长会我确实急了……是不是最近天天熬太晚，脑子转不动了？”",
                    "主动降压共情 · 缓解双方对立但令你短暂不安",
                    new(AnxP: -8, EmpP: +12, San: +7, Self: +5, TrustP: +10),
                    "p_04_warm",
                    "你咽下了嘴边的排名数字，第一次先看了看坐在对面的这个人。",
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
            Line: "“行，你们报吧！反正我考多少分都比不过林思远和表哥！”（他一把推开椅子转身进屋，门在身后重重带上了。）",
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
            Line: "“……对不起。我去写卷子了。”（他低着头几乎用气声说完，甚至没有抬头看你一眼。）",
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
            Line: "“……嗯，后半学期物理电磁学有点跟不上，越熬越慌。妈，补习班我能只选物理那一科吗？”",
            NextBeatId: "p_05"),

        new(
            Id: "p_05",
            SceneTitle: "场 3 · 卧室门外走廊 · 22:30",
            Location: DramaLocation.LivingRoom,
            Actors: [
                new(ActorId.Parent, StageSlot.Center, ActorMood.Tense, IsSpeaking: false),
            ],
            Speaker: ActorId.None,
            Line: "22:30，客厅只留了一盏暗黄小壁灯。他的房门虚掩着又似乎带上了，里面静得听不清是在刷题还是在发呆。",
            Choices: [
                new(
                    "p3_raid",
                    "突击查房",
                    "（直接拧开门把手推门进去：『这么晚了别偷玩手机，把练习册拿出来我看看！』）",
                    "ACT-P01 突击查房 · 高风险抓包或触发愧疚",
                    new(AnxP: +3, EmpP: +4, San: -5, TrustP: -8),
                    "p_06_raid",
                    "推门瞬间你看到他正伏在满桌卷子前，心里忽然一阵发酸。",
                    "sfx_door_creak_ajar"),
                new(
                    "p3_milk",
                    "温热递杯",
                    "（热了半杯牛奶，先轻敲两下门等里面应声，放在门边小柜上：『喝完早点睡，明天不催你了。』）",
                    "ACT-P07 温柔托底 · 显著提升亲子信任与共情",
                    new(AnxP: -9, EmpP: +10, San: +8, Sta: +6, TrustP: +9),
                    "p_06_milk",
                    "你站在门外没有硬闯，用半杯热牛奶替今晚保留了体面。",
                    "sfx_cup_set_down"),
                new(
                    "p3_wechat",
                    "微信求助老师",
                    "（压住推门的冲动，坐回餐桌给班主任发微信私聊：『王老师，这孩子今晚闷头不说话，我实在不知道怎么沟通了。』）",
                    "轨道 B 家校私聊 · 略降自身焦虑但增加老师负担",
                    new(AnxP: -3, EmpP: +2, BurnoutT: +4, KpiT: +2),
                    "p_06_wechat",
                    "你在深夜把无助抛给了同样还没下班的班主任。",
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
            Line: "门推开时，没有手机，也没有漫画。台灯下是一本写了大半的数学错题本，他吓了一跳抬头看你，眼神里全是防备。",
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
            Line: "几秒钟后，门缝悄悄开了一指宽，那杯牛奶被端了进去，里面传来很小的一声：『谢谢妈。』",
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
            Line: "微信那头停了半分钟才弹出回复：『收到，家长先稳住情绪，明天午休我找他单独聊五分钟。』",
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
            Line: "客厅挂钟走过十一点。做父母的每一句『为你好』，落在孩子耳朵里究竟变成了什么？点击查看《剥除滤镜真相对照》。",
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
            Line: "2017 年 7 月家长会散场，教务处刚通报了年级一本率红线：你带的 3 班重点线人数排在年级第四，门外三位家长还在排队等你表态。",
            Subtext: "【你的现实约束】每回合只有 3 点精力配额（ATTN_T），至少要留 1 点守住全班 50 人的平均分大盘。",
            PropCardTitle: "高一(3)班 · 教务处红笔花名册",
            PropCardBody: "学霸 林思远：592 分（班级第 4 名，稳定清北种子）\n目标边缘生（主角）：528 分（第 18 名，较上回下滑 4 名）",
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
            Line: "【微信私聊弹窗】“王老师您好，晚上打扰了！孩子这回掉到 18 名，我急得整宿睡不着，是不是他上课走神了？您明天能不能重点管严点，我们再给他加个高价强化班？”",
            Subtext: "【你的滤镜视图】信息像流水一样往里涌——家长把焦虑全转嫁给了你，却不知道你今天已经改了 150 份卷子。",
            RedPen: new(1, "我急得整宿睡不着，是不是他上课走神了？您明天能不能重点管严点", "【再不提分就是你老师没盯到位，全班平均分掉下来算谁的】"),
            Choices: [
                new(
                    "t1_kpi_push",
                    "配合加码",
                    "“家长您说得对，高二前绝不能松弦。周末把强化班报上，我在班里也每天盯他的背诵和错题。”",
                    "短期稳住家长与绩效 · 增大倦怠与学生心理负荷",
                    new(KpiT: +5, BurnoutT: +7, IdealT: -5, AnxP: +6, San: -6, TrustT: -5),
                    "t_03_push",
                    "你顺着家长的焦虑给出最『安全』的答复，代价是又往自己和孩子肩上压了一块砖。",
                    "sfx_wechat_send"),
                new(
                    "t1_protect",
                    "如实护航",
                    "“家长先别急，他这次退步主要是最近睡眠太差、心理紧绷。暑假千万别全排满补课，留点休息时间状态才能回升。”",
                    "守住教育初心 · 承担绩效上升变慢的风险",
                    new(KpiT: -2, BurnoutT: +2, IdealT: +7, AnxP: -6, EmpP: +6, San: +5, TrustT: +6),
                    "t_03_protect",
                    "你顶着『不够抓紧』的误解风险，第一次替那个快绷断的学生说了句公道话。",
                    "sfx_wechat_send"),
                new(
                    "t1_diplomatic",
                    "大盘官腔",
                    "“全班一本线压力都大，这段时间大家都在适应期。先按学校统一复习节奏走，家长家里做好后勤就行。”",
                    "省力维稳 · 保留倦怠防线但可能令家长更焦虑",
                    new(KpiT: +2, BurnoutT: -3, AnxP: +3),
                    "t_03_diplomatic",
                    "你用标准话术挡回了家长的过度干预，留了一口气给明天早上七点的早读。",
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
            Line: "“太感谢您了王老师！那我就放心交给他妈去缴费了，麻烦您多费心严管！”",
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
            Line: "“……听您这么一说我心里也有数了，那我晚上跟孩子好好谈谈，不硬逼着报两科了。”",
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
            Line: "“好的好的，辛苦您。那周末我还是先去机构听听试听课吧。”",
            NextBeatId: "t_04"),

        new(
            Id: "t_04",
            SceneTitle: "场 3 · 教师办公室加班夜 · 22:20",
            Location: DramaLocation.TeacherOffice,
            Actors: [
                new(ActorId.Teacher, StageSlot.Center, ActorMood.Exhausted, IsSpeaking: false),
            ],
            Speaker: ActorId.None,
            Line: "22:20，整层教学楼只剩你办公室还亮着顶灯。你已经划出 1 点精力（ATTN_T）编好了全班大盘复习讲义，手里还剩最后一点精力：",
            Subtext: "花名册第 18 名旁边贴着一张明天约谈的便利贴，而茶杯里的浓茶已经彻底凉了。",
            Choices: [
                new(
                    "t2_talk_child",
                    "护航约谈",
                    "（给那孩子单独留张免抄错题的减压批条：『明天午休来办公室坐五分钟，不用带卷子，聊聊怎么缓过来。』）",
                    "ACT-T05 私下护航 · 显著拉升师生信任与教育初心",
                    new(IdealT: +7, BurnoutT: +4, San: +6, Self: +4, TrustT: +10),
                    "t_05_care",
                    "你决定把今晚最后一点清醒的温柔，分给这个差点被排名淹没的十六岁孩子。",
                    "sfx_notebook_write"),
                new(
                    "t2_overtime_kpi",
                    "冲刺绩效",
                    "（咬牙喝口冷茶，继续批完重点线前十名学生的加练压轴题，把全班平均分再往高处拉两分。）",
                    "保住绩效红线 · 代价是职业倦怠大幅飙升",
                    new(KpiT: +7, BurnoutT: +10, IdealT: -5),
                    "t_05_kpi",
                    "红笔一支接一支写干。你保住了年级主任要的数字，却感觉心里有什么东西正在变木。",
                    "sfx_red_pen_slash"),
                new(
                    "t2_rest",
                    "合本喘息",
                    "（合上红笔花名册，关掉顶灯收拾书包回家：『今天到这儿吧，我得先把自己撑住，明天才能带这五十个人。』）",
                    "ACT-T04 个人休整 · 降低职业倦怠并保住防线",
                    new(BurnoutT: -14, IdealT: +2),
                    "t_05_rest",
                    "你没有做英雄也没有做机器，你关灯走出了教学楼。",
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
            Line: "你把减压批条夹进明天要发下去的作业本最底层。窗外操场一片安静，你知道这一张纸条换不来明天立马涨分，但能保住一个孩子不掉进冰窟里。",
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
            Line: "最后一份试卷右上角写下红字总分时，你盯了半天却忽然想不起这页背面印的是哪一道大题。",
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
            Line: "啪嗒一声，办公室日光灯熄灭。夜风从楼梯间吹上来，你忽然觉得高二那年自己还能陪这群孩子走更久一点。",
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
            Line: "家长会的余波散尽。在 KPI、家长微信群和五十张年轻面孔之间，你做出了属于这晚的选择。点击查看《剥除滤镜真相对照》。",
            IsEndingSummary: true,
            SfxId: "sfx_camera_shutter_memory"),
    ];
}
