using System.Net.ServerSentEvents;
using System.Runtime.CompilerServices;
using System.Text.Json;
using Microsoft.AspNetCore.Http.HttpResults;

namespace VaccNav.Api;

/// <summary>
/// The web app opens a room. It puts room and phone key into the QR code (phone.html#r=..&amp;k=..), on PhoneBaseUrl when
/// one is configured (e.g. Docker: the phone port on the local network), else on the address the app was opened with.
/// </summary>
public sealed record PairCreated(string Room, string Code, string HostKey, string PhoneKey, string? PhoneBaseUrl,
    DateTimeOffset ExpiresAt, string[] IceServers);

/// <summary>The phone joined: the code to show (the same as on the counter screen) and the connection settings.</summary>
public sealed record PairJoined(string Code, DateTimeOffset ExpiresAt, string[] IceServers);

/// <summary>
/// Signalling for the phone hand-off (docs/phone-handoff.md). Only the WebRTC set-up passes through here; the booklet
/// goes over the direct connection between phone and browser.
/// </summary>
public static class PairingEndpoints
{
    public const string KeyHeader = "X-Pair-Key";

    public static RouteGroupBuilder MapPairingEndpoints(this RouteGroupBuilder api)
    {
        var group = api.MapGroup("/pair").WithTags("Pairing");

        group.MapPost("", Create).WithName("CreatePairRoom")
            .WithSummary("Open a pairing room (web app). The phone URL goes into the QR code.");
        group.MapPost("/{room}/join", Join).WithName("JoinPairRoom")
            .WithSummary("The phone joins with the key from the QR code (header X-Pair-Key).");
        group.MapGet("/{room}/events", Events).WithName("PairEvents")
            .WithSummary("Server-sent events for one side: joined, signal, closed, expired. ?key= the side's key.");
        group.MapPost("/{room}/signal", Signal).WithName("PairSignal")
            .WithSummary("Pass a WebRTC set-up message (offer, answer, candidate) to the other side.");
        group.MapDelete("/{room}", Close).WithName("ClosePairRoom")
            .WithSummary("Close the room (connected, cancelled or done).");
        return group;
    }

    private static Results<Ok<PairCreated>, ProblemHttpResult> Create(PairingRooms rooms, PairingOptions options)
    {
        if (rooms.Create() is not { } room)
            return TypedResults.Problem("Too many open pairing codes. Try again in a few minutes.", statusCode: 503, title: "too_many_rooms");
        var phoneBase = string.IsNullOrWhiteSpace(options.PublicBaseUrl) ? null : options.PublicBaseUrl.TrimEnd('/');
        return TypedResults.Ok(new PairCreated(room.Id, room.Code, room.HostKey, room.PhoneKey, phoneBase, room.ExpiresAt, options.IceServers));
    }

    private static Results<Ok<PairJoined>, NotFound, UnauthorizedHttpResult, Conflict> Join(
        string room, HttpRequest request, PairingRooms rooms, PairingOptions options)
    {
        if (rooms.Find(room) is not { } r) return TypedResults.NotFound();
        if (PairingRooms.RoleOf(r, request.Headers[KeyHeader]) != PairRole.Phone) return TypedResults.Unauthorized();
        if (!rooms.Join(r)) return TypedResults.Conflict();
        return TypedResults.Ok(new PairJoined(r.Code, r.ExpiresAt, options.IceServers));
    }

    private static Results<ServerSentEventsResult<string>, NotFound, UnauthorizedHttpResult> Events(
        string room, string? key, PairingRooms rooms, CancellationToken ct)
    {
        if (rooms.Find(room) is not { } r) return TypedResults.NotFound();
        var role = PairingRooms.RoleOf(r, key);
        if (role == PairRole.None) return TypedResults.Unauthorized();
        var channel = role == PairRole.Host ? r.ToHost : r.ToPhone;
        return TypedResults.ServerSentEvents(Stream(channel.Reader, r, ct));
    }

