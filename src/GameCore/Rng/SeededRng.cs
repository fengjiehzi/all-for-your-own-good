namespace AFYG.GameCore.Rng;

/// <summary>权威端的唯一随机源。</summary>
public interface IGameRng
{
    /// <summary>[0, 1) 区间的双精度随机数。</summary>
    double NextDouble();

    /// <summary>[<paramref name="minValueInclusive"/>, <paramref name="maxValueExclusive"/>) 区间的整数。</summary>
    int Next(int minValueInclusive, int maxValueExclusive);
}

/// <summary>
/// 种子随机源。docs/08 §1.2 要求 MOD 波动与随机事件抽卡的随机种子全部收口在权威端：
/// 同一个种子与同一串意图必须复现同一局。
/// </summary>
public sealed class SeededRng : IGameRng
{
    private readonly Random _random;

    private SeededRng(int derivedSeed) => _random = new Random(derivedSeed);

    /// <summary>
    /// 由对局种子派生一条独立随机流。不同用途使用各自的 <paramref name="stream"/> 名称，
    /// 这样新增一种随机消耗不会打乱其他随机流的序列。
    /// </summary>
    public static SeededRng Create(int seed, string stream)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(stream);
        return new SeededRng(DeriveSeed(seed, stream));
    }

    /// <inheritdoc />
    public double NextDouble() => _random.NextDouble();

    /// <inheritdoc />
    public int Next(int minValueInclusive, int maxValueExclusive) => _random.Next(minValueInclusive, maxValueExclusive);

    private static int DeriveSeed(int seed, string stream)
    {
        // FNV-1a：跨进程、跨平台稳定，不能使用 HashCode（它每次进程启动都带随机盐）
        uint hash = 2166136261;
        foreach (var character in stream)
        {
            hash = (hash ^ character) * 16777619;
        }

        return unchecked((seed * 397) ^ (int)hash);
    }
}
