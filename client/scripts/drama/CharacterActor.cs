using AFYG.Client.Art;
using AFYG.Client.Visual;
using AFYG.GameCore.Contracts;
using Godot;

namespace AFYG.Client.Drama;

/// <summary>
/// 手绘纸感半身人物立绘控件：
/// 优先使用 <c>res://art/characters</c> 的 1024×1400 正式立绘与 blink / 口型透明叠图，
/// 并提供说话提亮/微放大、非说话退暗、眨眼、口型与柔和呼吸动画。
/// 素材缺失时才回退到过程化轮廓绘制。
/// </summary>
public partial class CharacterActor : Control
{
    private ActorId _actor = ActorId.None;

    private ActorMood _mood = ActorMood.Calm;

    private NodeId _round = NodeId.R1;

    private bool _echo;

    private bool _isSpeaking;

    private float _speakWeight;

    private float _visibilityWeight;

    private double _elapsed;

    private bool _dragging;

    private Vector2 _dragOrigin;

    private float _dragOffsetLeft;

    private float _dragOffsetRight;

    public ActorId Actor => _actor;

    /// <summary>当前使用的回合（决定年龄段与服装差分）。</summary>
    public NodeId Round => _round;

    /// <summary>是否允许在场景内拖动站位、双击切换神态。</summary>
    public bool Draggable { get; set; }

    public override void _Ready()
    {
        MouseFilter = Draggable ? MouseFilterEnum.Stop : MouseFilterEnum.Ignore;
    }

    public override void _GuiInput(InputEvent @event)
    {
        if (!Draggable || _actor == ActorId.None)
        {
            return;
        }

        switch (@event)
        {
            case InputEventMouseButton { ButtonIndex: MouseButton.Left, Pressed: true, DoubleClick: true }:
                CycleMood();
                AcceptEvent();
                break;

            case InputEventMouseButton { ButtonIndex: MouseButton.Left, Pressed: true }:
                _dragging = true;
                _dragOrigin = GetGlobalMousePosition();
                _dragOffsetLeft = OffsetLeft;
                _dragOffsetRight = OffsetRight;
                AcceptEvent();
                break;

            case InputEventMouseButton { ButtonIndex: MouseButton.Left, Pressed: false }:
                _dragging = false;
                AcceptEvent();
                break;

            case InputEventMouseMotion when _dragging:
                DragTo(GetGlobalMousePosition().X - _dragOrigin.X);
                AcceptEvent();
                break;
        }
    }

    /// <summary>在场景内左右拖动立绘，站位限制在父节点范围内。</summary>
    private void DragTo(float deltaX)
    {
        if (GetParent() is not Control parent || parent.Size.X <= 1f)
        {
            return;
        }

        var left = AnchorLeft * parent.Size.X + _dragOffsetLeft;
        var right = AnchorRight * parent.Size.X + _dragOffsetRight;
        var clamped = Mathf.Clamp(deltaX, -left, parent.Size.X - right);
        OffsetLeft = _dragOffsetLeft + clamped;
        OffsetRight = _dragOffsetRight + clamped;
    }

    /// <summary>切换人物神态（舞台内预览用；进入下一场戏时以剧本配置为准）。</summary>
    public void CycleMood()
    {
        _mood = _mood switch {
            ActorMood.Calm => ActorMood.Tense,
            ActorMood.Tense => ActorMood.Hurt,
            ActorMood.Hurt => ActorMood.Exhausted,
            ActorMood.Exhausted => ActorMood.Warm,
            _ => ActorMood.Calm,
        };
        QueueRedraw();
    }

    public override void _Process(double delta)
    {
        _elapsed += delta;

        var targetVis = _actor == ActorId.None ? 0f : 1f;
        var targetSpeak = _isSpeaking ? 1f : 0f;

        _visibilityWeight = Mathf.MoveToward(_visibilityWeight, targetVis, (float)(delta * 5.0));
        _speakWeight = Mathf.MoveToward(_speakWeight, targetSpeak, (float)(delta * 6.0));

        QueueRedraw();
    }

    /// <summary>更新当前角色、神态与是否正在发言；<paramref name="round"/> 决定年龄段与服装。</summary>
    public void Configure(ActorId actor, ActorMood mood, bool isSpeaking, bool immediate = false, NodeId? round = null, bool echo = false)
    {
        _actor = actor;
        _mood = mood;
        _isSpeaking = isSpeaking;
        _echo = echo;
        if (round is { } value)
        {
            _round = value;
        }

        if (immediate)
        {
            _visibilityWeight = actor == ActorId.None ? 0f : 1f;
            _speakWeight = isSpeaking ? 1f : 0f;
        }

        QueueRedraw();
    }

