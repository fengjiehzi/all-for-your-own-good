using AFYG.Client.Drama;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Endings;
using Godot;

namespace AFYG.Client.Art;

/// <summary>
/// 正式美术素材目录（<c>res://art/</c>）。所有 PNG 由 <c>docs/art/art</c> 原样归集，
/// 按 <c>docs/art/美术素材清单.md</c> 的命名规则统一解析；缺失时返回 null，由各视图回退到过程化绘制。
/// 贴图按需加载并缓存，不在启动时一次性载入全部 574 张。
/// </summary>
public static class ArtCatalog
{
    /// <summary>素材根路径。</summary>
    public const string Root = "res://art/";

    private static readonly Dictionary<string, Texture2D> Cache = new(StringComparer.Ordinal);

    private static readonly HashSet<string> Missing = new(StringComparer.Ordinal);

    /// <summary>按相对路径加载贴图；不存在时返回 null。</summary>
    public static Texture2D? Load(string relativePath)
    {
        if (string.IsNullOrEmpty(relativePath))
        {
            return null;
        }

        if (Cache.TryGetValue(relativePath, out var cached))
        {
            return cached;
        }

        if (Missing.Contains(relativePath))
        {
            return null;
        }

        var path = Root + relativePath;
        if (!ResourceLoader.Exists(path))
        {
            Missing.Add(relativePath);
            return null;
        }

        var texture = GD.Load<Texture2D>(path);
        if (texture is null)
        {
            Missing.Add(relativePath);
            return null;
        }

        Cache[relativePath] = texture;
        return texture;
    }

    /// <summary>按相对路径生成缩略图；原图不进入缓存，避免图鉴翻页时把 500MB 贴图全部留在内存。</summary>
    public static Texture2D? LoadThumbnail(string relativePath, int maxWidth, int maxHeight)
    {
        if (string.IsNullOrEmpty(relativePath))
        {
            return null;
        }

        var path = Root + relativePath;
        if (!ResourceLoader.Exists(path))
        {
            return null;
        }

        var source = ResourceLoader.Load<Texture2D>(path, cacheMode: ResourceLoader.CacheMode.Ignore);
        var image = source?.GetImage();
        if (image is null || image.IsEmpty())
        {
            return null;
        }

        var scale = Math.Min(maxWidth / (float)image.GetWidth(), maxHeight / (float)image.GetHeight());
        if (scale < 1f)
        {
            image.Resize(Math.Max(1, (int)(image.GetWidth() * scale)), Math.Max(1, (int)(image.GetHeight() * scale)), Image.Interpolation.Bilinear);
        }

        return ImageTexture.CreateFromImage(image);
    }

    /// <summary>贴图是否存在（不触发加载）。</summary>
    public static bool Has(string relativePath) =>
        !string.IsNullOrEmpty(relativePath)
        && (Cache.ContainsKey(relativePath) || (!Missing.Contains(relativePath) && ResourceLoader.Exists(Root + relativePath)));

    /// <summary>已缓存的贴图数量，供冒烟与图鉴统计。</summary>
    public static int LoadedCount => Cache.Count;

    /// <summary>回合所属年龄段目录：g1 / g2 / g3 / r13。</summary>
    public static string GradeFor(NodeId round) => round switch {
        NodeId.R13 => "r13",
        >= NodeId.R9 => "g3",
        >= NodeId.R5 => "g2",
        _ => "g1",
    };

    /// <summary>角色在某回合的服装标识，对应素材文件名中的 outfit 段。</summary>
    public static string OutfitFor(ActorId actor, NodeId round) => (actor, GradeFor(round)) switch {
        (ActorId.Child, "g1") => round == NodeId.R2 ? "winter" : "summer",
        (ActorId.Child, "g2") => "jacket",
        (ActorId.Child, "g3") => "jacket",
        (ActorId.Child, "r13") => "casual",
        (ActorId.Parent, "g1") => "cardigan",
        (ActorId.Parent, "g2") => "knit",
        (ActorId.Parent, "g3") => "knit",
        (ActorId.Parent, "r13") => "casual",
        (ActorId.Teacher, "g1") => "shirt",
        (ActorId.Teacher, "g2") => "cardigan",
        (ActorId.Teacher, "g3") => "coat",
        (ActorId.Teacher, "r13") => "workwear",
        _ => "casual",
    };

