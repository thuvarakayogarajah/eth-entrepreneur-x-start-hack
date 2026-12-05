using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Time.Testing;

namespace VaccNav.Api.Tests;

/// <summary>Pairing rooms: the server only introduces phone and browser; keys decide who may do what.</summary>
public class PairingTests
{
    private static (PairingRooms Rooms, FakeTimeProvider Time) Make(int maxRooms = 50)
    {
        var time = new FakeTimeProvider(new DateTimeOffset(2026, 12, 6, 10, 0, 0, TimeSpan.Zero));
        return (new PairingRooms(new PairingOptions { RoomMinutes = 10, MaxRooms = maxRooms }, time), time);
    }

    [Fact]
    public void A_room_has_a_six_digit_code_and_separate_unguessable_keys()
    {
        var (rooms, _) = Make();
        var room = rooms.Create()!;
        Assert.Matches("^[0-9]{6}$", room.Code);
        Assert.NotEqual(room.HostKey, room.PhoneKey);
        Assert.True(room.Id.Length >= 20 && room.HostKey.Length >= 30 && room.PhoneKey.Length >= 30);
        Assert.Equal(PairRole.Host, PairingRooms.RoleOf(room, room.HostKey));
        Assert.Equal(PairRole.Phone, PairingRooms.RoleOf(room, room.PhoneKey));
        Assert.Equal(PairRole.None, PairingRooms.RoleOf(room, "guess"));
        Assert.Equal(PairRole.None, PairingRooms.RoleOf(room, null));
    }

    [Fact]
    public void Only_one_phone_can_join_and_the_host_is_told()
    {
        var (rooms, _) = Make();
        var room = rooms.Create()!;
        Assert.True(rooms.Join(room));
        Assert.False(rooms.Join(room));
        Assert.True(room.ToHost.Reader.TryRead(out var evt));
        Assert.Equal("joined", evt.Type);
    }

    [Fact]
    public void Signals_go_to_the_other_side_only()
    {
        var (rooms, _) = Make();
        var room = rooms.Create()!;
        var offer = JsonDocument.Parse("""{"type":"offer","sdp":"v=0"}""").RootElement;
        PairingRooms.Signal(room, PairRole.Host, offer);
        Assert.False(room.ToHost.Reader.TryRead(out _));
        Assert.True(room.ToPhone.Reader.TryRead(out var got));
        Assert.Equal("signal", got.Type);
        Assert.Equal("offer", got.Data!.Value.GetProperty("type").GetString());
    }

    [Fact]
    public void A_room_expires_and_both_sides_are_told()
    {
        var (rooms, time) = Make();
        var room = rooms.Create()!;
        time.Advance(TimeSpan.FromMinutes(10));
        Assert.Null(rooms.Find(room.Id));
        Assert.True(room.Closed.IsCancellationRequested);
        Assert.True(room.ToHost.Reader.TryRead(out var evt));
        Assert.Equal("expired", evt.Type);
        Assert.True(room.ToPhone.Reader.TryRead(out _));
    }

    [Fact]
    public void Closing_removes_the_room()
    {
        var (rooms, _) = Make();
        var room = rooms.Create()!;
        rooms.Close(room);
        Assert.Null(rooms.Find(room.Id));
        Assert.Equal(0, rooms.Count);
    }

    [Fact]
    public void The_number_of_open_rooms_is_limited()
    {
        var (rooms, _) = Make(maxRooms: 2);
        Assert.NotNull(rooms.Create());
        Assert.NotNull(rooms.Create());
        Assert.Null(rooms.Create());
    }

    [Theory]
    [InlineData("POST", "/api/pair/abc/join", true)]
    [InlineData("GET", "/api/pair/abc/events", true)]
    [InlineData("POST", "/api/pair/abc/signal", true)]
    [InlineData("DELETE", "/api/pair/abc", true)]
    [InlineData("GET", "/phone.html", true)]
    [InlineData("GET", "/assets/phone-123.js", true)]
    [InlineData("POST", "/api/pair", false)]
    [InlineData("POST", "/api/assess", false)]
    [InlineData("GET", "/", false)]
    [InlineData("GET", "/index.html", false)]
    public void The_phone_port_serves_only_what_the_phone_needs(string method, string path, bool allowed)
    {
        var http = new DefaultHttpContext();
        http.Request.Method = method;
        http.Request.Path = path;
        Assert.Equal(allowed, PairingEndpoints.PhoneAllowed(http.Request));
    }
}
