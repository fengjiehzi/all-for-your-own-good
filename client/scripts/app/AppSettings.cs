using AFYG.Client.Audio;
using Godot;

namespace AFYG.Client.App;

/// <summary>
/// 玩家设置，持久化到 <c>user://settings.cfg</c>。
/// 无障碍三项对应 docs/07 §5.2「低刺激与防视觉干扰」开关；低焦虑色彩缓和模式对应 docs/00 §6.3。
/// </summary>
public sealed class AppSettings
{
    private const string SettingsPath = "user://settings.cfg";

    private const string SectionAccessibility = "accessibility";

    private const string SectionAudio = "audio";

    /// <summary>低刺激总开关：一次性关闭抖动、频闪与耳鸣。</summary>
    public bool LowStimulation
    {
        get => !TextJitterEnabled && !FluorescentFlickerEnabled && !TinnitusToneEnabled;
        set
        {
            TextJitterEnabled = !value;
            FluorescentFlickerEnabled = !value;
            TinnitusToneEnabled = !value;
        }
    }

    /// <summary>文字错位抖动与色差（Text_Jitter）。关闭后强制归零。</summary>
    public bool TextJitterEnabled { get; set; } = true;

    /// <summary>老师端头顶日光灯频闪。关闭后改用静态冷色调边框渐暗。</summary>
    public bool FluorescentFlickerEnabled { get; set; } = true;

    /// <summary>高三耳鸣纯音。关闭后只保留柔和的环境低频。</summary>
    public bool TinnitusToneEnabled { get; set; } = true;

    /// <summary>低焦虑色彩缓和模式。</summary>
    public bool LowAnxietyColorMode { get; set; }

    /// <summary>环境音总线音量（dB）。</summary>
    public float AmbienceVolumeDb { get; set; }

    /// <summary>拟物音效总线音量（dB）。</summary>
    public float FoleyVolumeDb { get; set; }

    /// <summary>心理滤波总线音量（dB）。</summary>
    public float PsychologicalVolumeDb { get; set; }

    /// <summary>读取设置；文件不存在或损坏时返回默认值。</summary>
    public static AppSettings Load()
    {
        var settings = new AppSettings();
        var file = new ConfigFile();
        if (file.Load(SettingsPath) != Error.Ok)
        {
            return settings;
        }

        settings.TextJitterEnabled = (bool)file.GetValue(SectionAccessibility, "text_jitter", true);
        settings.FluorescentFlickerEnabled = (bool)file.GetValue(SectionAccessibility, "fluorescent_flicker", true);
        settings.TinnitusToneEnabled = (bool)file.GetValue(SectionAccessibility, "tinnitus_tone", true);
        settings.LowAnxietyColorMode = (bool)file.GetValue(SectionAccessibility, "low_anxiety_color", false);
        settings.AmbienceVolumeDb = (float)file.GetValue(SectionAudio, "ambience_db", 0f);
        settings.FoleyVolumeDb = (float)file.GetValue(SectionAudio, "foley_db", 0f);
        settings.PsychologicalVolumeDb = (float)file.GetValue(SectionAudio, "psychological_db", 0f);
        return settings;
    }

    /// <summary>写盘。</summary>
    public void Save()
    {
        var file = new ConfigFile();
        file.SetValue(SectionAccessibility, "text_jitter", TextJitterEnabled);
        file.SetValue(SectionAccessibility, "fluorescent_flicker", FluorescentFlickerEnabled);
        file.SetValue(SectionAccessibility, "tinnitus_tone", TinnitusToneEnabled);
        file.SetValue(SectionAccessibility, "low_anxiety_color", LowAnxietyColorMode);
        file.SetValue(SectionAudio, "ambience_db", AmbienceVolumeDb);
        file.SetValue(SectionAudio, "foley_db", FoleyVolumeDb);
        file.SetValue(SectionAudio, "psychological_db", PsychologicalVolumeDb);
        file.Save(SettingsPath);
    }

    /// <summary>把音频设置作用到三条总线。</summary>
    public void Apply()
    {
        SetBusVolume(AudioDirector.AmbienceBus, AmbienceVolumeDb);
        SetBusVolume(AudioDirector.FoleySfxBus, FoleyVolumeDb);
        SetBusVolume(AudioDirector.PsychologicalFilterBus, PsychologicalVolumeDb);
    }

    private static void SetBusVolume(string bus, float volumeDb)
    {
        var index = AudioServer.GetBusIndex(bus);
        if (index >= 0)
        {
            AudioServer.SetBusVolumeDb(index, volumeDb);
        }
    }
}