    public override void _Draw()
    {
        if (_actor == ActorId.None || _visibilityWeight <= 0.01f)
        {
            return;
        }

        var w = Size.X;
        var h = Size.Y;
        if (w <= 8f || h <= 8f)
        {
            return;
        }

        // 说话方略放大提亮；非说话方稍退后压暗，确保舞台视线焦点清晰
        var scale = Mathf.Lerp(0.94f, 1.03f, _speakWeight);
        var brightness = Mathf.Lerp(0.84f, 1.0f, _speakWeight);
        var alpha = _visibilityWeight;
        var breath = Mathf.Sin((float)_elapsed * 1.9f + (int)_actor * 1.3f) * 2.5f;

        if (ArtCatalog.Character(_actor, _round, _mood, _echo) is { } texture)
        {
            DrawSprite(texture, w, h, scale, brightness, alpha, breath);
            return;
        }

        var cx = w * 0.5f;
        var baseY = h;
        var unit = Math.Min(w * 0.9f, h) * scale;

        Color Shade(Color c) => new(c.R * brightness, c.G * brightness, c.B * brightness, c.A * alpha);

        switch (_actor)
        {
            case ActorId.Child:
                DrawChild(cx, baseY + breath, unit, Shade);
                break;
            case ActorId.Parent:
                DrawParent(cx, baseY + breath, unit, Shade);
                break;
            case ActorId.Teacher:
                DrawTeacher(cx, baseY + breath, unit, Shade);
                break;
        }
    }

    // 正式立绘：等比缩放、底边对齐；眨眼与口型是同一 1024×1400 画布的透明叠图，按同一矩形叠放即可对齐
    private void DrawSprite(Texture2D texture, float w, float h, float scale, float brightness, float alpha, float breath)
    {
        var aspect = texture.GetWidth() / (float)texture.GetHeight();
        var targetHeight = Math.Min(h, w / aspect) * scale;
        var targetWidth = targetHeight * aspect;
        var rect = new Rect2((w - targetWidth) * 0.5f, h - targetHeight + breath, targetWidth, targetHeight);
        var tint = new Color(brightness, brightness, brightness, alpha);

        DrawTextureRect(texture, rect, tile: false, tint);

        if (ArtCatalog.Motion(_actor, _round, "blink", _echo) is { } blink && IsBlinking())
        {
            DrawTextureRect(blink, rect, tile: false, tint);
        }

        // 口型叠图以平静版为定位基准，只在 Calm 神态上叠加，避免和紧绷 / 受伤五官打架
        if (_isSpeaking && _mood == ActorMood.Calm)
        {
            var motion = (int)(_elapsed / 0.11) % 2 == 0 ? "mouth_a" : "mouth_b";
            if (ArtCatalog.Motion(_actor, _round, motion, _echo) is { } mouth)
            {
                DrawTextureRect(mouth, rect, tile: false, tint);
            }
        }
    }

    private bool IsBlinking()
    {
        var period = 4.2 + (int)_actor * 0.7;
        return _elapsed % period < 0.13;
    }

