using AFYG.Client.Art;
using AFYG.Client.Visual;
using Godot;

namespace AFYG.Client.Drama;

/// <summary>
/// 情景剧场景画布：
/// 优先使用 <c>res://art/scenes</c> 的 1920×1080 正式场景图，并叠加雨雪尘埃粒子、暗角与荧光色罩；
/// 素材缺失时回退到 Godot 2D 矢量绘制的 4 个生活空间，转场统一为 0.35s 交叉淡入。
/// </summary>
public partial class StageCanvas : Control
{
    private DramaLocation _location = DramaLocation.LivingRoom;

    private DramaLocation _previousLocation = DramaLocation.LivingRoom;

    private string _sceneKey = string.Empty;

    private string _previousSceneKey = string.Empty;

    private float _transition = 1f;

    private double _elapsed;

    /// <summary>当前场景素材 key；供截图与冒烟检查。</summary>
    public string SceneKey => _sceneKey;

    public override void _Ready()
    {
        MouseFilter = MouseFilterEnum.Ignore;
    }

    public override void _Process(double delta)
    {
        _elapsed += delta;
        if (_transition < 1f)
        {
            _transition = Math.Min(1f, _transition + (float)(delta / 0.35));
        }

        QueueRedraw();
    }

    /// <summary>切换到正式场景贴图；<paramref name="fallback"/> 用于贴图缺失时的矢量回退。</summary>
    public void SetScene(string sceneKey, DramaLocation fallback, bool immediate = false)
    {
        if (immediate)
        {
            _sceneKey = sceneKey;
            _previousSceneKey = sceneKey;
            _location = fallback;
            _previousLocation = fallback;
            _transition = 1f;
            QueueRedraw();
            return;
        }

        if (_sceneKey == sceneKey && _location == fallback)
        {
            return;
        }

        _previousSceneKey = _sceneKey;
        _previousLocation = _location;
        _sceneKey = sceneKey;
        _location = fallback;
        _transition = 0f;
        QueueRedraw();
    }

    /// <summary>切换当前生活场景并触发 0.35s 柔和过渡（无场景 key 时使用矢量场景）。</summary>
    public void SetLocation(DramaLocation location, bool immediate = false)
    {
        if (immediate)
        {
            _location = location;
            _previousLocation = location;
            _sceneKey = string.Empty;
            _previousSceneKey = string.Empty;
            _transition = 1f;
            QueueRedraw();
            return;
        }

        if (_location == location && string.IsNullOrEmpty(_sceneKey))
        {
            return;
        }

        _previousLocation = _location;
        _previousSceneKey = _sceneKey;
        _location = location;
        _sceneKey = string.Empty;
        _transition = 0f;
        QueueRedraw();
    }

    public override void _Draw()
    {
        var size = Size;
        if (size.X <= 4f || size.Y <= 4f)
        {
            return;
        }

        if (_transition < 1f)
        {
            DrawScene(_previousSceneKey, _previousLocation, size, 1f);
            DrawScene(_sceneKey, _location, size, _transition);
            return;
        }

        DrawScene(_sceneKey, _location, size, 1f);
    }

    private void DrawScene(string sceneKey, DramaLocation location, Vector2 size, float alpha)
    {
        var key = string.IsNullOrEmpty(sceneKey) ? DefaultSceneFor(location) : sceneKey;
        if (ArtCatalog.Scene(key) is { } texture)
        {
            DrawTextureRect(texture, new Rect2(Vector2.Zero, size), tile: false, new Color(1f, 1f, 1f, alpha));
            DrawAtmosphere(key, size, alpha);
            return;
        }

        DrawLocation(location, size, alpha);
    }

    private static string DefaultSceneFor(DramaLocation location) => location switch {
        DramaLocation.Classroom => "classroom_day",
        DramaLocation.LivingRoom => "livingroom_table_night",
        DramaLocation.BedroomNight => "child_bedroom_desk_night",
        _ => "teachers_office_night",
    };

