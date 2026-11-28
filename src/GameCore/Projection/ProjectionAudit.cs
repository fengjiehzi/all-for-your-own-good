using System.Text.Json;
using AFYG.GameCore.Authority;
using AFYG.GameCore.Contracts;

namespace AFYG.GameCore.Projection;

/// <summary>
/// 裁剪视图泄露审计（docs/08 §5.2 Month 1 验收项：「抓包/导出客户端 DTO 验证零真值泄露」，T-10 升级版）。
/// 把视图按线协议序列化后，以不区分大小写且去下划线规范化的词根 + 协议别名表逐字段审计：
/// 凡是对该阵营必须是完全黑箱的指标（含协议变体如 <c>FUND_K</c>/<c>fundK</c>/<c>sanExact</c>/<c>extP</c>）
/// 或跨阵营私密字段（如 <c>secretItems</c>/<c>secretDrawer</c>/<c>truthTimeline</c>），出现一个都算泄露。
/// 供单元测试、命令行模拟器自检与中继服调试端点共用。
/// </summary>
public static class ProjectionAudit
{
    /// <summary>
    /// 每个 <see cref="StatCode"/> 对应的规范化协议别名集合（去除下划线并大写后比对）。
    /// 注意：不纳入合法的模糊观察字段（如 <c>ACA_Range</c>、<c>ACA_FeelTag</c>），避免误报。
    /// </summary>
    private static readonly IReadOnlyDictionary<StatCode, string[]> _statAliases = new Dictionary<StatCode, string[]> {
        [StatCode.ACA] = ["ACA", "ACAEXACT"],
        [StatCode.RANK] = ["RANK", "RANKEXACT"],
        [StatCode.MOD] = ["MOD", "MODEXACT", "EXAMMOD"],
        [StatCode.SAN] = ["SAN", "SANEXACT", "CHILDSAN"],
        [StatCode.SELF] = ["SELF", "SELFEXACT", "CHILDSELF"],
        [StatCode.STA] = ["STA", "STAEXACT", "CHILDSTA"],
        [StatCode.TRUST_P] = ["TRUSTP", "TRUSTPEXACT"],
        [StatCode.TRUST_T] = ["TRUSTT", "TRUSTTEXACT"],
        [StatCode.TRAUMA] = ["TRAUMA", "TRAUMAEXACT", "TRAUMALEVEL"],
        [StatCode.FUND] = ["FUND", "FUNDK", "FUNDEXACT", "FAMILYFUND", "FAMILYFUNDK"],
        [StatCode.ANX_P] = ["ANXP", "ANXPEXACT"],
        [StatCode.EMP_P] = ["EMPP", "EMPPEXACT"],
        [StatCode.EXT_P] = ["EXTP", "EXTPEXACT", "EXTPDETAIL"],
        [StatCode.KPI_T] = ["KPIT", "KPITEXACT"],
        [StatCode.BURNOUT_T] = ["BURNOUTT", "BURNOUTTEXACT"],
        [StatCode.IDEAL_T] = ["IDEALT", "IDEALTEXACT"],
        [StatCode.ATTN_T] = ["ATTNT", "ATTNTEXACT"],
    };

    /// <summary>
    /// 除黑箱 <see cref="StatCode"/> 之外，各视角在常态视图中绝对禁止出现的私密真值字段（规范化大写词根）。
    /// </summary>
    private static readonly IReadOnlyDictionary<Role, HashSet<string>> _forbiddenPrivateKeys = new Dictionary<Role, HashSet<string>> {
        [Role.Parent] = new(StringComparer.Ordinal)
        {
            "SANEXACT",
            "STAEXACT",
            "TRUSTPEXACT",
            "TRUSTTEXACT",
            "SECRETITEMS",
            "SECRETDRAWER",
            "DIARYENTRIES",
            "TRUTHTIMELINE",
            "TRUTHTIMELINEHISTORY",
        },
        [Role.Child] = new(StringComparer.Ordinal)
        {
            "ANXPEXACT",
            "EMPPEXACT",
            "ATTNTEXACT",
            "WECHATPRIVATEMESSAGES",
            "TRACKBMESSAGES",
            "TRUTHTIMELINE",
            "TRUTHTIMELINEHISTORY",
        },
        [Role.Teacher] = new(StringComparer.Ordinal)
        {
            "SANEXACT",
            "STAEXACT",
            "TRUSTPEXACT",
            "TRUSTTEXACT",
            "ANXPEXACT",
            "EMPPEXACT",
            "SECRETITEMS",
            "SECRETDRAWER",
            "DIARYENTRIES",
            "TRUTHTIMELINE",
            "TRUTHTIMELINEHISTORY",
        },
    };

