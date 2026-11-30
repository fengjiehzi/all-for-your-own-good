using System.Globalization;
using System.Text;
using System.Text.Json;
using AFYG.GameCore.Authority;
using AFYG.GameCore.Config;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Projection;
using AFYG.GameCore.State;

namespace AFYG.Sim;

/// <summary>
/// 命令行模拟对局（docs/08 §5.2 Month 1：「命令行下可跑通 14 节点完整对局；抓包/导出客户端 DTO 验证零真值泄露」）。
/// 骨架阶段各阶段处理器不做结算，本工具验证的是骨架管线本身：
/// R0 → R12 十二个回合 × 六个阶段能走完、每一步三方裁剪视图都通过零泄露审计、R13 入口把真相时间轴锁住。
/// 退出码：0 全部通过；1 发现泄露；2 参数错误。
/// </summary>
internal static class Program
{
    private static int Main(string[] args)
    {
        Console.OutputEncoding = Encoding.UTF8;

        if (!SimOptions.TryParse(args, out var options, out var error))
        {
            Console.Error.WriteLine(error);
            SimOptions.PrintUsage();
            return 2;
        }

        var setup = options.Mode == MatchMode.Extended5 ? MatchSetup.CreateExtended5(options.Seed) : MatchSetup.CreateStandard3(options.Seed);
        var authority = new GameAuthority(setup, GameConfig.LoadDefault());
        authority.Start();

        Console.WriteLine($"《都是为你好》命令行模拟 · 模式 {setup.Mode} · 种子 {setup.Seed} · 玩家 {authority.Players.Count} 名");

        // R0：三方点击「已阅」后进入 R1 第 1 阶段
        foreach (var player in authority.Players)
        {
            var accepted = authority.Submit(player, new Acknowledge());
            if (!accepted.IsAccepted)
            {
                Console.Error.WriteLine($"R0 就绪失败：{accepted.Reason}");
                return 1;
            }
        }

        var leaks = AuditViews(authority, options);
        var transitions = 0;

        while (authority.State.Node != NodeId.R13)
        {
            var (fromNode, fromPhase) = (authority.State.Node, authority.State.Phase);

            // 一次推进越过当前阶段截止，恰好结束一个阶段
            authority.Advance(TimeSpan.FromHours(1));
            transitions++;

            if (!options.Quiet)
            {
                Console.WriteLine($"  [{fromNode} · {DescribePhase(fromPhase)}] → [{authority.State.Node} · {DescribePhase(authority.State.Phase)}]");
            }

            leaks += AuditViews(authority, options);
        }

        Console.WriteLine();
        Console.WriteLine($"阶段流转 {transitions} 次，抵达 {authority.State.Node}（{(authority.State.EarlyCollapse ? "SAN = 0 提前熔断" : "正常完考")}）。");
        Console.WriteLine($"真相时间轴已记录 {authority.State.TruthTimeline.Count} 回合，当前{(authority.TryGetTruthTimeline() is null ? "保持锁定" : "已解锁")}。");

        // R13：成绩放榜 → 60s 志愿锁死（挂机走超时兜底）→ 结局判定 → 真相复盘 → 回响卡。
        authority.Advance(TimeSpan.FromHours(1));
        leaks += AuditViews(authority, options);
        var verdict = authority.State.Verdict;
        Console.WriteLine($"终章：{authority.State.EndingId} · {verdict?.EndingSpectrum} 级 · 高考 {verdict?.ScoreGaokao} 分 · 回响卡 {string.Join(" / ", authority.State.EchoCardIds)}");
        Console.WriteLine($"真相时间轴当前{(authority.TryGetTruthTimeline() is null ? "保持锁定" : "已解锁")}。");
        Console.WriteLine($"零泄露审计：{(leaks == 0 ? "通过" : $"发现 {leaks} 处泄露")}。");

        return leaks == 0 ? 0 : 1;
    }

    private static int AuditViews(IGameAuthority authority, SimOptions options)
    {
        var leaks = 0;
        foreach (var player in authority.Players)
        {
            var view = authority.ProjectFor(player);
            var found = ProjectionAudit.FindBlackboxLeaks(view);

            if (options.DumpViews)
            {
                Console.WriteLine($"  -- {player} {view.GetType().Name} --");
                Console.WriteLine("  " + JsonSerializer.Serialize(view, GameProtocol.Json));
            }

            if (found.Count > 0)
            {
                leaks += found.Count;
                Console.Error.WriteLine($"泄露：{player} 的视图含黑箱字段 {string.Join(", ", found.Select(static code => code.ToString()))}");
            }
        }

        return leaks;
    }

    private static string DescribePhase(TurnPhase? phase) => phase?.ToString() ?? "-";
}

/// <summary>命令行参数。</summary>
internal sealed record SimOptions
{
    private const string DefaultSeed = "20261127";

    public MatchMode Mode { get; init; } = MatchMode.Standard3;

    public int Seed { get; init; }

    public bool DumpViews { get; init; }

    public bool Quiet { get; init; }

    public static bool TryParse(string[] args, out SimOptions options, out string error)
    {
        options = new SimOptions();
        error = string.Empty;

        var seed = DefaultSeed;
        for (var index = 0; index < args.Length; index++)
        {
            switch (args[index])
            {
                case "--mode" when index + 1 < args.Length && args[index + 1] is "3" or "5":
                    options = options with { Mode = args[index + 1] == "5" ? MatchMode.Extended5 : MatchMode.Standard3 };
                    index++;
                    break;

                case "--seed" when index + 1 < args.Length:
                    seed = args[index + 1];
                    index++;
                    break;

                case "--views":
                    options = options with { DumpViews = true };
                    break;

                case "--quiet":
                    options = options with { Quiet = true };
                    break;

                case "-h":
                case "--help":
                    error = "help";
                    return false;

                default:
                    error = $"无法识别的参数：{args[index]}";
                    return false;
            }
        }

        if (!int.TryParse(seed, NumberStyles.Integer, CultureInfo.InvariantCulture, out var parsed))
        {
            error = $"--seed 需要是整数，收到：{seed}";
            return false;
        }

        options = options with { Seed = parsed };
        return true;
    }

    public static void PrintUsage()
    {
        Console.Error.WriteLine();
        Console.Error.WriteLine("用法：dotnet run --project src/GameSim -- [--mode 3|5] [--seed N] [--views] [--quiet]");
        Console.Error.WriteLine("  --mode    3 = 标准 3 人局（默认），5 = 双家庭扩展局（预留）");
        Console.Error.WriteLine("  --seed    对局随机种子，默认 " + DefaultSeed);
        Console.Error.WriteLine("  --views   每次阶段流转后打印三方裁剪视图 JSON");
        Console.Error.WriteLine("  --quiet   不打印逐次流转");
    }
}