    private void DrawAtmosphere(string sceneKey, Vector2 size, float alpha)
    {
        if (ArtCatalog.Vfx(ArtCatalog.VignetteFor(sceneKey)) is { } vignette)
        {
            DrawTextureRect(vignette, new Rect2(Vector2.Zero, size), tile: false, new Color(1f, 1f, 1f, alpha * 0.45f));
        }

        if (ArtCatalog.FluorescentFor(sceneKey) is { } fluorescent && ArtCatalog.Vfx(fluorescent) is { } tint)
        {
            DrawTextureRect(tint, new Rect2(Vector2.Zero, size), tile: false, new Color(1f, 1f, 1f, alpha * 0.10f));
        }

        if (ArtCatalog.AmbienceFor(sceneKey) is not { } ambience || ArtCatalog.Vfx(ambience) is not { } particle)
        {
            return;
        }

        var speed = ambience switch {
            "particle_rain" => new Vector2(-46f, 220f),
            "particle_snow" => new Vector2(16f, 48f),
            _ => new Vector2(10f, -8f),
        };
        var spreadX = size.X + 160f;
        var spreadY = size.Y + 160f;
        for (var index = 0; index < 10; index++)
        {
            var x = ((index * 197f + (float)_elapsed * speed.X) % spreadX + spreadX) % spreadX - 80f;
            var y = ((index * 131f + (float)_elapsed * speed.Y) % spreadY + spreadY) % spreadY - 80f;
            var scale = ambience == "particle_snow" ? 1.1f : 1.0f;
            DrawTextureRect(particle, new Rect2(x, y, 128f * scale, 128f * scale), tile: false,
                new Color(1f, 1f, 1f, alpha * (ambience == "particle_dust" ? 0.18f : 0.32f)));
        }
    }

    private void DrawLocation(DramaLocation location, Vector2 size, float alpha)
    {
        switch (location)
        {
            case DramaLocation.Classroom:
                DrawClassroom(size, alpha);
                break;
            case DramaLocation.LivingRoom:
                DrawLivingRoom(size, alpha);
                break;
            case DramaLocation.BedroomNight:
                DrawBedroomNight(size, alpha);
                break;
            default:
                DrawTeacherOffice(size, alpha);
                break;
        }
    }

    private static Color Tint(Color c, float alpha) => new(c.R, c.G, c.B, c.A * alpha);

