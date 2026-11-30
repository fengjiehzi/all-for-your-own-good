using System.Diagnostics;
using AFYG.GameCore.Contracts;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace AFYG.Server;

/// <summary>按固定节拍推进所有房间的权威时钟（docs/01 §3：服务端掌控阶段时钟与状态锁定权）。</summary>
public sealed class RoomTicker(RoomRegistry registry, IOptions<RelayOptions> options, ILogger<RoomTicker> logger) : BackgroundService
{
    private readonly TimeSpan _tick = TimeSpan.FromMilliseconds(Math.Max(options.Value.TickMilliseconds, 50));

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(_tick);
        var last = Stopwatch.GetTimestamp();

        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken).ConfigureAwait(false))
            {
                var now = Stopwatch.GetTimestamp();
                var elapsed = Stopwatch.GetElapsedTime(last);
                last = now;

                foreach (var room in registry.Rooms)
                {
                    if (room.AutoAdvance)
                    {
                        room.Authority.Advance(elapsed);
                    }
                }
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            logger.LogInformation("中继服停止，权威时钟已冻结。");
        }
    }
}
