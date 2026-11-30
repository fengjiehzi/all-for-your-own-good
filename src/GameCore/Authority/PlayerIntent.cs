using System.Text.Json.Serialization;
using AFYG.GameCore.Actions;
using AFYG.GameCore.Contracts;

namespace AFYG.GameCore.Authority;

/// <summary>
/// 玩家意图基类。客户端只负责把它交给传输层，权威端鉴权校验之后才作用于状态
/// （docs/08 §1.2「加密 RPC 提交话术/行动 Intent」）。
/// 线协议用 <c>intent</c> 字段区分具体类型。
/// </summary>
[JsonPolymorphic(TypeDiscriminatorPropertyName = "intent")]
[JsonDerivedType(typeof(Acknowledge), "acknowledge")]
[JsonDerivedType(typeof(ChooseEventOption), "chooseEventOption")]
[JsonDerivedType(typeof(EndCommunication), "endCommunication")]
[JsonDerivedType(typeof(PlayScriptCard), "playScriptCard")]
[JsonDerivedType(typeof(LockActions), "lockActions")]
[JsonDerivedType(typeof(AnswerConfrontation), "answerConfrontation")]
[JsonDerivedType(typeof(SkipPlayback), "skipPlayback")]
[JsonDerivedType(typeof(DismissReport), "dismissReport")]
[JsonDerivedType(typeof(ProceedToNextNode), "proceedToNextNode")]
[JsonDerivedType(typeof(WriteDiary), "writeDiary")]
[JsonDerivedType(typeof(SubmitVolunteerOption), "submitVolunteerOption")]
[JsonDerivedType(typeof(ForceLockVolunteer), "forceLockVolunteer")]
[JsonDerivedType(typeof(EndorseVolunteer), "endorseVolunteer")]
public abstract record PlayerIntent
{
    private protected PlayerIntent()
    {
    }
}

/// <summary>阶段 1：点击「已阅」（未选分支时按默认保守/顺从选项处理）。</summary>
public sealed record Acknowledge() : PlayerIntent;

/// <summary>阶段 1：为某个事件提交 A/B 盲选。可分别提交固定事件与随机事件，最后用「已阅」结束阶段。</summary>
public sealed record ChooseEventOption(string EventId, string OptionId) : PlayerIntent;

/// <summary>阶段 2：点击「结束沟通，进入行动规划」。</summary>
public sealed record EndCommunication() : PlayerIntent;

/// <summary>阶段 2：打出话术卡或拼装结构化短语（<paramref name="PhraseParts"/> 形如 [参照对象] + [客观事实] + [预期要求]）。</summary>
public sealed record PlayScriptCard(string CardId, Channel Channel, IReadOnlyList<string> PhraseParts) : PlayerIntent;

/// <summary>阶段 3：锁定本回合行动方案（暗置）。</summary>
public sealed record LockActions(IReadOnlyList<ActionSlotEntry> Slots) : PlayerIntent;

/// <summary>阶段 4：冲突对质的 10 秒快速二选一。</summary>
public sealed record AnswerConfrontation(string OptionId) : PlayerIntent;

/// <summary>阶段 4–5：点击跳过演示（全员点击则加快节奏）。</summary>
public sealed record SkipPlayback() : PlayerIntent;

/// <summary>阶段 5：点击「收起成绩单」。</summary>
public sealed record DismissReport() : PlayerIntent;

/// <summary>阶段 6：点击「进入下一节点」。</summary>
public sealed record ProceedToNextNode() : PlayerIntent;

/// <summary>轨道 C：阶段 6 免费写下 1 条日记碎片，供 R13 真相揭晓复盘调用。</summary>
public sealed record WriteDiary(string EntryId) : PlayerIntent;

/// <summary>R13：孩子提交志愿倾向。<c>true</c> 为自主方向 Option_Self，<c>false</c> 为顺从/名校方向 Option_Obey。</summary>
public sealed record SubmitVolunteerOption(bool OptionSelf) : PlayerIntent;

/// <summary>R13：家长动用验证码「强制改密锁死志愿」。</summary>
public sealed record ForceLockVolunteer() : PlayerIntent;

/// <summary>R13：老师打出背书。<c>true</c> 为《尊重学生志向背书》，<c>false</c> 为《保学校升学率建议》。</summary>
public sealed record EndorseVolunteer(bool RespectStudent) : PlayerIntent;
