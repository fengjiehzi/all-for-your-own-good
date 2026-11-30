using AFYG.Client.Art;
using Godot;

namespace AFYG.Client.Drama;

/// <summary>
/// 舞台纸面质感层：颗粒、纸张污渍、红笔划改与涂改液。
/// 只在视觉异化等级达到对应阈值时出现，避免污染正常画面。
/// </summary>
public partial class StageVfxLayer : Control
{
    private int _stage;

    private double _elapsed;

    /// <summary>当前视觉异化等级。</summary>
    public int Stage => _stage;

    public override void _Ready() => MouseFilter = MouseFilterEnum.Ignore;

    public override void _Process(double delta)
    {
        _elapsed += delta;
        QueueRedraw();
    }

    /// <summary>切换等级（0–3）。</summary>
    public void SetStage(int stage)
    {
        stage = Mathf.Clamp(stage, 0, 3);
        if (stage == _stage)
        {
            return;
        }

        _stage = stage;
        QueueRedraw();
    }

    public override void _Draw()
    {
        var size = Size;
        if (size.X <= 4f || size.Y <= 4f)
        {
            return;
        }

        DrawGrain(size);
        DrawPaperMarks(size);

        if (_stage >= 2)
        {
            DrawRedPen(size);
        }

        if (_stage >= 3)
        {
            DrawCorrection(size);
        }
    }

    private void DrawGrain(Vector2 size)
    {
        if (ArtCatalog.Vfx("grain_tile") is not { } grain)
        {
            return;
        }

        const float tile = 512f;
        var tint = new Color(1f, 1f, 1f, 0.045f);
        for (var y = 0f; y < size.Y; y += tile)
        {
            for (var x = 0f; x < size.X; x += tile)
            {
                DrawTextureRect(grain, new Rect2(x, y, tile, tile), tile: false, tint);
            }
        }
    }

    private void DrawPaperMarks(Vector2 size)
    {
        // 8 张污渍 / 折痕轮换出现，避免同一个印记整局不动
        for (var index = 0; index < 4; index++)
        {
            var markIndex = (int)(_elapsed / 7 + index) % 8 + 1;
            if (ArtCatalog.Vfx($"paper_mark_{markIndex:00}") is not { } mark)
            {
                continue;
            }

            var x = size.X * (0.08f + index * 0.24f);
            var y = size.Y * (index % 2 == 0 ? 0.10f : 0.72f);
            DrawTextureRect(mark, new Rect2(x, y, 180f, 180f), tile: false, new Color(1f, 1f, 1f, 0.10f));
        }
    }

    private void DrawRedPen(Vector2 size)
    {
        for (var index = 0; index < 3; index++)
        {
            var penIndex = (int)(_elapsed / 2.4 + index) % 6 + 1;
            if (ArtCatalog.Vfx($"redpen_{penIndex:00}") is not { } pen)
            {
                continue;
            }

            var x = size.X * (0.10f + index * 0.29f);
            var y = size.Y * (0.18f + (index % 2) * 0.46f);
            DrawTextureRect(pen, new Rect2(x, y, 260f, 42f), tile: false, new Color(1f, 1f, 1f, 0.32f));
        }
    }

    private void DrawCorrection(Vector2 size)
    {
        for (var index = 0; index < 2; index++)
        {
            var correctionIndex = (int)(_elapsed / 3.1 + index) % 3 + 1;
            if (ArtCatalog.Vfx($"correction_{correctionIndex:00}") is not { } correction)
            {
                continue;
            }

            var x = size.X * (0.18f + index * 0.42f);
            var y = size.Y * (0.28f + index * 0.30f);
            DrawTextureRect(correction, new Rect2(x, y, 240f, 68f), tile: false, new Color(1f, 1f, 1f, 0.42f));
        }
    }
}