    private void DrawChild(float cx, float baseY, float u, Func<Color, Color> shade)
    {
        var skin = shade(Color.FromHtml("#F4DCC8"));
        var ink = shade(Palette.Ink);
        var hair = shade(Color.FromHtml("#262426"));
        var uniformBlue = shade(Color.FromHtml("#3C5F8A"));
        var uniformWhite = shade(Color.FromHtml("#F5F3EE"));

        // 肩部与校服上身（2010 年代经典蓝白拼接宽松校服）
        DrawPolygon([
            new Vector2(cx - u * 0.30f, baseY),
            new Vector2(cx - u * 0.25f, baseY - u * 0.33f),
            new Vector2(cx - u * 0.09f, baseY - u * 0.39f),
            new Vector2(cx + u * 0.09f, baseY - u * 0.39f),
            new Vector2(cx + u * 0.25f, baseY - u * 0.33f),
            new Vector2(cx + u * 0.30f, baseY),
        ], [uniformBlue]);

        // 校服白色胸前拼接与拉链立领
        DrawPolygon([
            new Vector2(cx - u * 0.19f, baseY),
            new Vector2(cx - u * 0.14f, baseY - u * 0.30f),
            new Vector2(cx + u * 0.14f, baseY - u * 0.30f),
            new Vector2(cx + u * 0.19f, baseY),
        ], [uniformWhite]);
        DrawLine(new Vector2(cx, baseY - u * 0.38f), new Vector2(cx, baseY), shade(Palette.LampEdge), 2.5f);
        DrawLine(new Vector2(cx - u * 0.23f, baseY - u * 0.22f), new Vector2(cx - u * 0.16f, baseY - u * 0.22f), uniformWhite, 3f);
        DrawLine(new Vector2(cx + u * 0.16f, baseY - u * 0.22f), new Vector2(cx + u * 0.23f, baseY - u * 0.22f), uniformWhite, 3f);

        // 颈部与头部
        DrawRect(new Rect2(cx - u * 0.045f, baseY - u * 0.47f, u * 0.09f, u * 0.10f), skin);
        var headCenter = new Vector2(cx, baseY - u * 0.56f);
        DrawCircle(headCenter, u * 0.125f, hair); // 后发衬底
        DrawCircle(headCenter + new Vector2(0, u * 0.01f), u * 0.112f, skin);
        DrawCircle(new Vector2(headCenter.X - u * 0.11f, headCenter.Y + u * 0.02f), u * 0.020f, skin);
        DrawCircle(new Vector2(headCenter.X + u * 0.11f, headCenter.Y + u * 0.02f), u * 0.020f, skin);

        // 少年略显凌乱的前额碎发
        DrawPolygon([
            new Vector2(headCenter.X - u * 0.12f, headCenter.Y - u * 0.02f),
            new Vector2(headCenter.X - u * 0.09f, headCenter.Y - u * 0.12f),
            new Vector2(headCenter.X, headCenter.Y - u * 0.145f),
            new Vector2(headCenter.X + u * 0.09f, headCenter.Y - u * 0.12f),
            new Vector2(headCenter.X + u * 0.12f, headCenter.Y - u * 0.02f),
            new Vector2(headCenter.X + u * 0.06f, headCenter.Y - u * 0.055f),
            new Vector2(headCenter.X + u * 0.01f, headCenter.Y - u * 0.025f),
            new Vector2(headCenter.X - u * 0.05f, headCenter.Y - u * 0.055f),
        ], [hair]);

        DrawFaceExpression(headCenter + new Vector2(0, u * 0.015f), u * 0.11f, ink, shade);
    }

    private void DrawParent(float cx, float baseY, float u, Func<Color, Color> shade)
    {
        var skin = shade(Color.FromHtml("#EDD0BA"));
        var ink = shade(Palette.Ink);
        var hair = shade(Color.FromHtml("#3A2E2A"));
        var cardigan = shade(Color.FromHtml("#695748"));
        var innerShirt = shade(Palette.Paper);

        // 针织开衫与浅色内搭
        DrawPolygon([
            new Vector2(cx - u * 0.31f, baseY),
            new Vector2(cx - u * 0.25f, baseY - u * 0.34f),
            new Vector2(cx - u * 0.08f, baseY - u * 0.40f),
            new Vector2(cx + u * 0.08f, baseY - u * 0.40f),
            new Vector2(cx + u * 0.25f, baseY - u * 0.34f),
            new Vector2(cx + u * 0.31f, baseY),
        ], [cardigan]);

        DrawPolygon([
            new Vector2(cx - u * 0.07f, baseY - u * 0.40f),
            new Vector2(cx + u * 0.07f, baseY - u * 0.40f),
            new Vector2(cx, baseY - u * 0.16f),
        ], [innerShirt]);

        // 手中攥着的折叠纸质成绩单/手机边缘
        DrawRect(new Rect2(cx + u * 0.08f, baseY - u * 0.13f, u * 0.13f, u * 0.08f), shade(Palette.Paper));
        DrawLine(new Vector2(cx + u * 0.10f, baseY - u * 0.09f), new Vector2(cx + u * 0.19f, baseY - u * 0.09f),
            shade(Palette.RedPen), 2f);

        // 颈部、齐耳短发与脸庞
        DrawRect(new Rect2(cx - u * 0.044f, baseY - u * 0.47f, u * 0.088f, u * 0.09f), skin);
        var headCenter = new Vector2(cx, baseY - u * 0.565f);
        DrawPolygon([
            new Vector2(headCenter.X - u * 0.135f, headCenter.Y + u * 0.09f),
            new Vector2(headCenter.X - u * 0.13f, headCenter.Y - u * 0.12f),
            new Vector2(headCenter.X, headCenter.Y - u * 0.15f),
            new Vector2(headCenter.X + u * 0.13f, headCenter.Y - u * 0.12f),
            new Vector2(headCenter.X + u * 0.135f, headCenter.Y + u * 0.09f),
        ], [hair]);
        DrawCircle(headCenter + new Vector2(0, u * 0.01f), u * 0.110f, skin);
        // 偏分刘海
        DrawPolygon([
            new Vector2(headCenter.X - u * 0.115f, headCenter.Y - u * 0.01f),
            new Vector2(headCenter.X - u * 0.08f, headCenter.Y - u * 0.115f),
            new Vector2(headCenter.X + u * 0.08f, headCenter.Y - u * 0.12f),
            new Vector2(headCenter.X + u * 0.115f, headCenter.Y - u * 0.02f),
            new Vector2(headCenter.X + u * 0.02f, headCenter.Y - u * 0.06f),
        ], [hair]);

        DrawFaceExpression(headCenter + new Vector2(0, u * 0.015f), u * 0.108f, ink, shade);
    }