    private void DrawClassroom(Vector2 s, float a)
    {
        var w = s.X;
        var h = s.Y;

        // 教室浅米绿墙面与下半截护墙板
        DrawRect(new Rect2(0, 0, w, h), Tint(Color.FromHtml("#E6DFCF"), a));
        DrawRect(new Rect2(0, h * 0.64f, w, h * 0.36f), Tint(Color.FromHtml("#C7BCA5"), a));
        DrawLine(new Vector2(0, h * 0.64f), new Vector2(w, h * 0.64f), Tint(Palette.Walnut, a * 0.55f), 3f);

        // 左侧三扇走廊窗户与傍晚橘红晚霞
        var winRect = new Rect2(w * 0.05f, h * 0.12f, w * 0.24f, h * 0.42f);
        DrawRect(winRect, Tint(Color.FromHtml("#F4B37A"), a));
        DrawRect(new Rect2(winRect.Position.X, winRect.Position.Y + winRect.Size.Y * 0.58f, winRect.Size.X, winRect.Size.Y * 0.42f),
            Tint(Color.FromHtml("#D98254"), a * 0.85f));
        // 窗格木框
        DrawRect(winRect, Tint(Palette.Walnut, a), filled: false, width: 5f);
        DrawLine(new Vector2(winRect.Position.X + winRect.Size.X / 3f, winRect.Position.Y),
            new Vector2(winRect.Position.X + winRect.Size.X / 3f, winRect.End.Y), Tint(Palette.Walnut, a), 3f);
        DrawLine(new Vector2(winRect.Position.X + winRect.Size.X * 2f / 3f, winRect.Position.Y),
            new Vector2(winRect.Position.X + winRect.Size.X * 2f / 3f, winRect.End.Y), Tint(Palette.Walnut, a), 3f);
        DrawLine(new Vector2(winRect.Position.X, winRect.Position.Y + winRect.Size.Y * 0.48f),
            new Vector2(winRect.End.X, winRect.Position.Y + winRect.Size.Y * 0.48f), Tint(Palette.Walnut, a), 3f);

        // 傍晚斜射进教室的暖橙光束
        var sway = Mathf.Sin((float)_elapsed * 0.6f) * 0.015f;
        DrawPolygon([
            new Vector2(winRect.Position.X, winRect.Position.Y),
            new Vector2(winRect.End.X, winRect.Position.Y),
            new Vector2(w * (0.62f + sway), h * 0.90f),
            new Vector2(w * (0.20f + sway), h * 0.90f),
        ], [Tint(Color.FromHtml("#FFD49E"), a * 0.22f)]);

        // 中央教室绿黑板 + 木框 + 粉笔板书痕迹 + 红色倒计时框
        var bbRect = new Rect2(w * 0.34f, h * 0.13f, w * 0.46f, h * 0.35f);
        DrawRect(new Rect2(bbRect.Position - new Vector2(8, 8), bbRect.Size + new Vector2(16, 16)), Tint(Palette.Walnut, a));
        DrawRect(bbRect, Tint(Palette.Blackboard, a));
        // 粉笔板书线条（模拟期末考分析与红榜提示）
        for (var i = 0; i < 4; i++)
        {
            var y = bbRect.Position.Y + bbRect.Size.Y * (0.22f + i * 0.17f);
            var segLen = bbRect.Size.X * (i == 0 ? 0.42f : 0.28f + (i % 2) * 0.15f);
            DrawLine(new Vector2(bbRect.Position.X + 34f, y), new Vector2(bbRect.Position.X + 34f + segLen, y),
                Tint(Palette.Paper, a * 0.65f), 2.5f);
        }

        // 右上角红框（重点班线 / 倒计时牌）
        var redBox = new Rect2(bbRect.End.X - bbRect.Size.X * 0.30f, bbRect.Position.Y + 22f, bbRect.Size.X * 0.24f, bbRect.Size.Y * 0.32f);
        DrawRect(redBox, Tint(Palette.RedDocument, a * 0.92f));
        DrawRect(redBox, Tint(Palette.RedDeep, a), filled: false, width: 2.5f);

        // 右侧班级红榜/荣誉栏
        var board = new Rect2(w * 0.83f, h * 0.15f, w * 0.13f, h * 0.34f);
        DrawRect(board, Tint(Palette.RedDocument, a * 0.95f));
        DrawRect(new Rect2(board.Position.X, board.Position.Y, board.Size.X, 24f), Tint(Palette.RedPen, a));
        for (var i = 0; i < 5; i++)
        {
            var py = board.Position.Y + 42f + i * 24f;
            DrawLine(new Vector2(board.Position.X + 14f, py), new Vector2(board.End.X - 14f, py), Tint(Palette.Ink, a * 0.45f), 2f);
        }

        // 前景课桌轮廓
        for (var i = 0; i < 3; i++)
        {
            var dx = w * (0.12f + i * 0.28f);
            DrawRect(new Rect2(dx, h * 0.67f, w * 0.20f, h * 0.04f), Tint(Color.FromHtml("#9E7B56"), a));
            DrawRect(new Rect2(dx + 16f, h * 0.71f, 8f, h * 0.22f), Tint(Palette.Walnut, a * 0.8f));
            DrawRect(new Rect2(dx + w * 0.20f - 24f, h * 0.71f, 8f, h * 0.22f), Tint(Palette.Walnut, a * 0.8f));
        }
    }