    /// <summary>R13 回响阶段的替换服装：孩子 / 家长有 alt，老师沿用工作装。</summary>
    public static string EchoOutfitFor(ActorId actor) => actor switch {
        ActorId.Teacher => "workwear",
        ActorId.None => "casual",
        _ => "alt",
    };

    /// <summary>角色立绘的相对路径。</summary>
    public static string CharacterPath(ActorId actor, NodeId round, ActorMood mood, bool echo = false)
    {
        var role = RoleKey(actor);
        var grade = GradeFor(round);
        var outfit = echo ? EchoOutfitFor(actor) : OutfitFor(actor, round);
        return $"characters/char_{role}_{grade}_{outfit}_{MoodKey(mood)}.png";
    }

    /// <summary>角色立绘；缺图时返回 null。</summary>
    public static Texture2D? Character(ActorId actor, NodeId round, ActorMood mood, bool echo = false) =>
        actor == ActorId.None ? null : Load(CharacterPath(actor, round, mood, echo));

    /// <summary>表情叠图路径：blink / mouth_a / mouth_b；没有对应素材时返回 null。</summary>
    public static Texture2D? Motion(ActorId actor, NodeId round, string motion, bool echo = false)
    {
        if (actor == ActorId.None)
        {
            return null;
        }

        var role = RoleKey(actor);
        var grade = GradeFor(round);
        var outfit = echo ? EchoOutfitFor(actor) : OutfitFor(actor, round);
        return Load($"characters/motions/char_{role}_{grade}_{outfit}_{motion}.png");
    }

    /// <summary>512×512 胸像。</summary>
    public static Texture2D? Portrait(ActorId actor, NodeId round) =>
        actor == ActorId.None ? null : Load($"portraits/portrait_{RoleKey(actor)}_{GradeFor(round)}.png");

    /// <summary>1920×1080 场景背景。</summary>
    public static Texture2D? Scene(string sceneKey) =>
        string.IsNullOrEmpty(sceneKey) ? null : Load($"scenes/scene_{sceneKey}.png");

    /// <summary>512×512 道具。</summary>
    public static Texture2D? Prop(string? propId)
    {
        if (string.IsNullOrEmpty(propId))
        {
            return null;
        }

        var id = propId.StartsWith("prop_", StringComparison.Ordinal) ? propId[5..] : propId;
        return Load($"props/prop_{id}.png");
    }

    /// <summary>768×1024 行动牌。</summary>
    public static Texture2D? ActionCard(string? cardId) =>
        string.IsNullOrEmpty(cardId) ? null : Load($"cards/card_action_{cardId}.png");

    /// <summary>话术卡卡面（文件名为 CARD_ATK_01 这类编号）。</summary>
    public static Texture2D? ScriptCard(string? cardId) =>
        string.IsNullOrEmpty(cardId) ? null : Load($"cards/script/{cardId}.png");

    /// <summary>行动牌 / 话术卡底版，例如 <c>action_child_frame</c>、<c>script_ATK_base</c>。</summary>
    public static Texture2D? CardTemplate(string template) =>
        string.IsNullOrEmpty(template) ? null : Load($"cards/templates/card_{template}.png");

    /// <summary>1920×1080 事件插画：R1–R12 或 EVT-01–EVT-24。</summary>
    public static Texture2D? Event(string? eventId) =>
        string.IsNullOrEmpty(eventId) ? null : Load($"events/event_{eventId}.png");

    /// <summary>1920×1080 结局主视觉。</summary>
    public static Texture2D? Ending(EndingId endingId) => Ending(endingId.ToString());