    /// <summary>返回视图中泄露出来的黑箱指标；空集合表示通过。</summary>
    public static IReadOnlyList<StatCode> FindBlackboxLeaks(ProjectedView view)
    {
        ArgumentNullException.ThrowIfNull(view);

        var viewerRole = RoleOf(view);
        string json = JsonSerializer.Serialize(view, GameProtocol.Json);
        return FindBlackboxLeaks(viewerRole, json);
    }

    /// <summary>对原始 JSON 报文执行黑箱指标变体审计（大小写不敏感 + 去下划线协议别名匹配）；空集合表示通过。</summary>
    public static IReadOnlyList<StatCode> FindBlackboxLeaks(Role viewerRole, string json)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(json);

        var normalizedNames = CollectNormalizedPropertyNames(json);
        return [.. VisionMatrix.BlackboxedFor(viewerRole).Where(stat => MatchesStatAlias(stat, normalizedNames))];
    }

    /// <summary>
    /// 全面泄露审计：同时检测黑箱指标变体（如 <c>FUND_K</c>/<c>extP</c>）与跨阵营私密真值字段
    /// （如家长/老师视角的 <c>sanExact</c>/<c>secretItems</c>/<c>secretDrawer</c>）。返回泄露的原始 JSON 字段名集合。
    /// </summary>
    public static IReadOnlyList<string> FindForbiddenFieldLeaks(ProjectedView view)
    {
        ArgumentNullException.ThrowIfNull(view);

        var viewerRole = RoleOf(view);
        string json = JsonSerializer.Serialize(view, GameProtocol.Json);
        return FindForbiddenFieldLeaks(viewerRole, json);
    }

    /// <summary>对原始 JSON 报文执行全面泄露审计，返回所有命中的原始字段名。</summary>
    public static IReadOnlyList<string> FindForbiddenFieldLeaks(Role viewerRole, string json)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(json);

        var rawNames = CollectRawPropertyNames(json);
        var forbiddenNormalized = new HashSet<string>(_forbiddenPrivateKeys[viewerRole], StringComparer.Ordinal);
        foreach (var stat in VisionMatrix.BlackboxedFor(viewerRole))
        {
            foreach (var alias in _statAliases[stat])
            {
                forbiddenNormalized.Add(alias);
            }
        }

        return [.. rawNames.Where(name => forbiddenNormalized.Contains(NormalizeKey(name)))];
    }

    private static Role RoleOf(ProjectedView view) => view switch {
        ParentView => Role.Parent,
        ChildView => Role.Child,
        _ => Role.Teacher,
    };

    private static bool MatchesStatAlias(StatCode stat, HashSet<string> normalizedNames) =>
        _statAliases[stat].Any(normalizedNames.Contains);

    private static HashSet<string> CollectNormalizedPropertyNames(string json)
    {
        var rawNames = CollectRawPropertyNames(json);
        var normalized = new HashSet<string>(StringComparer.Ordinal);
        foreach (var name in rawNames)
        {
            normalized.Add(NormalizeKey(name));
        }

        return normalized;
    }

    private static HashSet<string> CollectRawPropertyNames(string json)
    {
        var propertyNames = new HashSet<string>(StringComparer.Ordinal);
        using var document = JsonDocument.Parse(json);
        CollectPropertyNames(document.RootElement, propertyNames);
        return propertyNames;
    }

    private static string NormalizeKey(string propertyName)
    {
        Span<char> buffer = propertyName.Length <= 64 ? stackalloc char[propertyName.Length] : new char[propertyName.Length];
        var written = 0;
        foreach (var ch in propertyName)
        {
            if (ch is '_' or '-')
            {
                continue;
            }

            buffer[written++] = char.ToUpperInvariant(ch);
        }

        return new string(buffer[..written]);
    }

    private static void CollectPropertyNames(JsonElement element, ISet<string> names)
    {
        switch (element.ValueKind)
        {
            case JsonValueKind.Object:
                foreach (var property in element.EnumerateObject())
                {
                    names.Add(property.Name);
                    CollectPropertyNames(property.Value, names);
                }

                break;

            case JsonValueKind.Array:
                foreach (var item in element.EnumerateArray())
                {
                    CollectPropertyNames(item, names);
                }

                break;
        }
    }
}