    private void DrawLivingRoom(Vector2 s, float a)
    {
        var w = s.X;
        var h = s.Y;

        // 客厅米黄旧墙与地板
        DrawRect(new Rect2(0, 0, w, h * 0.68f), Tint(Color.FromHtml("#EAE0CC"), a));
        DrawRect(new Rect2(0, h * 0.68f, w, h * 0.32f), Tint(Color.FromHtml("#C8B598"), a));
        DrawLine(new Vector2(0, h * 0.68f), new Vector2(w, h * 0.68f), Tint(Palette.Walnut, a * 0.6f), 3f);

        // 右侧半掩的卧室深木房门与门缝暖光
        var door = new Rect2(w * 0.78f, h * 0.14f, w * 0.15f, h * 0.54f);
        DrawRect(new Rect2(door.Position - new Vector2(6, 6), door.Size + new Vector2(12, 6)), Tint(Color.FromHtml("#5A4535"), a));
        DrawRect(door, Tint(Color.FromHtml("#7B5E44"), a));
        DrawRect(new Rect2(door.Position.X + 18f, door.Position.Y + 24f, door.Size.X - 36f, door.Size.Y * 0.36f),
            Tint(Color.FromHtml("#684E37"), a), filled: false, width: 2f);
        // 门把与微光缝
        DrawCircle(new Vector2(door.Position.X + 18f, door.Position.Y + door.Size.Y * 0.54f), 6f, Tint(Palette.Kraft, a));
        DrawRect(new Rect2(door.Position.X, door.Position.Y, 4f, door.Size.Y), Tint(Palette.WarmLamp, a * 0.55f));

        // 墙上老式圆形挂钟（带实时走动秒针）
        var clockCenter = new Vector2(w * 0.20f, h * 0.22f);
        var clockRadius = Math.Min(w, h) * 0.068f;
        DrawCircle(clockCenter, clockRadius + 6f, Tint(Palette.Walnut, a));
        DrawCircle(clockCenter, clockRadius, Tint(Palette.Paper, a));
        for (var i = 0; i < 12; i++)
        {
            var angle = i * Mathf.Tau / 12f;
            var p1 = clockCenter + new Vector2(Mathf.Cos(angle), Mathf.Sin(angle)) * (clockRadius * 0.80f);
            var p2 = clockCenter + new Vector2(Mathf.Cos(angle), Mathf.Sin(angle)) * (clockRadius * 0.92f);
            DrawLine(p1, p2, Tint(Palette.Ink, a), i % 3 == 0 ? 2.5f : 1.5f);
        }

        // 时针(19:40)、分针与实时秒针
        DrawLine(clockCenter, clockCenter + new Vector2(-0.52f, -0.45f) * clockRadius, Tint(Palette.Ink, a), 3.5f);
        DrawLine(clockCenter, clockCenter + new Vector2(-0.68f, 0.42f) * clockRadius, Tint(Palette.Ink, a), 2.5f);
        var secAngle = (float)(_elapsed * Mathf.Tau / 60.0) - Mathf.Pi / 2f;
        DrawLine(clockCenter, clockCenter + new Vector2(Mathf.Cos(secAngle), Mathf.Sin(secAngle)) * (clockRadius * 0.82f),
            Tint(Palette.RedPen, a), 1.6f);
        DrawCircle(clockCenter, 3.5f, Tint(Palette.RedDeep, a));

        // 顶部吊灯与柔和暖黄光锥
        var lampPos = new Vector2(w * 0.50f, h * 0.09f);
        DrawLine(new Vector2(lampPos.X, 0), lampPos, Tint(Palette.Ink, a), 3f);
        DrawPolygon([
            new Vector2(w * 0.34f, h * 0.68f),
            new Vector2(w * 0.66f, h * 0.68f),
            new Vector2(lampPos.X + 44f, lampPos.Y + 18f),
            new Vector2(lampPos.X - 44f, lampPos.Y + 18f),
        ], [Tint(Color.FromHtml("#FFE09B"), a * 0.22f)]);
        DrawPolygon([
            new Vector2(lampPos.X - 48f, lampPos.Y + 18f),
            new Vector2(lampPos.X + 48f, lampPos.Y + 18f),
            new Vector2(lampPos.X + 26f, lampPos.Y - 12f),
            new Vector2(lampPos.X - 26f, lampPos.Y - 12f),
        ], [Tint(Color.FromHtml("#D4A15E"), a)]);

        // 胡桃木大餐桌
        var tableRect = new Rect2(w * 0.24f, h * 0.63f, w * 0.52f, h * 0.14f);
        DrawRect(tableRect, Tint(Palette.Walnut, a));
        DrawRect(new Rect2(tableRect.Position.X, tableRect.Position.Y, tableRect.Size.X, 14f), Tint(Color.FromHtml("#795E47"), a));

        // 桌上：热汤碗 + 微动热气 + 带红圈的成绩单与账单
        var bowlCenter = new Vector2(w * 0.42f, h * 0.635f);
        DrawArc(bowlCenter, 22f, 0, Mathf.Pi, 16, Tint(Palette.Paper, a), 12f);
        for (var i = 0; i < 3; i++)
        {
            var sx = bowlCenter.X - 10f + i * 10f + Mathf.Sin((float)_elapsed * 2.1f + i) * 3f;
            var sy = bowlCenter.Y - 16f - (i % 2) * 8f;
            DrawLine(new Vector2(sx, sy), new Vector2(sx + 2f, sy - 18f), Tint(Palette.Paper, a * 0.55f), 2f);
        }

        // 摊开的成绩单与红笔圈注
        var paperRect = new Rect2(w * 0.53f, h * 0.61f, 118f, 34f);
        DrawRect(paperRect, Tint(Palette.Paper, a));
        DrawRect(paperRect, Tint(Palette.Kraft, a), filled: false, width: 1.5f);
        DrawArc(new Vector2(paperRect.Position.X + 78f, paperRect.Position.Y + 17f), 11f, 0, Mathf.Tau, 18,
            Tint(Palette.RedPen, a), 2.2f);
    }

