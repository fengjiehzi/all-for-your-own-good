using AFYG.Client.App;
using AFYG.Client.Art;
using AFYG.Client.Audio;
using AFYG.Client.Ui;
using AFYG.Client.Visual;
using Godot;
using AppHost = AFYG.Client.App.App;

namespace AFYG.Client.Screens;

/// <summary>设置与无障碍（docs/07 §5.2、docs/00 §6.3）。</summary>
public partial class SettingsScreen : Control
{
    private const float MinVolumeDb = -60;

    private const float MaxVolumeDb = 6;

    private AppSettings _settings = null!;

    public override void _Ready()
    {
        var app = AppHost.Instance;
        _settings = app.Settings;

        Theme = UiKit.Theme;
        UiKit.FillParent(this);
        UiKit.ApplyComfortTint(this, _settings.LowAnxietyColorMode);
        AddChild(UiKit.PaperBackdrop());

        var center = new CenterContainer();
        UiKit.FillParent(center);
        AddChild(center);

        var column = UiKit.Column(16);
        column.CustomMinimumSize = new Vector2(760, 0);
        center.AddChild(column);

        column.AddChild(UiKit.Label("设置与无障碍", UiTheme.TitleFontSize, Palette.Ink));

        var accessibility = UiKit.Column(8);
        column.AddChild(UiKit.Card("低刺激与防视觉干扰（无障碍强制项）", accessibility));
        AddToggle(accessibility, "低刺激模式（一次性关闭以下三项）", _settings.LowStimulation, value => _settings.LowStimulation = value);
        AddToggle(accessibility, "文字错位抖动与色差（关闭后 Text_Jitter 强制归零）", _settings.TextJitterEnabled, value => _settings.TextJitterEnabled = value);
        AddToggle(accessibility, "老师端日光灯频闪（关闭后改为静态冷色调边框渐暗）", _settings.FluorescentFlickerEnabled, value => _settings.FluorescentFlickerEnabled = value);
        AddToggle(accessibility, "高三耳鸣正弦波（关闭后只保留柔和的环境低频）", _settings.TinnitusToneEnabled, value => _settings.TinnitusToneEnabled = value);
        AddToggle(accessibility, "低焦虑色彩缓和模式", _settings.LowAnxietyColorMode, value => _settings.LowAnxietyColorMode = value);

        var audio = UiKit.Column(8);
        column.AddChild(UiKit.Card("三层混音总线（docs/07 §6.1）", audio));
        AddSlider(audio, "Ambience_Bus　环境音", _settings.AmbienceVolumeDb, value => _settings.AmbienceVolumeDb = value);
        AddSlider(audio, "Foley_SFX_Bus　拟物音效", _settings.FoleyVolumeDb, value => _settings.FoleyVolumeDb = value);
        AddSlider(audio, "Psychological_Filter_Bus　心理滤波", _settings.PsychologicalVolumeDb, value => _settings.PsychologicalVolumeDb = value);

        var buttons = UiKit.Row(16);
        var reset = UiKit.Button("恢复默认");
        reset.Pressed += ResetToDefaults;
        buttons.AddChild(reset);

        var back = UiKit.Button("返回");
        back.Pressed += () => app.Router.GoTo(app.Router.ReturnRoute);
        buttons.AddChild(back);
        column.AddChild(buttons);
    }

    private void AddToggle(Control parent, string text, bool initialValue, Action<bool> assign)
    {
        var row = UiKit.Row(8);
        var icon = ArtUi.AddImage(row, ArtCatalog.UiImage(initialValue ? "ui_accessibility_toggle_on" : "ui_accessibility_toggle_off"), new Vector2(24, 24));

        var check = new CheckBox { Text = text, ButtonPressed = initialValue };
        check.Toggled += pressed =>
        {
            if (icon is not null)
            {
                icon.Texture = ArtCatalog.UiImage(pressed ? "ui_accessibility_toggle_on" : "ui_accessibility_toggle_off");
            }

            assign(pressed);
            Save();
        };
        row.AddChild(check);
        parent.AddChild(row);
    }

    private void AddSlider(Control parent, string text, float valueDb, Action<float> assign)
    {
        var row = UiKit.Row(12);
        var caption = UiKit.Body(text);
        caption.SizeFlagsHorizontal = Control.SizeFlags.ExpandFill;
        row.AddChild(caption);

        var slider = new HSlider {
            MinValue = MinVolumeDb,
            MaxValue = MaxVolumeDb,
            Step = 1,
            Value = valueDb,
            CustomMinimumSize = new Vector2(320, 0),
        };
        slider.ValueChanged += newValue =>
        {
            assign((float)newValue);
            Save();
        };
        row.AddChild(slider);
        parent.AddChild(row);
    }

    private void Save()
    {
        _settings.Save();
        _settings.Apply();
    }

    private void ResetToDefaults()
    {
        // 重新进入场景即恢复默认值
        AppHost.Instance.Settings = new AppSettings();
        AppHost.Instance.Settings.Save();
        AppHost.Instance.Settings.Apply();
        AppHost.Instance.Router.GoTo(Route.Settings);
    }
}
