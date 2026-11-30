using System.Text.Json.Serialization;
using AFYG.GameCore.Authority;
using AFYG.GameCore.Contracts;
using AFYG.GameCore.Projection;
using AFYG.GameCore.State;
using Microsoft.AspNetCore.Mvc;

namespace AFYG.Server;

/// <summary>
/// 官方轻量中继服（docs/08 §1.2 Mode B）。骨架阶段提供房间创建、意图提交与裁剪视图读取。
/// 骨架阶段不做的事：匹配队列、信誉分排位、SteamID 校验、心跳与断线重连、房间持久化。
/// </summary>
public sealed class Program
{
    public static void Main(string[] args)
    {
        var builder = WebApplication.CreateBuilder(args);

        builder.Services.Configure<RelayOptions>(builder.Configuration.GetSection("Relay"));
        builder.Services.AddSingleton<RoomRegistry>();
        builder.Services.AddHostedService<RoomTicker>();

        // 请求体里的枚举按成员名输出，与线协议保持一致
        builder.Services.ConfigureHttpJsonOptions(json => json.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));

        var app = builder.Build();

        // 单机试玩版：wwwroot 下的静态页面 + 本机热座接口
        app.UseDefaultFiles();
        app.UseStaticFiles();
        app.MapSoloDemo();

        app.MapGet("/health", (RoomRegistry registry) => Results.Ok(new {
            status = "ok",
            gameCore = typeof(GameAuthority).Assembly.GetName().Version?.ToString(),
            rooms = registry.Rooms.Count,
        }));

        app.MapPost("/rooms", ([FromBody] CreateRoomRequest request, RoomRegistry registry) =>
        {
            var setup = request.Mode == (int)MatchMode.Extended5
                ? MatchSetup.CreateExtended5(request.Seed)
                : MatchSetup.CreateStandard3(request.Seed);

            var room = registry.Create(setup);
            return Results.Created($"/rooms/{room.Id}", RoomCreatedResponse.From(room));
        });

        // 公开信息，不含令牌，也不含任何真值
        app.MapGet("/rooms/{roomId:guid}", (Guid roomId, RoomRegistry registry) =>
        {
            if (registry.Find(roomId) is not { } room)
            {
                return Results.NotFound();
            }

            var state = room.Authority.State;
            return Results.Ok(new RoomInfoResponse(
                room.Id,
                state.Mode,
                state.Node,
                room.Authority.ProjectFor(room.Authority.Players[0]).Phase,
                [.. state.Players.Values.Select(player => new SeatInfoResponse(player.Id.Value, player.Role, player.Family.Value))]));
        });

        app.MapPost("/rooms/{roomId:guid}/intents", (Guid roomId, [FromBody] PlayerIntent intent, HttpRequest http, RoomRegistry registry) =>
        {
            if (registry.Find(roomId) is not { } room)
            {
                return Results.NotFound();
            }

            if (Authenticate(room, http, registry) is not { } player)
            {
                return Results.Unauthorized();
            }

            var result = room.Authority.Submit(player, intent);
            return Results.Ok(new IntentResponse(result.IsAccepted, result.Reason));
        });

        app.MapGet("/rooms/{roomId:guid}/view", (Guid roomId, HttpRequest http, RoomRegistry registry) =>
        {
            if (registry.Find(roomId) is not { } room)
            {
                return Results.NotFound();
            }

            if (Authenticate(room, http, registry) is not { } player)
            {
                return Results.Unauthorized();
            }

            return Results.Json(room.Authority.ProjectFor(player), GameProtocol.Json);
        });

        // R13_Epilogue_Review 且结局定型之前恒为 403。
        // 不用 Results.Forbid()：它依赖 IAuthenticationService，骨架服未注册认证服务会抛 500
        app.MapGet("/rooms/{roomId:guid}/truth", (Guid roomId, HttpRequest http, RoomRegistry registry) =>
        {
            if (registry.Find(roomId) is not { } room)
            {
                return Results.NotFound();
            }

            if (Authenticate(room, http, registry) is not { })
            {
                return Results.Unauthorized();
            }

            return room.Authority.TryGetTruthTimeline() is { } timeline ? Results.Json(timeline, GameProtocol.Json) : Results.StatusCode(StatusCodes.Status403Forbidden);
        });

        app.Run();
    }

    private static PlayerId? Authenticate(Room room, HttpRequest http, RoomRegistry registry)
    {
        var header = http.Headers.Authorization.ToString();
        const string prefix = "Bearer ";
        if (!header.StartsWith(prefix, StringComparison.Ordinal) || !Guid.TryParse(header.AsSpan(prefix.Length).Trim(), out var token))
        {
            return null;
        }

        return registry.Authenticate(room, token);
    }
}

/// <summary>创建房间请求。Mode：3 = 标准 3 人局，5 = 双家庭扩展局。</summary>
public sealed record CreateRoomRequest(int Mode, int Seed);

/// <summary>意图处理结果。</summary>
public sealed record IntentResponse(bool Accepted, string? Reason);

/// <summary>创建房间的响应。令牌只在这里下发一次，由房主私下分发给对应玩家。</summary>
public sealed record RoomCreatedResponse(Guid RoomId, MatchMode Mode, IReadOnlyList<SeatTokenResponse> Seats)
{
    public static RoomCreatedResponse From(Room room) => new(
        room.Id,
        room.Authority.State.Mode,
        [.. room.Authority.State.Players.Values.Select(player => new SeatTokenResponse(player.Id.Value, player.Role, player.Family.Value, room.SessionTokens[player.Id]))]);
}

/// <summary>一个席位及其会话令牌。</summary>
public sealed record SeatTokenResponse(int PlayerId, Role Role, int Family, Guid Token);

/// <summary>房间公开信息。</summary>
public sealed record RoomInfoResponse(Guid RoomId, MatchMode Mode, NodeId Node, string Phase, IReadOnlyList<SeatInfoResponse> Seats);

/// <summary>一个席位的公开信息。</summary>
public sealed record SeatInfoResponse(int PlayerId, Role Role, int Family);
