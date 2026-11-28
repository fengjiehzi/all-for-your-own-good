namespace AFYG.Client.Audio;

/// <summary>
/// 24 条核心拟物音效（docs/07 §6.2）。编号即资源文件名：<c>res://assets/audio/sfx/{id}.ogg</c>。
/// 音频资源由音频设计师制作后放入该目录；文件缺失时 <c>AudioDirector.PlaySfx</c> 返回 false，不报错。
/// </summary>
public static class SfxCatalog
{
    /// <summary>契约数量。</summary>
    public const int ContractCount = 24;

    /// <summary>SFX-01：挂钟常规走时（剩余 &gt; 20s，60 BPM）。</summary>
    public const string ClockTickNormal = "sfx_clock_tick_normal";

    /// <summary>SFX-02：挂钟急促走时（剩余 &lt;= 20s 为 90 BPM，&lt;= 10s 为 120 BPM）。</summary>
    public const string ClockTickUrgent = "sfx_clock_tick_urgent";

    private const string Sfx01 = ClockTickNormal;

    private const string Sfx02 = ClockTickUrgent;

    private const string Sfx03 = "sfx_wechat_ping";

    private const string Sfx04 = "sfx_wechat_send";

    private const string Sfx05 = "sfx_redpen_scratch";

    private const string Sfx06 = "sfx_redpen_cross";

    private const string Sfx07 = "sfx_correction_tape";

    private const string Sfx08 = "sfx_door_handle_rattle";

    private const string Sfx09 = "sfx_door_creak_peek";

    private const string Sfx10 = "sfx_lock_drawer_click";

    private const string Sfx11 = "sfx_stamp_seal";

    private const string Sfx12 = "sfx_paper_flip_card";

    private const string Sfx13 = "sfx_calculator_beeps";

    private const string Sfx14 = "sfx_fridge_magnet_snap";

    private const string Sfx15 = "sfx_lamp_switch_buzz";

    private const string Sfx16 = "sfx_school_bell_distant";

    private const string Sfx17 = "sfx_chalk_snap";

    private const string Sfx18 = "sfx_chair_scrape";

    private const string Sfx19 = "sfx_deep_breath_relief";

    private const string Sfx20 = "sfx_printer_dotmatrix";

    private const string Sfx21 = "sfx_phone_vibrate_table";

    private const string Sfx22 = "sfx_envelope_tear";

    private const string Sfx23 = "sfx_page_tear_notebook";

    private const string Sfx24 = "sfx_camera_shutter_memory";

    /// <summary>全部 24 条，按 SFX-01 → SFX-24 排列。</summary>
    public static readonly IReadOnlyList<string> All =
    [
        Sfx01, Sfx02, Sfx03, Sfx04, Sfx05, Sfx06,
        Sfx07, Sfx08, Sfx09, Sfx10, Sfx11, Sfx12,
        Sfx13, Sfx14, Sfx15, Sfx16, Sfx17, Sfx18,
        Sfx19, Sfx20, Sfx21, Sfx22, Sfx23, Sfx24,
    ];

    /// <summary>资源路径。</summary>
    public static string ResourcePath(string id) => $"res://assets/audio/sfx/{id}.ogg";
}
