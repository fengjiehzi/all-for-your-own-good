namespace AFYG.GameCore.Contracts;

/// <summary>
/// 沟通轨道（docs/04 §3、docs/08 §4.3）。
/// <c>TrackA</c>/<c>TrackB</c>/<c>TrackC</c> 属标准 3 人局（5 人局仍保留 <c>TrackA</c> 高潮同屏与 <c>TrackC</c> 孩子个人暗箱）；
/// 其余四项为 5 人双家庭扩展模式新增。
/// </summary>
public enum Channel
{
    /// <summary>轨道 A：客厅餐桌 / 家长会公屏（公开博弈场；5 人局用于高潮节点三方同屏）。</summary>
    TrackA = 0,

    /// <summary>轨道 B：家校微信私聊（合谋、甩锅与隐秘托底）。仅标准 3 人局家长与老师。</summary>
    TrackB = 1,

    /// <summary>轨道 C：孩子暗箱层（加密日记、藏匿物与潜行侦查）。3 人局与 5 人局均仅孩子本人可用。</summary>
    TrackC = 2,

    /// <summary>轨道 A-Ext：五人班级微信家长群（家长 A、家长 B、老师；两名孩子均不可见）。</summary>
    TrackAExt = 3,

    /// <summary>轨道 B-Dual：家校双线私聊（家长 A ↔ 老师、家长 B ↔ 老师，完全独立隔离）。</summary>
    TrackBDual = 4,

    /// <summary>轨道 C-Peer：同桌传纸条 / 课间私聊（仅孩子 A ↔ 孩子 B）。</summary>
    TrackCPeer = 5,

    /// <summary>轨道 A-Home：独立家庭客厅公屏（5 人局常规回合家庭 A / 家庭 B 各自隔离的亲子公屏）。</summary>
    TrackAHome = 6,
}

/// <summary>轨道契约表。</summary>
public static class Channels
{
    private static readonly IReadOnlyDictionary<Channel, string> _names = new Dictionary<Channel, string> {
        [Channel.TrackA] = "客厅餐桌 / 家长会公屏",
        [Channel.TrackB] = "家校微信私聊",
        [Channel.TrackC] = "孩子暗箱层",
        [Channel.TrackAExt] = "五人班级微信家长群",
        [Channel.TrackBDual] = "家校双线私聊",
        [Channel.TrackCPeer] = "同桌传纸条 / 课间私聊",
        [Channel.TrackAHome] = "独立家庭客厅公屏",
    };

    /// <summary>标准 3 人局使用的三条轨道。</summary>
    public static IReadOnlyList<Channel> Standard { get; } = [Channel.TrackA, Channel.TrackB, Channel.TrackC];

    /// <summary>5 人双家庭扩展模式新增的四条隔离轨道。</summary>
    public static IReadOnlyList<Channel> Extended { get; } = [Channel.TrackAHome, Channel.TrackAExt, Channel.TrackBDual, Channel.TrackCPeer];

    /// <summary>轨道中文名。</summary>
    public static string GetChineseName(this Channel channel) => _names[channel];
}