    /// <summary>1920×1080 结局主视觉。</summary>
    public static Texture2D? Ending(string endingId) =>
        string.IsNullOrEmpty(endingId) ? null : Load($"endings/ending_{endingId}.png");

    /// <summary>1920×1080 十年后回响卡（index 为 1–3）。</summary>
    public static Texture2D? Echo(Role role, int index)
    {
        var key = role switch {
            Role.Child => "child",
            Role.Parent => "parent",
            _ => "teacher",
        };
        return Load($"endings/echo_{key}_{Math.Clamp(index, 1, 3)}.png");
    }

    /// <summary>章节标题卡（1920×1080）。</summary>
    public static Texture2D? ChapterTitle(NodeId round) =>
        round is >= NodeId.R1 and <= NodeId.R12 ? Load($"ui/chapter_titles/ui_chapter_{round}.png") : null;

    /// <summary>UI 面板九宫格底图，例如 <c>dialogue_normal</c>。</summary>
    public static Texture2D? Panel(string panel) =>
        string.IsNullOrEmpty(panel) ? null : Load($"ui/panels/ui_{panel}.png");

    /// <summary>UI 图标，例如 <c>stat_san</c>、<c>phase_talk</c>、<c>role_child</c>。</summary>
    public static Texture2D? Icon(string icon) =>
        string.IsNullOrEmpty(icon) ? null : Load($"ui/icons/ui_{icon}.png");

    /// <summary>评级徽章 S / A / B / C。</summary>
    public static Texture2D? RankBadge(string rank) =>
        string.IsNullOrEmpty(rank) ? null : Load($"ui/badges/ui_rank_{rank}.png");

    /// <summary>快捷语 / 表情贴纸。</summary>
    public static Texture2D? Sticker(string sticker) =>
        string.IsNullOrEmpty(sticker) ? null : Load($"ui/stickers/ui_sticker_{sticker}.png");

    /// <summary>大厅席位卡（ready / managed / disconnected）。</summary>
    public static Texture2D? LobbySeat(Role role, string state)
    {
        var key = role switch {
            Role.Child => "child",
            Role.Parent => "parent",
            _ => "teacher",
        };
        return Load($"ui/lobby_seats/ui_seat_{key}_{state}.png");
    }

    /// <summary>UI 根目录下的整图，例如 <c>ui_main_menu_background</c>。</summary>
    public static Texture2D? UiImage(string name) =>
        string.IsNullOrEmpty(name) ? null : Load($"ui/{name}.png");

    /// <summary>VFX 素材，例如 <c>redpen_01</c>、<c>grain_tile</c>。</summary>
    public static Texture2D? Vfx(string name) =>
        string.IsNullOrEmpty(name) ? null : Load($"vfx/vfx_{name}.png");

    /// <summary>转场帧：page_turn / lights_out / corridor / time_passage，共 12 帧。</summary>
    public static Texture2D? Transition(string kind, int frame) =>
        Load($"vfx/transitions/{kind}/vfx_{kind}_{Math.Clamp(frame, 0, 11):00}.png");

    /// <summary>指标代号对应的图标名。</summary>
    public static string StatIcon(string code) => code switch {
        "SAN" => "stat_san",
        "SELF" => "stat_self",
        "STA" => "stat_sta",
        "TRUST_P" => "stat_trust_p",
        "TRUST_T" => "stat_trust_t",
        "FUND" => "stat_fund",
        "ANX_P" => "stat_anx_p",
        "EMP_P" => "stat_emp_p",
        "EXT_P" => "stat_ext_p",
        "KPI_T" => "stat_kpi_t",
        "BURNOUT_T" => "stat_burnout_t",
        "IDEAL_T" => "stat_ideal_t",
        "ATTN_T" => "stat_attn_t",
        "AP" => "status_ap",
        _ => "status_locked",
    };

    /// <summary>阶段代号对应的图标名。</summary>
    public static string PhaseIcon(string phase) => phase switch {
        "System" => "phase_notice",
        "Communication" => "phase_talk",
        "SecretAction" => "phase_commit",
        "RevealAndResolution" => "phase_reveal",
        "ExamAndRanking" => "phase_exam",
        _ => "phase_echo",
    };