    private void DrawBedroomNight(Vector2 s, float a)
    {
        var w = s.X;
        var h = s.Y;

        // 深夜室内冷蓝暗墙
        DrawRect(new Rect2(0, 0, w, h), Tint(Color.FromHtml("#1B2433"), a));
        DrawRect(new Rect2(0, h * 0.67f, w, h * 0.33f), Tint(Color.FromHtml("#263142"), a));

        // 左侧门缝底透出的客厅暖黄光
        DrawRect(new Rect2(w * 0.04f, h * 0.16f, w * 0.11f, h * 0.51f), Tint(Color.FromHtml("#2D2B32"), a));
        DrawRect(new Rect2(w * 0.04f, h * 0.665f, w * 0.11f, 6f), Tint(Palette.WarmLamp, a * 0.65f));

        // 中右夜窗、楼宇剪影与缓落细雨
        var win = new Rect2(w * 0.24f, h * 0.11f, w * 0.34f, h * 0.40f);
        DrawRect(win, Tint(Color.FromHtml("#0F172A"), a));
        // 远景楼房与点点灯火
        for (var i = 0; i < 5; i++)
        {
            var bx = win.Position.X + i * (win.Size.X / 5f) + 6f;
            var bh = win.Size.Y * (0.30f + (i % 3) * 0.16f);
            DrawRect(new Rect2(bx, win.End.Y - bh, win.Size.X / 5f - 10f, bh), Tint(Color.FromHtml("#1E293B"), a));
            DrawRect(new Rect2(bx + 10f, win.End.Y - bh + 16f, 8f, 8f), Tint(Color.FromHtml("#94A3B8"), a * 0.35f));
        }
        // 窗框
        DrawRect(win, Tint(Color.FromHtml("#334155"), a), filled: false, width: 5f);
        DrawLine(new Vector2(win.Position.X + win.Size.X * 0.5f, win.Position.Y),
            new Vector2(win.Position.X + win.Size.X * 0.5f, win.End.Y), Tint(Color.FromHtml("#334155"), a), 3f);

        // 窗内细雨斜线动画
        for (var i = 0; i < 12; i++)
        {
            var t = (float)((_elapsed * 0.9 + i * 0.19) % 1.0);
            var rx = win.Position.X + 16f + (i * 37f % (win.Size.X - 32f));
            var ry = win.Position.Y + t * (win.Size.Y - 22f);
            DrawLine(new Vector2(rx, ry), new Vector2(rx - 5f, ry + 14f), Tint(Palette.CoolHighlight, a * 0.30f), 1.3f);
        }

        // 右侧书桌与台灯冷暖光锥
        var desk = new Rect2(w * 0.60f, h * 0.60f, w * 0.34f, h * 0.18f);
        DrawRect(desk, Tint(Color.FromHtml("#3D3632"), a));

        var lampHead = new Vector2(w * 0.85f, h * 0.42f);
        DrawLine(new Vector2(w * 0.89f, desk.Position.Y), new Vector2(w * 0.89f, h * 0.48f), Tint(Palette.LampEdge, a), 4f);
        DrawLine(new Vector2(w * 0.89f, h * 0.48f), lampHead, Tint(Palette.LampEdge, a), 4f);
        DrawPolygon([
            new Vector2(w * 0.66f, desk.Position.Y),
            new Vector2(w * 0.92f, desk.Position.Y),
            new Vector2(lampHead.X + 20f, lampHead.Y + 12f),
            new Vector2(lampHead.X - 20f, lampHead.Y + 12f),
        ], [Tint(Color.FromHtml("#A8C5DB"), a * 0.22f)]);
        DrawCircle(lampHead, 16f, Tint(Palette.LampEdge, a));

        // 书桌堆叠练习册 + 露出一角的速写本 + 带锁抽屉轮廓
        DrawRect(new Rect2(w * 0.63f, desk.Position.Y - 28f, 64f, 28f), Tint(Palette.PaperShadow, a * 0.85f));
        DrawRect(new Rect2(w * 0.63f, desk.Position.Y - 12f, 64f, 12f), Tint(Palette.CoolHighlight, a * 0.80f));
        DrawRect(new Rect2(w * 0.72f, desk.Position.Y - 10f, 52f, 10f), Tint(Palette.Paper, a));
        var drawer = new Rect2(desk.Position.X + 24f, desk.Position.Y + 26f, 130f, 46f);
        DrawRect(drawer, Tint(Color.FromHtml("#2F2926"), a));
        DrawCircle(new Vector2(drawer.Position.X + drawer.Size.X * 0.5f, drawer.Position.Y + 22f), 5f, Tint(Palette.WarmLamp, a * 0.85f));
    }