    private void DrawTeacher(float cx, float baseY, float u, Func<Color, Color> shade)
    {
        var skin = shade(Color.FromHtml("#EED4BE"));
        var ink = shade(Palette.Ink);
        var hair = shade(Color.FromHtml("#252930"));
        var jacket = shade(Color.FromHtml("#334155"));
        var shirt = shade(Color.FromHtml("#D8E2E7"));

        // 深蓝灰风衣外套 + 浅灰青衬衫翻领
        DrawPolygon([
            new Vector2(cx - u * 0.31f, baseY),
            new Vector2(cx - u * 0.25f, baseY - u * 0.34f),
            new Vector2(cx - u * 0.08f, baseY - u * 0.40f),
            new Vector2(cx + u * 0.08f, baseY - u * 0.40f),
            new Vector2(cx + u * 0.25f, baseY - u * 0.34f),
            new Vector2(cx + u * 0.31f, baseY),
        ], [jacket]);

        DrawPolygon([
            new Vector2(cx - u * 0.07f, baseY - u * 0.40f),
            new Vector2(cx + u * 0.07f, baseY - u * 0.40f),
            new Vector2(cx, baseY - u * 0.14f),
        ], [shirt]);

        // 胸前拿着红笔与蓝皮花名册
        DrawRect(new Rect2(cx - u * 0.21f, baseY - u * 0.13f, u * 0.12f, u * 0.10f), shade(Palette.LampEdge));
        DrawLine(new Vector2(cx - u * 0.10f, baseY - u * 0.15f), new Vector2(cx - u * 0.05f, baseY - u * 0.06f),
            shade(Palette.RedPen), 3.5f);

        // 颈部、利落短发与黑框眼镜
        DrawRect(new Rect2(cx - u * 0.044f, baseY - u * 0.47f, u * 0.088f, u * 0.09f), skin);
        var headCenter = new Vector2(cx, baseY - u * 0.565f);
        DrawCircle(headCenter - new Vector2(0, u * 0.02f), u * 0.12f, hair);
        DrawCircle(headCenter + new Vector2(0, u * 0.01f), u * 0.11f, skin);
        DrawPolygon([
            new Vector2(headCenter.X - u * 0.115f, headCenter.Y - u * 0.02f),
            new Vector2(headCenter.X - u * 0.08f, headCenter.Y - u * 0.125f),
            new Vector2(headCenter.X + u * 0.09f, headCenter.Y - u * 0.125f),
            new Vector2(headCenter.X + u * 0.115f, headCenter.Y - u * 0.02f),
            new Vector2(headCenter.X - u * 0.01f, headCenter.Y - u * 0.06f),
        ], [hair]);

        var faceCenter = headCenter + new Vector2(0, u * 0.015f);
        DrawFaceExpression(faceCenter, u * 0.108f, ink, shade);

        // 黑框矩形眼镜
        var eyeY = faceCenter.Y - u * 0.01f;
        var eyeDx = u * 0.042f;
        DrawRect(new Rect2(faceCenter.X - eyeDx - u * 0.026f, eyeY - u * 0.018f, u * 0.050f, u * 0.032f), ink, filled: false, width: 2f);
        DrawRect(new Rect2(faceCenter.X + eyeDx - u * 0.024f, eyeY - u * 0.018f, u * 0.050f, u * 0.032f), ink, filled: false, width: 2f);
        DrawLine(new Vector2(faceCenter.X - u * 0.016f, eyeY), new Vector2(faceCenter.X + u * 0.016f, eyeY), ink, 2f);
    }