    /// <summary>阵营图标名。</summary>
    public static string RoleIcon(Role role) => role switch {
        Role.Child => "role_child",
        Role.Parent => "role_parent",
        _ => "role_teacher",
    };

    /// <summary>通道图标名：TrackA / TrackB。</summary>
    public static string TrackIcon(Channel channel) => channel == Channel.TrackA ? "track_a" : "track_b";

    /// <summary>根据舞台道具文案猜测可用道具图；猜不到时返回 null。</summary>
    public static string? PropIdFor(string? title, string? body)
    {
        var text = $"{title} {body}";
        return text switch {
            _ when text.Contains("花名册", StringComparison.Ordinal) => "redpen_roster",
            _ when text.Contains("成绩单", StringComparison.Ordinal) || text.Contains("成绩条", StringComparison.Ordinal) => "report_card",
            _ when text.Contains("缴费", StringComparison.Ordinal) || text.Contains("强化班", StringComparison.Ordinal) => "tutoring_receipt",
            _ when text.Contains("速写", StringComparison.Ordinal) => "sketchbook",
            _ when text.Contains("错题", StringComparison.Ordinal) => "mistake_notebook",
            _ when text.Contains("房贷", StringComparison.Ordinal) || text.Contains("账单", StringComparison.Ordinal) => "mortgage_notice",
            _ when text.Contains("志愿", StringComparison.Ordinal) => "application_form",
            _ when text.Contains("体检", StringComparison.Ordinal) => "health_form",
            _ when text.Contains("倒计时", StringComparison.Ordinal) => "countdown_board",
            _ when text.Contains("工作手机", StringComparison.Ordinal) || text.Contains("手机", StringComparison.Ordinal) => "work_phone",
            _ when text.Contains("教案", StringComparison.Ordinal) => "lesson_plan",
            _ when text.Contains("家访", StringComparison.Ordinal) => "home_visit_notebook",
            _ when text.Contains("印章", StringComparison.Ordinal) => "teacher_stamp",
            _ when text.Contains("热牛奶", StringComparison.Ordinal) => "hot_milk",
            _ when text.Contains("雨伞", StringComparison.Ordinal) || text.Contains("伞", StringComparison.Ordinal) => "umbrella",
            _ when text.Contains("日记", StringComparison.Ordinal) => "encrypted_diary",
            _ when text.Contains("抽屉", StringComparison.Ordinal) => "locked_drawer",
            _ when text.Contains("台灯", StringComparison.Ordinal) => "desk_lamp",
            _ when text.Contains("准考证", StringComparison.Ordinal) => "admission_ticket",
            _ when text.Contains("录取", StringComparison.Ordinal) => "admission_letter",
            _ when text.Contains("答题卡", StringComparison.Ordinal) => "barcode_answer_sheet",
            _ when text.Contains("红榜", StringComparison.Ordinal) => "honor_roll",
            _ when text.Contains("账本", StringComparison.Ordinal) => "family_ledger",
            _ when text.Contains("聊天", StringComparison.Ordinal) => "relatives_group_chat",
            _ when text.Contains("电影票", StringComparison.Ordinal) => "movie_ticket_lyric_book",
            _ when text.Contains("漫画", StringComparison.Ordinal) => "old_comic",
            _ when text.Contains("收音机", StringComparison.Ordinal) => "radio",
            _ when text.Contains("备用机", StringComparison.Ordinal) => "backup_phone",
            _ when text.Contains("保健品", StringComparison.Ordinal) || text.Contains("营养针", StringComparison.Ordinal) => "supplements",
            _ when text.Contains("茶叶", StringComparison.Ordinal) => "tea_gift_box",
            _ when text.Contains("排班", StringComparison.Ordinal) => "care_schedule",
            _ when text.Contains("信物", StringComparison.Ordinal) => "echo_keepsake",
            _ when text.Contains("保温卷", StringComparison.Ordinal) || text.Contains("套卷", StringComparison.Ordinal) => "exam_revision_packet",
            _ when text.Contains("门锁", StringComparison.Ordinal) => "locked_drawer",
            _ => null,
        };
    }

