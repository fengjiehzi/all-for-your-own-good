using Godot;

namespace AFYG.Client.Art;

/// <summary>
/// 把 <see cref="ArtCatalog"/> 的贴图接到 Control 树上的小工具。
/// 所有方法在贴图缺失时安静跳过，调用方仍保留原有的过程化 / 纯色样式回退。
/// </summary>
public static class ArtUi
{
    /// <summary>固定尺寸的图标 / 缩略图。</summary>
    public static TextureRect? AddImage(Control parent, Texture2D? texture, Vector2 size, bool keepAspect = true)
    {
        if (texture is null)
        {
            return null;
        }

        var rect = new TextureRect {
            Texture = texture,
            CustomMinimumSize = size,
            ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize,
            StretchMode = keepAspect ? TextureRect.StretchModeEnum.KeepAspectCentered : TextureRect.StretchModeEnum.Scale,
            MouseFilter = Control.MouseFilterEnum.Ignore,
        };
        parent.AddChild(rect);
        return rect;
    }

    /// <summary>铺满父节点的背景图（按比例裁切填满）。</summary>
    public static TextureRect AddBackdrop(Control parent, Texture2D? texture)
    {
        var rect = new TextureRect {
            Texture = texture,
            ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize,
            StretchMode = TextureRect.StretchModeEnum.KeepAspectCovered,
            MouseFilter = Control.MouseFilterEnum.Ignore,
        };
        rect.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect);
        parent.AddChild(rect);
        return rect;
    }

    /// <summary>用 128×64 面板底图构造九宫格样式；贴图缺失时返回 null。</summary>
    public static StyleBoxTexture? Box(string panel, int patch = 14, int contentH = 16, int contentV = 8, Color? modulate = null)
    {
        var texture = ArtCatalog.Panel(panel);
        if (texture is null)
        {
            return null;
        }

        var box = new StyleBoxTexture { Texture = texture };
        box.TextureMarginLeft = patch;
        box.TextureMarginRight = patch;
        box.TextureMarginTop = patch;
        box.TextureMarginBottom = patch;
        box.ContentMarginLeft = contentH;
        box.ContentMarginRight = contentH;
        box.ContentMarginTop = contentV;
        box.ContentMarginBottom = contentV;
        if (modulate is { } tint)
        {
            box.ModulateColor = tint;
        }

        return box;
    }

    /// <summary>给面板套上九宫格底图；成功时返回 true。</summary>
    public static bool ApplyPanel(PanelContainer panel, string name, int patch = 14, int contentH = 16, int contentV = 8, Color? modulate = null)
    {
        if (Box(name, patch, contentH, contentV, modulate) is not { } box)
        {
            return false;
        }

        panel.AddThemeStyleboxOverride("panel", box);
        return true;
    }

    /// <summary>给按钮套上九宫格底图（normal / hover / pressed / disabled 四态）。</summary>
    public static bool ApplyButton(Button button, string? normal = "button_normal", string? hover = "button_hover", string? pressed = "button_pressed", string? disabled = "button_disabled")
    {
        var applied = false;
        if (normal is not null && Box(normal, contentH: 18, contentV: 8) is { } normalBox)
        {
            button.AddThemeStyleboxOverride("normal", normalBox);
            applied = true;
        }

        if (hover is not null && Box(hover, contentH: 18, contentV: 8) is { } hoverBox)
        {
            button.AddThemeStyleboxOverride("hover", hoverBox);
            applied = true;
        }

        if (pressed is not null && Box(pressed, contentH: 18, contentV: 8) is { } pressedBox)
        {
            button.AddThemeStyleboxOverride("pressed", pressedBox);
            applied = true;
        }

        if (disabled is not null && Box(disabled, contentH: 18, contentV: 8) is { } disabledBox)
        {
            button.AddThemeStyleboxOverride("disabled", disabledBox);
            applied = true;
        }

        return applied;
    }

    /// <summary>在按钮左侧放一枚 24px 图标，保持文字居中布局。</summary>
    public static void AddButtonIcon(Button button, Texture2D? texture, int size = 24)
    {
        if (texture is not null)
        {
            button.Icon = texture;
            button.AddThemeConstantOverride("icon_max_width", size);
            button.ExpandIcon = false;
        }
    }
}
