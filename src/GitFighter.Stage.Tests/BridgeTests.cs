using System.Net.Http.Json;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace GitFighter.Stage.Tests;

/// <summary>
/// The whole bridge in memory: a throwaway outbox, the hub spoken to over a raw WebSocket with
/// the SignalR JSON protocol (exactly what wwwroot/signalr-lite.js does), and the HTTP endpoints.
/// </summary>
public sealed class BridgeTests : IDisposable
{
    private const char RecordSeparator = '\u001e';
    private readonly TempDir _dir = new();
    private readonly WebApplicationFactory<Program> _factory;
    private readonly string _events;

    public BridgeTests()
    {
        var outbox = _dir.Sub("outbox");
        _events = Path.Combine(_dir.Sub("outbox", "runs", "HOME-NETWORK-GF-RALLY-TEST"), MatchState.FileName);
        TempDir.Append(_events,
            "{\"v\":1,\"t\":\"2026-11-30T18:00:00.000Z\",\"type\":\"game_on\",\"game\":\"HOME-NETWORK-GF-RALLY-TEST\",\"mode\":\"rally\",\"target\":3,\"left\":\"zip\",\"right\":\"yoyo\"}\n" +
            "{\"v\":1,\"t\":\"2026-11-30T18:00:01.000Z\",\"type\":\"serve\",\"point\":1,\"to\":\"zip\"}\n");
        _factory = new WebApplicationFactory<Program>().WithWebHostBuilder(b => b
            .UseSetting("outbox", outbox)
            .UseSetting("config", Path.Combine(_dir.Path, "no-such-config.json"))
            .UseSetting("pollMs", "50"));
    }

    public void Dispose()
    {
        _factory.Dispose();
        _dir.Dispose();
    }

    [Fact]
    public async Task ConnectingReplaysTheMatchThenPushesNewEvents()
    {
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(20));
        var client = _factory.Server.CreateWebSocketClient();
        using var ws = await client.ConnectAsync(new Uri(_factory.Server.BaseAddress, StageHub.Route.TrimStart('/')), cts.Token);
        var reader = new FrameReader(ws);
        await SendAsync(ws, "{\"protocol\":\"json\",\"version\":1}", cts.Token);

        // The feed may switch to the game a moment after we connect, so wait for a replay that has it.
        JsonElement replay;
        do
        {
            replay = await reader.NextInvocationAsync("replay", cts.Token);
        }
        while (replay.GetProperty("events").GetArrayLength() < 2);
        Assert.Equal("HOME-NETWORK-GF-RALLY-TEST", replay.GetProperty("game").GetString());
        var events = replay.GetProperty("events").EnumerateArray().ToList();
        Assert.Equal([1, 2], events.Select(e => e.GetProperty("seq").GetInt32()));
        Assert.Equal("game_on", events[0].GetProperty("data").GetProperty("type").GetString());
        var epoch = replay.GetProperty("epoch").GetInt32();

        TempDir.Append(_events, "{\"v\":1,\"t\":\"2026-11-30T18:00:01.040Z\",\"type\":\"hit\",\"point\":1,\"hit\":1,\"player\":\"zip\",\"ms\":40,\"window_ms\":300}\n");
        var ev = await reader.NextInvocationAsync("event", cts.Token);
        Assert.Equal(3, ev.GetProperty("seq").GetInt32());
        Assert.Equal(epoch, ev.GetProperty("epoch").GetInt32());
        Assert.Equal(40, ev.GetProperty("data").GetProperty("ms").GetInt32());
    }

    [Fact]
    public async Task EndpointsServeHealthPlayersGamesAndTheStage()
    {
        using var http = _factory.CreateClient();
        using var players = await http.GetFromJsonAsync<JsonDocument>("/api/players");
        var ids = players!.RootElement.EnumerateArray().Select(p => p.GetProperty("id").GetString()).ToList();
        Assert.Contains("zip", ids);
        Assert.DoesNotContain(players.RootElement.EnumerateArray(), p => p.TryGetProperty("cli", out _));

        using var games = await http.GetFromJsonAsync<JsonDocument>("/api/games");
        Assert.Equal("HOME-NETWORK-GF-RALLY-TEST", games!.RootElement[0].GetProperty("game").GetString());

        using var health = await http.GetFromJsonAsync<JsonDocument>("/api/health");
        Assert.True(health!.RootElement.GetProperty("ok").GetBoolean());

        var page = await http.GetStringAsync("/");
        Assert.Contains("Git Fighter", page, StringComparison.Ordinal);
        var js = await http.GetStringAsync("/stage.js");
        Assert.Contains("replay", js, StringComparison.Ordinal);
    }

    private static Task SendAsync(WebSocket ws, string json, CancellationToken ct) =>
        ws.SendAsync(Encoding.UTF8.GetBytes(json + RecordSeparator), WebSocketMessageType.Text, endOfMessage: true, ct);

    /// <summary>Splits incoming frames into SignalR records and returns invocations by target.</summary>
    private sealed class FrameReader(WebSocket ws)
    {
        private readonly Queue<string> _records = new();
        private readonly StringBuilder _pending = new();

        public async Task<JsonElement> NextInvocationAsync(string target, CancellationToken ct)
        {
            while (true)
            {
                while (_records.Count > 0)
                {
                    using var doc = JsonDocument.Parse(_records.Dequeue());
                    var r = doc.RootElement;
                    if (r.TryGetProperty("type", out var t) && t.GetInt32() == 1 && r.GetProperty("target").GetString() == target)
                    {
                        return r.GetProperty("arguments")[0].Clone();
                    }
                }
                var buf = new byte[64 * 1024];
                var res = await ws.ReceiveAsync(buf, ct);
                if (res.MessageType == WebSocketMessageType.Close)
                {
                    throw new InvalidOperationException("The hub closed the connection.");
                }
                _pending.Append(Encoding.UTF8.GetString(buf, 0, res.Count));
                var text = _pending.ToString();
                var last = text.LastIndexOf(RecordSeparator);
                if (last < 0)
                {
                    continue;
                }
                foreach (var rec in text[..last].Split(RecordSeparator))
                {
                    if (rec.Length > 0)
                    {
                        _records.Enqueue(rec);
                    }
                }
                _pending.Clear().Append(text[(last + 1)..]);
            }
        }
    }
}