    /// <summary>
    /// 回合 / 阶段 / 视角 → 场景素材 key。25 张场景全部有落点：
    /// 固定回合用主场景，暗置阶段按视角换成卧室 / 客厅 / 办公室。
    /// </summary>
    public static string SceneKeyFor(NodeId round, TurnPhase phase, Role role)
    {
        if (round == NodeId.R13)
        {
            return "admissions_desk_day";
        }

        if (phase == TurnPhase.SecretAction)
        {
            return role switch {
                Role.Child => "child_bedroom_desk_night",
                Role.Parent => "livingroom_sofa_night",
                _ => "teachers_office_night",
            };
        }

        return (round, phase) switch {
            (NodeId.R1, TurnPhase.System) => "school_gate_day_clear",
            (NodeId.R1, TurnPhase.Communication) => "classroom_day",
            (NodeId.R1, TurnPhase.RevealAndResolution) => "classroom_day",
            (NodeId.R1, TurnPhase.ExamAndRanking) => "exam_classroom_day",
            (NodeId.R1, _) => "livingroom_table_night",

            (NodeId.R2, TurnPhase.System) => "school_gate_day_snow",
            (NodeId.R2, TurnPhase.Communication) => "classroom_night",
            (NodeId.R2, TurnPhase.ExamAndRanking) => "exam_classroom_day",
            (NodeId.R2, _) => "child_bedroom_door_night",

            (NodeId.R3, TurnPhase.Communication) => "school_corridor_day",
            (NodeId.R3, TurnPhase.ExamAndRanking) => "classroom_dusk",
            (NodeId.R3, TurnPhase.Aftermath) => "livingroom_table_night",
            (NodeId.R3, _) => "classroom_day",

            (NodeId.R4, TurnPhase.System) => "school_corridor_dusk",
            (NodeId.R4, TurnPhase.Communication) => "school_corridor_dusk",
            (NodeId.R4, TurnPhase.Aftermath) => role == Role.Teacher ? "teachers_office_night" : "livingroom_table_night",
            (NodeId.R4, _) => "classroom_dusk",

            (NodeId.R5, TurnPhase.System) => "teachers_office_day",
            (NodeId.R5, TurnPhase.ExamAndRanking) => "exam_classroom_day",
            (NodeId.R5, TurnPhase.Aftermath) => "livingroom_table_night",
            (NodeId.R5, _) => "classroom_day",

            (NodeId.R6, TurnPhase.System) => "child_bedroom_door_night",
            (NodeId.R6, TurnPhase.Communication) => "livingroom_table_night",
            (NodeId.R6, TurnPhase.RevealAndResolution) => "livingroom_table_night",
            (NodeId.R6, TurnPhase.ExamAndRanking) => "classroom_night",
            (NodeId.R6, _) => "child_bedroom_door_night",

            (NodeId.R7, TurnPhase.System) => "neighborhood_carlane_night_rain",
            (NodeId.R7, TurnPhase.Communication) => "school_corridor_night",
            (NodeId.R7, TurnPhase.Aftermath) => "livingroom_table_night",
            (NodeId.R7, _) => "classroom_night",

            (NodeId.R8, TurnPhase.System) => "school_gate_day_rain",
            (NodeId.R8, TurnPhase.Aftermath) => "tutoring_corridor_night",
            (NodeId.R8, TurnPhase.RevealAndResolution) => "classroom_dusk",
            (NodeId.R8, TurnPhase.ExamAndRanking) => "exam_classroom_day",
            (NodeId.R8, _) => "classroom_day",

            (NodeId.R9, TurnPhase.System) => "exam_classroom_day",
            (NodeId.R9, TurnPhase.Aftermath) => "hospital_corridor_night",
            (NodeId.R9, _) => "classroom_night",

            (NodeId.R10, TurnPhase.System) => "rally_auditorium_day",
            (NodeId.R10, TurnPhase.Communication) => "school_corridor_day",
            (NodeId.R10, TurnPhase.ExamAndRanking) => "exam_classroom_day",
            (NodeId.R10, _) => "classroom_day",

            (NodeId.R11, TurnPhase.System) => "family_banquet_night",
            (NodeId.R11, TurnPhase.Aftermath) => "child_bedroom_door_night",
            (NodeId.R11, _) => "livingroom_table_night",

            (NodeId.R12, TurnPhase.System) => "school_gate_day_clear",
            (NodeId.R12, TurnPhase.ExamAndRanking) => "exam_classroom_day",
            (NodeId.R12, TurnPhase.Aftermath) => "admissions_desk_day",
            (NodeId.R12, TurnPhase.RevealAndResolution) => "classroom_dusk",
            (NodeId.R12, _) => "classroom_day",

            _ => "classroom_day",
        };
    }

