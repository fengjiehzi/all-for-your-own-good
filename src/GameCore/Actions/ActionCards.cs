using AFYG.GameCore.Contracts;

namespace AFYG.GameCore.Actions;

/// <summary>置牌方式。</summary>
public enum CardPlacement
{
    /// <summary>暗置：阶段 3 密封，阶段 4 统一翻牌。</summary>
    Hidden = 0,

    /// <summary>明置。</summary>
    Open = 1,
}

/// <summary>行动牌置入卡槽的一条记录（docs/02 §1.2、docs/05 §3）。</summary>
/// <param name="CardId">卡牌编号。</param>
/// <param name="Placement">置牌方式。</param>
/// <param name="ApCost">玩家申报的 AP 消耗。</param>
/// <param name="TutorTierK">补习档位（K）；仅 ACT-P03 使用。</param>
public sealed record ActionSlotEntry(string CardId, CardPlacement Placement, int ApCost, int? TutorTierK = null);

/// <summary>
/// 玩家在一回合内的暗置方案真值。阶段 3 结束前对其余玩家绝对不可见：
/// 对外只同步 <c>{ role, isLocked }</c>，不携带卡牌、AP 或资金信息（docs/08 §2.1）。
/// </summary>
public sealed record SecretPlan(PlayerId Player, IReadOnlyList<ActionSlotEntry> Entries, bool IsLocked);

/// <summary>翻牌结算优先级（docs/01 §4.1）：P1 最先，P4 最后。</summary>
public enum RevealPriority
{
    /// <summary>强控、突击与侦查类。</summary>
    P1 = 1,

    /// <summary>隐蔽、伪装与潜行类。</summary>
    P2 = 2,

    /// <summary>学业投入、补习与经济类。</summary>
    P3 = 3,

    /// <summary>修复、让步与情感托底类。</summary>
    P4 = 4,
}

/// <summary>核心冲突判定矩阵编号（docs/01 §4.2）。</summary>
public enum ConflictId
{
    /// <summary>突击查房 × 假装刷题。</summary>
    C_01 = 1,

    /// <summary>突击查房 × 真刷题冲刺。</summary>
    C_02 = 2,

    /// <summary>突击查房 × 偷偷写画/地下兴趣。</summary>
    C_03 = 3,

    /// <summary>突击查房 × 深夜偷睡/发呆放空。</summary>
    C_04 = 4,

    /// <summary>没收手机 × 上交旧机留备用机。</summary>
    C_05 = 5,

    /// <summary>没收手机 × 加密日记/物理断网专注。</summary>
    C_06 = 6,

    /// <summary>高价一对一补习班 × 消极抗拒/补课走神。</summary>
    C_07 = 7,

    /// <summary>家校私聊联合施压 × 门缝偷听/偷看家长微信。</summary>
    C_08 = 8,
}