    private static async IAsyncEnumerable<SseItem<string>> Stream(
        System.Threading.Channels.ChannelReader<PairEvent> reader, PairRoom room, [EnumeratorCancellation] CancellationToken ct)
    {
        // A first event at once, so clients (and proxies) see the stream is open.
        yield return new SseItem<string>("{}", "open");
        using var both = CancellationTokenSource.CreateLinkedTokenSource(ct, room.Closed.Token);
        while (true)
        {
            PairEvent evt;
            try
            {
                if (!await reader.WaitToReadAsync(both.Token)) break;
                if (!reader.TryRead(out evt!)) continue;
            }
            catch (OperationCanceledException)
            {
                break;
            }
            var data = evt.Data is { } d ? d.GetRawText() : "{}";
            yield return new SseItem<string>(data, evt.Type);
            if (evt.Type is "closed" or "expired") break;
        }
        // Whatever is still queued when the room closes (e.g. the closing event itself).
        while (reader.TryRead(out var rest))
        {
            yield return new SseItem<string>(rest.Data is { } d ? d.GetRawText() : "{}", rest.Type);
        }
    }

    private static async Task<Results<Accepted, NotFound, UnauthorizedHttpResult, BadRequest<string>>> Signal(
        string room, HttpRequest request, PairingRooms rooms, CancellationToken ct)
    {
        if (rooms.Find(room) is not { } r) return TypedResults.NotFound();
        var role = PairingRooms.RoleOf(r, request.Headers[KeyHeader]);
        if (role == PairRole.None) return TypedResults.Unauthorized();
        if (request.ContentLength is > PairingRooms.MaxSignalBytes) return TypedResults.BadRequest("too_large");
        JsonElement data;
        try
        {
            using var doc = await JsonDocument.ParseAsync(request.Body, cancellationToken: ct);
            data = doc.RootElement.Clone();
        }
        catch (JsonException)
        {
            return TypedResults.BadRequest("not_json");
        }
        if (data.GetRawText().Length > PairingRooms.MaxSignalBytes) return TypedResults.BadRequest("too_large");
        PairingRooms.Signal(r, role, data);
        return TypedResults.Accepted((string?)null);
    }

    private static Results<NoContent, NotFound, UnauthorizedHttpResult> Close(string room, HttpRequest request, PairingRooms rooms)
    {
        if (rooms.Find(room) is not { } r) return TypedResults.NotFound();
        if (PairingRooms.RoleOf(r, request.Headers[KeyHeader]) == PairRole.None) return TypedResults.Unauthorized();
        rooms.Close(r);
        return TypedResults.NoContent();
    }

    /// <summary>
    /// On the phone port only what the phone needs is served: joining a room, its events and signals, and the test
    /// page with its scripts. Everything else (the counter app, opening rooms) stays on the local-only port.
    /// </summary>
    public static IApplicationBuilder UsePhonePortFilter(this IApplicationBuilder app, int phonePort)
    {
        if (phonePort <= 0) return app;
        return app.Use(async (http, next) =>
        {
            if (http.Connection.LocalPort == phonePort && !PhoneAllowed(http.Request))
            {
                http.Response.StatusCode = StatusCodes.Status404NotFound;
                return;
            }
            await next();
        });
    }

    public static bool PhoneAllowed(HttpRequest request)
    {
        var path = request.Path.Value ?? "";
        if (path.StartsWith("/api/pair/", StringComparison.Ordinal) && path.Count(c => c == '/') >= 4) return true;
        if (path.StartsWith("/api/pair/", StringComparison.Ordinal) && HttpMethods.IsDelete(request.Method)) return true;
        return path is "/phone.html" || path.StartsWith("/assets/", StringComparison.Ordinal)
            || path.StartsWith("/fonts/", StringComparison.Ordinal) || path is "/favicon.svg" or "/favicon.ico";
    }
}