    /// <summary>按场景 key 选择环境粒子：rain / snow / dust。</summary>
    public static string? AmbienceFor(string sceneKey)
    {
        if (string.IsNullOrEmpty(sceneKey))
        {
            return null;
        }

        if (sceneKey.Contains("rain", StringComparison.Ordinal))
        {
            return "particle_rain";
        }

        if (sceneKey.Contains("snow", StringComparison.Ordinal))
        {
            return "particle_snow";
        }

        if (sceneKey.Contains("day", StringComparison.Ordinal)
            || sceneKey.Contains("dusk", StringComparison.Ordinal)
            || sceneKey.Contains("office", StringComparison.Ordinal))
        {
            return "particle_dust";
        }

        return null;
    }

    /// <summary>夜晚场景使用蓝色暗角，白天使用褐色暗角。</summary>
    public static string VignetteFor(string sceneKey) =>
        sceneKey.Contains("night", StringComparison.Ordinal) ? "vignette_blue" : "vignette_brown";

    /// <summary>办公室 / 教室夜晚使用荧光灯色罩。</summary>
    public static string? FluorescentFor(string sceneKey) => sceneKey switch {
        _ when sceneKey.Contains("office", StringComparison.Ordinal) || sceneKey.Contains("tutoring", StringComparison.Ordinal) => "fluorescent_cool",
        _ when sceneKey.Contains("classroom_night", StringComparison.Ordinal) || sceneKey.Contains("exam_classroom", StringComparison.Ordinal) => "fluorescent_neutral",
        _ => null,
    };

    /// <summary>回响卡序号：按结局与胜负近似复现 <c>EchoCardPicker</c> 的选择。</summary>
    public static int EchoIndex(Role role, EndingId ending, EndingVerdict? verdict)
    {
        if (role == Role.Child)
        {
            if (ending is EndingId.END_6A or EndingId.END_6B)
            {
                return 1;
            }

            return verdict?.Verdicts.WinChild == true ? 3 : 2;
        }

        if (role == Role.Parent)
        {
            if (ending is EndingId.END_1 or EndingId.END_7)
            {
                return 3;
            }

            return ending is EndingId.END_4 or EndingId.END_5A or EndingId.END_5B or EndingId.END_6A or EndingId.END_6B ? 2 : 1;
        }

        if (ending is EndingId.END_5A or EndingId.END_6A)
        {
            return 1;
        }

        if (ending is EndingId.END_1 or EndingId.END_8 || verdict?.Verdicts.WinTeacher == true)
        {
            return 3;
        }

        return 2;
    }

    private static string RoleKey(ActorId actor) => actor switch {
        ActorId.Child => "child",
        ActorId.Parent => "parent",
        _ => "teacher",
    };

    private static string MoodKey(ActorMood mood) => mood switch {
        ActorMood.Tense => "tense",
        ActorMood.Hurt => "hurt",
        ActorMood.Exhausted => "exhausted",
        ActorMood.Warm => "warm",
        _ => "calm",
    };
}
