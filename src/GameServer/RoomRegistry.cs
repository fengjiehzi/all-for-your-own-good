using System.Collections.Concurrent;
using AFYG.GameCore.Authority;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.State;

namespace AFYG.Server;

/// <summary>中继服配置（配置节 Relay，可用环境变量 Relay__TickMilliseconds 覆盖）。</summary>
public sealed class RelayOptions
{
    /// <summary>权威时钟推进节拍（毫秒）。</summary>
    public int TickMilliseconds { get; set; } = 250;
}

/// <summary>一个对局房间：一名权威端 + 每个席位一枚会话令牌。</summary>
public sealed class Room
{
    public required Guid Id { get; init; }

    public required IGameAuthority Authority { get; init; }

    public required IReadOnlyDictionary<PlayerId, Guid> SessionTokens { get; init; }

    /// <summary>是否由 <see cref="RoomTicker"/> 自动推进权威时钟。单机试玩房关闭，由页面手动推进。</summary>
    public bool AutoAdvance { get; init; } = true;
}

/// <summary>
/// 房间登记表（docs/08 §1.2 Mode B：官方轻量房间权威服）。
/// 骨架阶段房间只存在于进程内存；跨进程持久化、匹配队列与信誉分排位尚未实现。
/// </summary>
public sealed class RoomRegistry
{
    private readonly ConcurrentDictionary<Guid, Room> _rooms = new();

    public IReadOnlyCollection<Room> Rooms => _rooms.Values.ToArray();

    public Room Create(MatchSetup setup, bool autoAdvance = true)
    {
        var authority = new GameAuthority(setup);
        authority.Start();

        var room = new Room {
            Id = Guid.NewGuid(),
            Authority = authority,
            SessionTokens = authority.Players.ToDictionary(player => player, _ => Guid.NewGuid()),
            AutoAdvance = autoAdvance,
        };

        _rooms[room.Id] = room;
        return room;
    }

    public Room? Find(Guid roomId) => _rooms.GetValueOrDefault(roomId);

    /// <summary>校验会话令牌并返回它对应的席位；令牌无效时返回 null。</summary>
    public PlayerId? Authenticate(Room room, Guid token)
    {
        foreach (var pair in room.SessionTokens)
        {
            if (pair.Value == token)
            {
                return pair.Key;
            }
        }

        return null;
    }

    public bool Revoke(Room room) => _rooms.TryRemove(room.Id, out _);
}