    private void DrawFaceExpression(Vector2 center, float r, Color ink, Func<Color, Color> shade)
    {
        var eyeDx = r * 0.38f;
        var eyeY = center.Y - r * 0.06f;

        // 眼睛与眼袋（Exhausted 时更明显）
        if (_mood == ActorMood.Exhausted)
        {
            DrawLine(new Vector2(center.X - eyeDx - r * 0.13f, eyeY), new Vector2(center.X - eyeDx + r * 0.13f, eyeY + r * 0.03f), ink, 2.2f);
            DrawLine(new Vector2(center.X + eyeDx - r * 0.13f, eyeY + r * 0.03f), new Vector2(center.X + eyeDx + r * 0.13f, eyeY), ink, 2.2f);
            DrawArc(new Vector2(center.X - eyeDx, eyeY + r * 0.06f), r * 0.11f, 0.2f, Mathf.Pi - 0.2f, 8, shade(Palette.LampEdge), 1.4f);
            DrawArc(new Vector2(center.X + eyeDx, eyeY + r * 0.06f), r * 0.11f, 0.2f, Mathf.Pi - 0.2f, 8, shade(Palette.LampEdge), 1.4f);
        }
        else
        {
            DrawCircle(new Vector2(center.X - eyeDx, eyeY), r * 0.065f, ink);
            DrawCircle(new Vector2(center.X + eyeDx, eyeY), r * 0.065f, ink);
        }

        // 眉毛随情绪变化
        var browY = eyeY - r * 0.18f;
        switch (_mood)
        {
            case ActorMood.Tense:
                DrawLine(new Vector2(center.X - eyeDx - r * 0.14f, browY - r * 0.05f),
                    new Vector2(center.X - eyeDx + r * 0.12f, browY + r * 0.06f), ink, 2.4f);
                DrawLine(new Vector2(center.X + eyeDx - r * 0.12f, browY + r * 0.06f),
                    new Vector2(center.X + eyeDx + r * 0.14f, browY - r * 0.05f), ink, 2.4f);
                break;
            case ActorMood.Hurt:
                DrawLine(new Vector2(center.X - eyeDx - r * 0.14f, browY + r * 0.05f),
                    new Vector2(center.X - eyeDx + r * 0.12f, browY - r * 0.06f), ink, 2.2f);
                DrawLine(new Vector2(center.X + eyeDx - r * 0.12f, browY - r * 0.06f),
                    new Vector2(center.X + eyeDx + r * 0.14f, browY + r * 0.05f), ink, 2.2f);
                break;
            default:
                DrawLine(new Vector2(center.X - eyeDx - r * 0.13f, browY), new Vector2(center.X - eyeDx + r * 0.12f, browY), ink, 2f);
                DrawLine(new Vector2(center.X + eyeDx - r * 0.12f, browY), new Vector2(center.X + eyeDx + r * 0.13f, browY), ink, 2f);
                break;
        }

        // 嘴角线条
        var mouthY = center.Y + r * 0.36f;
        switch (_mood)
        {
            case ActorMood.Warm:
                DrawArc(new Vector2(center.X, mouthY - r * 0.07f), r * 0.15f, 0.25f, Mathf.Pi - 0.25f, 10, ink, 2.2f);
                break;
            case ActorMood.Tense:
            case ActorMood.Hurt:
                DrawArc(new Vector2(center.X, mouthY + r * 0.11f), r * 0.14f, Mathf.Pi + 0.35f, Mathf.Tau - 0.35f, 10, ink, 2.2f);
                break;
            default:
                DrawLine(new Vector2(center.X - r * 0.11f, mouthY), new Vector2(center.X + r * 0.11f, mouthY), ink, 2f);
                break;
        }

        // 紧绷情绪微符号（右上角小暗纹，克制写实）
        if (_mood == ActorMood.Tense)
        {
            var mx = center.X + r * 0.85f;
            var my = center.Y - r * 0.72f;
            var mark = shade(Palette.RedPen);
            DrawLine(new Vector2(mx - 6, my - 3), new Vector2(mx + 4, my + 2), mark, 2f);
            DrawLine(new Vector2(mx + 2, my - 8), new Vector2(mx - 2, my + 4), mark, 2f);
        }
    }
}
