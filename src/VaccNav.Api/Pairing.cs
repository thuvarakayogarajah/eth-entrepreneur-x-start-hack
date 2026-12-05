using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text.Json;
using System.Threading.Channels;

namespace VaccNav.Api;

/// <summary>Configuration section "Pairing".</summary>
public sealed class PairingOptions
{
    /// <summary>
    /// Address the phone uses to reach this server, e.g. http://192.168.1.20:8080 (the computer's address on the local
    /// network and the phone port). Null: taken from the request when the app is not opened as localhost; otherwise the
    /// pairing code cannot be scanned (the phone cannot reach "localhost") and the web app says so.
    /// </summary>
    public string? PublicBaseUrl { get; set; }
    /// <summary>A pairing room lives this long; the phone must connect within it.</summary>
    public int RoomMinutes { get; set; } = 10;
    /// <summary>Open rooms at the same time (one per counter; protects memory).</summary>
    public int MaxRooms { get; set; } = 50;
    /// <summary>
    /// Port that only serves what the phone needs (joining a room and the test page); 0: no separate port. The counter
    /// app itself stays on the local-only port.
    /// </summary>
    public int PhonePort { get; set; }
    /// <summary>
    /// STUN/TURN servers for the direct connection. Empty by default: phone and computer connect directly on the local
    /// network, nothing goes through an outside server.
    /// </summary>
    public string[] IceServers { get; set; } = [];
}

public enum PairRole { None, Host, Phone }

/// <summary>An event for one side of a room, sent to it as a server-sent event.</summary>
public sealed record PairEvent(string Type, JsonElement? Data = null);

/// <summary>
/// One pairing room (like a quiz game PIN): the web app (host) opens it and shows a QR code with the room id and the
/// phone key; the phone joins with that key. The server only passes the WebRTC connection set-up (offer, answer, network
/// candidates) between the two. The booklet itself goes over the direct, encrypted connection and never through here.
/// </summary>
public sealed class PairRoom
{
    public required string Id { get; init; }
    /// <summary>Shown on both screens, so the pharmacist sees the phone is connected to this counter.</summary>
    public required string Code { get; init; }
    public required string HostKey { get; init; }
    public required string PhoneKey { get; init; }
    public required DateTimeOffset ExpiresAt { get; init; }
    public bool Joined { get; set; }
    public Channel<PairEvent> ToHost { get; } = Channel.CreateBounded<PairEvent>(new BoundedChannelOptions(64) { FullMode = BoundedChannelFullMode.DropWrite });
    public Channel<PairEvent> ToPhone { get; } = Channel.CreateBounded<PairEvent>(new BoundedChannelOptions(64) { FullMode = BoundedChannelFullMode.DropWrite });
    /// <summary>Cancelled when the room closes or expires: ends both event streams.</summary>
    public CancellationTokenSource Closed { get; } = new();
    /// <summary>Closes the room when it expires, even if nobody asks for it any more.</summary>
    public ITimer? Expiry { get; set; }
}

/// <summary>Open pairing rooms, in memory only. Nothing about a room is written anywhere or logged.</summary>
public sealed class PairingRooms(PairingOptions options, TimeProvider time)
{
    public const int MaxSignalBytes = 64 * 1024;
    private readonly ConcurrentDictionary<string, PairRoom> _rooms = new();

    public int Count => _rooms.Count;

    /// <summary>Opens a room; null when too many are open.</summary>
    public PairRoom? Create()
    {
        Sweep();
        if (_rooms.Count >= options.MaxRooms) return null;
        var room = new PairRoom
        {
            Id = Token(16),
            Code = RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("000000"),
            HostKey = Token(24),
            PhoneKey = Token(24),
            ExpiresAt = time.GetUtcNow().AddMinutes(options.RoomMinutes),
        };
        _rooms[room.Id] = room;
        room.Expiry = time.CreateTimer(_ => Close(room, "expired"), null, TimeSpan.FromMinutes(options.RoomMinutes), Timeout.InfiniteTimeSpan);
        return room;
    }

    public PairRoom? Find(string id)
    {
        Sweep();
        return _rooms.TryGetValue(id, out var room) ? room : null;
    }

    /// <summary>Which side a key belongs to (constant-time comparison).</summary>
    public static PairRole RoleOf(PairRoom room, string? key)
    {
        if (string.IsNullOrEmpty(key)) return PairRole.None;
        if (Same(key, room.HostKey)) return PairRole.Host;
        if (Same(key, room.PhoneKey)) return PairRole.Phone;
        return PairRole.None;
    }

    /// <summary>The phone joins; only one phone per room. Tells the host.</summary>
    public bool Join(PairRoom room)
    {
        lock (room)
        {
            if (room.Joined) return false;
            room.Joined = true;
        }
        room.ToHost.Writer.TryWrite(new PairEvent("joined"));
        return true;
    }

    /// <summary>Passes a connection set-up message to the other side.</summary>
    public static bool Signal(PairRoom room, PairRole from, JsonElement data)
    {
        var to = from == PairRole.Host ? room.ToPhone : room.ToHost;
        return to.Writer.TryWrite(new PairEvent("signal", data));
    }

    /// <summary>Closes the room for both sides (done, cancelled or expired).</summary>
    public void Close(PairRoom room, string reason = "closed")
    {
        if (!_rooms.TryRemove(room.Id, out _)) return;
        var evt = new PairEvent(reason);
        room.ToHost.Writer.TryWrite(evt);
        room.ToPhone.Writer.TryWrite(evt);
        room.ToHost.Writer.TryComplete();
        room.ToPhone.Writer.TryComplete();
        room.Closed.Cancel();
        room.Expiry?.Dispose();
    }

    private void Sweep()
    {
        var now = time.GetUtcNow();
        foreach (var room in _rooms.Values)
            if (room.ExpiresAt <= now) Close(room, "expired");
    }

    private static string Token(int bytes) =>
        Convert.ToBase64String(RandomNumberGenerator.GetBytes(bytes)).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    private static bool Same(string a, string b) =>
        CryptographicOperations.FixedTimeEquals(System.Text.Encoding.UTF8.GetBytes(a), System.Text.Encoding.UTF8.GetBytes(b));
}
