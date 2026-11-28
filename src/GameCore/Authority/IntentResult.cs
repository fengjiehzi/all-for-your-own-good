using System.Text.Json;
using System.Text.Json.Serialization;
using AFYG.GameCore.Contracts;

namespace AFYG.GameCore.Authority;

/// <summary>意图处理结果。</summary>
public readonly record struct IntentResult(bool IsAccepted, string? Reason = null)
{
    /// <summary>已受理。</summary>
    public static IntentResult Ok { get; } = new(IsAccepted: true);

    /// <summary>被拒绝，并给出原因。</summary>
    public static IntentResult Reject(string reason) => new(IsAccepted: false, Reason: reason);
}

/// <summary>
/// 阶段 3 对其余玩家广播的极简布尔锁定信号（docs/08 §2.1）。
/// 3 人局携带 <c>role</c> / <c>isLocked</c> / <c>playerId</c>；5 人局追加 <c>family</c>（"A"/"B"）以区分席位。
/// 绝不携带卡槽数量、AP 消耗或卡牌类别哈希。
/// </summary>
public sealed record SecretLockSignal(
    [property: JsonPropertyName("role")] Role Role,
    [property: JsonPropertyName("isLocked")] bool IsLocked,
    [property: JsonPropertyName("playerId")] int? PlayerId = null,
    [property: JsonPropertyName("family")] string? Family = null);

/// <summary>客户端与权威端之间的线协议选项。所有传输层必须共用同一套，保证抓包看到的字段名与策划样例一致。</summary>
public static class GameProtocol
{
    static GameProtocol()
    {
        Json = new JsonSerializerOptions {
            PropertyNamingPolicy = null,
            DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
            Converters = { new JsonStringEnumConverter() },
        };
    }

    /// <summary>枚举按成员名输出（如 <c>"R4"</c>、<c>"Aftermath"</c>、<c>"TRUST_P"</c>），null 字段物理不输出。</summary>
    public static JsonSerializerOptions Json { get; }
}