    private void DrawTeacherOffice(Vector2 s, float a)
    {
        var w = s.X;
        var h = s.Y;

        // 夜晚办公室冷白偏灰墙面
        DrawRect(new Rect2(0, 0, w, h), Tint(Color.FromHtml("#D6DCE0"), a));
        DrawRect(new Rect2(0, h * 0.66f, w, h * 0.34f), Tint(Color.FromHtml("#B8C1C6"), a));

        // 顶部日光灯管微光
        var tube = new Rect2(w * 0.30f, h * 0.06f, w * 0.40f, 12f);
        DrawRect(tube, Tint(Colors.White, a * 0.92f));
        DrawPolygon([
            new Vector2(w * 0.14f, h * 0.72f),
            new Vector2(w * 0.86f, h * 0.72f),
            new Vector2(tube.End.X, tube.End.Y),
            new Vector2(tube.Position.X, tube.End.Y),
        ], [Tint(Colors.White, a * 0.16f)]);

        // 左侧墨绿档案铁皮柜
        var cabinet = new Rect2(w * 0.07f, h * 0.16f, w * 0.17f, h * 0.50f);
        DrawRect(cabinet, Tint(Color.FromHtml("#4A635D"), a));
        DrawRect(cabinet, Tint(Palette.Night, a * 0.5f), filled: false, width: 3f);
        for (var i = 0; i < 3; i++)
        {
            var cy = cabinet.Position.Y + 18f + i * (cabinet.Size.Y * 0.30f);
            DrawRect(new Rect2(cabinet.Position.X + 12f, cy, cabinet.Size.X - 24f, cabinet.Size.Y * 0.24f),
                Tint(Color.FromHtml("#5B7871"), a));
            DrawRect(new Rect2(cabinet.Position.X + cabinet.Size.X * 0.42f, cy + 16f, 24f, 6f), Tint(Palette.Kraft, a));
        }

        // 右侧黑夜玻璃窗
        var nightWin = new Rect2(w * 0.70f, h * 0.14f, w * 0.23f, h * 0.36f);
        DrawRect(nightWin, Tint(Palette.Night, a));
        DrawRect(nightWin, Tint(Palette.LampEdge, a), filled: false, width: 4f);

        // 办公桌、红笔花名册、茶杯与亮屏手机
        var desk = new Rect2(w * 0.28f, h * 0.62f, w * 0.48f, h * 0.15f);
        DrawRect(desk, Tint(Color.FromHtml("#685A4D"), a));
        // 蓝皮花名册与红笔
        DrawRect(new Rect2(w * 0.40f, desk.Position.Y - 12f, 92f, 12f), Tint(Palette.LampEdge, a));
        DrawLine(new Vector2(w * 0.48f, desk.Position.Y - 15f), new Vector2(w * 0.54f, desk.Position.Y - 15f), Tint(Palette.RedPen, a), 3.5f);
        // 亮屏工作手机
        DrawRect(new Rect2(w * 0.59f, desk.Position.Y - 8f, 34f, 8f), Tint(Palette.WechatGreen, a * 0.90f));
    }
}
