using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace GitFighter.Stage.Tests;

/// <summary>
/// The settings menu's start and stop endpoints, in memory. The match script is a stand-in that
/// writes game_on, records its arguments and waits with a child process (like the players), so
/// the tests can see what was passed and that Stop ends the whole tree. Linux only: it needs bash.
/// </summary>
public sealed class ControlTests : IDisposable
{
    private const string Origin = "http://localhost";
    private readonly TempDir _dir = new();
    private readonly string _outbox;
    private readonly List<WebApplicationFactory<Program>> _factories = [];

    public ControlTests()
    {
        _outbox = _dir.Sub("outbox");
        _dir.Sub("outbox", "runs");
    }

    public void Dispose()
    {
        foreach (var f in _factories)
        {
            f.Dispose();
        }
        _dir.Dispose();
    }

    private string Script(string body)
    {
        var p = Path.Combine(_dir.Path, "match-" + Guid.NewGuid().ToString("N")[..6] + ".sh");
        File.WriteAllText(p, "#!/usr/bin/env bash\n" + body);
        return p;
    }

    /// <summary>Writes game_on, its arguments and GAP to args.txt, starts a child and waits.</summary>
    private string GoodScript() => Script(
        "mkdir -p \"$OUTBOX/runs/$G\"\n" +
        "echo \"$1 $GAP $2 $3\" > \"$OUTBOX/args.txt\"\n" +
        "printf '{\"v\":1,\"t\":\"2026-12-07T00:00:00.000Z\",\"type\":\"game_on\",\"game\":\"%s\",\"mode\":\"rally\",\"target\":%s,\"left\":\"zip\",\"right\":\"bolt\"}\\n' \"$G\" \"$1\" >> \"$OUTBOX/runs/$G/events.jsonl\"\n" +
        "printf '{\"v\":1,\"t\":\"2026-12-07T00:00:01.000Z\",\"type\":\"point\",\"point\":1,\"winner\":\"zip\",\"reason\":\"x\",\"scores\":{\"left\":1,\"right\":0}}\\n' >> \"$OUTBOX/runs/$G/events.jsonl\"\n" +
        "sleep 60 & echo $! > \"$OUTBOX/child.pid\"\n" +
        "wait\n");

    private HttpClient Client(string? script = null, bool lan = false, bool isLinux = true, Func<DateTime>? now = null)
    {
        script ??= GoodScript();
        var f = new WebApplicationFactory<Program>().WithWebHostBuilder(b => b
            .UseSetting("outbox", _outbox)
            .UseSetting("config", Path.Combine(_dir.Path, "no-such-config.json"))
            .UseSetting("lan", lan ? "true" : "false")
            .UseSetting("pollMs", "50")
            .ConfigureTestServices(s =>
            {
                s.AddSingleton(sp => new MatchRunner(
                    sp.GetRequiredService<StageOptions>(), sp.GetRequiredService<MatchState>(),
                    sp.GetRequiredService<ILogger<MatchRunner>>(), script, isLinux, now: now));
                s.AddSingleton<IStartupFilter, PeerFilter>();
            }));
        _factories.Add(f);
        return f.CreateClient();
    }

    /// <summary>
    /// The in-memory server has no socket, so no peer address: this test-only filter gives each
    /// request one, loopback unless the X-Test-Peer header names another.
    /// </summary>
    private sealed class PeerFilter : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
        {
            app.Use((ctx, go) =>
            {
                var peer = ctx.Request.Headers["X-Test-Peer"].ToString();
                ctx.Connection.RemoteIpAddress = peer.Length > 0 ? IPAddress.Parse(peer) : IPAddress.Loopback;
                return go(ctx);
            });
            next(app);
        };
    }

    private static HttpRequestMessage Post(string path, string? json, string? origin = Origin, string contentType = "application/json")
    {
        var m = new HttpRequestMessage(HttpMethod.Post, path);
        if (json is not null)
        {
            m.Content = new StringContent(json, Encoding.UTF8, contentType);
        }
        if (origin is not null)
        {
            m.Headers.Add("Origin", origin);
        }
        return m;
    }

    private static async Task<(HttpStatusCode Code, JsonElement Body)> Send(HttpClient http, HttpRequestMessage m)
    {
        using var res = await http.SendAsync(m);
        var body = await res.Content.ReadFromJsonAsync<JsonElement>();
        return (res.StatusCode, body);
    }

    private static bool Alive(int pid) => Directory.Exists($"/proc/{pid}") && !File.ReadAllText($"/proc/{pid}/stat").Contains(") Z ", StringComparison.Ordinal);

    private static async Task<bool> Eventually(Func<bool> check, int ms = 5000)
    {
        for (var waited = 0; waited < ms; waited += 50)
        {
            if (check())
            {
                return true;
            }
            await Task.Delay(50);
        }
        return check();
    }

    [Fact]
    public async Task AGoodChoiceStartsTheMatchAndStopEndsItWithItsPlayers()
    {
        if (!OperatingSystem.IsLinux())
        {
            return;
        }
        using var http = Client();
        var (code, body) = await Send(http, Post("/api/control/start", "{\"firstTo\":5,\"pace\":\"fast\"}"));
        Assert.Equal(HttpStatusCode.OK, code);
        var state = body.GetProperty("state");
        Assert.True(state.GetProperty("running").GetBoolean());
        Assert.Equal(5, state.GetProperty("firstTo").GetInt32());
        var game = state.GetProperty("game").GetString()!;
        Assert.StartsWith("GF-STAGE-", game, StringComparison.Ordinal);
        Assert.Equal("5 1 zip bolt", File.ReadAllText(Path.Combine(_outbox, "args.txt")).Trim());   // first to 5, fast = 1 s between points

        // The stage moves to the new match by itself.
        Assert.True(await Eventually(() => http.GetFromJsonAsync<JsonElement>("/api/match").Result.GetProperty("game").GetString() == game));

        Assert.True(await Eventually(() => File.Exists(Path.Combine(_outbox, "child.pid"))));
        var child = int.Parse(File.ReadAllText(Path.Combine(_outbox, "child.pid")).Trim(), System.Globalization.CultureInfo.InvariantCulture);
        Assert.True(Alive(child));

        (code, body) = await Send(http, Post("/api/control/stop", null));
        Assert.Equal(HttpStatusCode.OK, code);
        Assert.True(await Eventually(() => !Alive(child)), "the player (child) process outlived Stop");
        Assert.True(await Eventually(() => !http.GetFromJsonAsync<JsonElement>("/api/control").Result.GetProperty("running").GetBoolean()));

        // A stopped game still ends with final, keeping the score so far.
        var events = Path.Combine(_outbox, "runs", game, MatchState.FileName);
        Assert.True(await Eventually(() => File.ReadAllText(events).Contains("\"type\":\"final\"", StringComparison.Ordinal)));
        var last = JsonDocument.Parse(File.ReadLines(events).Last()).RootElement;
        Assert.True(last.GetProperty("stopped").GetBoolean());
        Assert.Equal(1, last.GetProperty("scores").GetProperty("left").GetInt32());

        (code, _) = await Send(http, Post("/api/control/stop", null));
        Assert.Equal(HttpStatusCode.Conflict, code);
    }

    [Theory]
    [InlineData("{\"firstTo\":4,\"pace\":\"normal\"}")]
    [InlineData("{\"firstTo\":21,\"pace\":\"fast\"}")]
    [InlineData("{\"firstTo\":5,\"pace\":\"turbo\"}")]
    [InlineData("{\"firstTo\":\"5\",\"pace\":\"normal\"}")]
    [InlineData("{\"firstTo\":5,\"pace\":\"normal; rm -rf ~\"}")]
    [InlineData("{\"firstTo\":5,\"pace\":\"normal\",\"script\":\"/bin/sh\"}")]
    [InlineData("{\"firstTo\":5}")]
    [InlineData("{\"firstTo\":5,\"pace\":\"normal\",\"left\":\"zip\"}")]
    [InlineData("{\"firstTo\":5,\"pace\":\"normal\",\"left\":\"zip\",\"right\":\"zip\"}")]
    [InlineData("{\"firstTo\":5,\"pace\":\"normal\",\"left\":\"zip\",\"right\":\"ryu\"}")]
    [InlineData("{\"firstTo\":5,\"pace\":\"normal\",\"left\":\"../zip\",\"right\":\"bolt\"}")]
    [InlineData("{\"firstTo\":5,\"pace\":\"normal\",\"left\":\"zip\",\"right\":\"bolt; rm -rf ~\"}")]
    [InlineData("{\"firstTo\":5,\"pace\":\"normal\",\"left\":\"zip\",\"right\":null}")]
    [InlineData("{\"firstTo\":5,\"firstTo\":5,\"pace\":\"normal\",\"pace\":\"normal\"}")]
    [InlineData("{\"firstTo\":5,\"pace\":\"normal\",\"left\":\"zip\",\"right\":\"bolt\",\"script\":\"x\"}")]
    [InlineData("[5,\"normal\"]")]
    [InlineData("not json")]
    public async Task ABadChoiceIsRefusedAndStartsNothing(string json)
    {
        using var http = Client();
        var (code, body) = await Send(http, Post("/api/control/start", json));
        Assert.Equal(HttpStatusCode.BadRequest, code);
        Assert.False(body.GetProperty("ok").GetBoolean());
        Assert.False(body.GetProperty("state").GetProperty("running").GetBoolean());
        Assert.False(File.Exists(Path.Combine(_outbox, "args.txt")));
    }

    [Theory]
    [InlineData("zip", "yoyo", "Zip (Codex) v Yoyo (Claude)")]
    [InlineData("yoyo", "bolt", "Yoyo (Claude) v Bolt (Grok)")]
    [InlineData("bolt", "zip", "Bolt (Grok) v Zip (Codex)")]
    [InlineData("michael", "ashley", "Michael v Ashley")]
    public async Task ThePickedFightersArePassedToTheMatch(string left, string right, string named)
    {
        if (!OperatingSystem.IsLinux())
        {
            return;
        }
        using var http = Client();
        var (code, body) = await Send(http, Post("/api/control/start", $"{{\"firstTo\":3,\"pace\":\"fast\",\"left\":\"{left}\",\"right\":\"{right}\"}}"));
        Assert.Equal(HttpStatusCode.OK, code);
        Assert.Contains(named, body.GetProperty("message").GetString(), StringComparison.Ordinal);
        Assert.Equal(left, body.GetProperty("state").GetProperty("left").GetString());
        Assert.Equal(right, body.GetProperty("state").GetProperty("right").GetString());
        Assert.Equal($"3 1 {left} {right}", File.ReadAllText(Path.Combine(_outbox, "args.txt")).Trim());
        await Send(http, Post("/api/control/stop", null));
    }

    [Fact]
    public async Task ThePageHasTheSettingsMenu()
    {
        using var http = Client();
        var page = await http.GetStringAsync("/");
        Assert.Contains("id=\"open-settings\"", page, StringComparison.Ordinal);
        Assert.Contains("<dialog id=\"settings\"", page, StringComparison.Ordinal);
        Assert.Contains("settings.js", page, StringComparison.Ordinal);
        var js = await http.GetStringAsync("/settings.js");
        Assert.Contains("/api/control/start", js, StringComparison.Ordinal);
    }

    [Fact]
    public async Task ChoicesMustBeSentAsJson()
    {
        using var http = Client();
        var (code, _) = await Send(http, Post("/api/control/start", "firstTo=5&pace=normal", contentType: "application/x-www-form-urlencoded"));
        Assert.Equal(HttpStatusCode.BadRequest, code);
    }

    [Fact]
    public async Task ASecondStartWhileOneIsRunningIsRefused()
    {
        if (!OperatingSystem.IsLinux())
        {
            return;
        }
        using var http = Client();
        var (code, _) = await Send(http, Post("/api/control/start", "{\"firstTo\":3,\"pace\":\"normal\"}"));
        Assert.Equal(HttpStatusCode.OK, code);
        Assert.Equal("3 3 zip bolt", File.ReadAllText(Path.Combine(_outbox, "args.txt")).Trim());
        var (again, body) = await Send(http, Post("/api/control/start", "{\"firstTo\":11,\"pace\":\"fast\"}"));
        Assert.Equal(HttpStatusCode.Conflict, again);
        Assert.Contains("already running", body.GetProperty("message").GetString(), StringComparison.Ordinal);
        Assert.Equal("3 3 zip bolt", File.ReadAllText(Path.Combine(_outbox, "args.txt")).Trim());
        await Send(http, Post("/api/control/stop", null));
    }

    [Theory]
    [InlineData("http://evil.example")]
    [InlineData("http://localhost:9999")]
    [InlineData("null")]
    [InlineData(null)]
    public async Task AForeignOrMissingOriginIsRefused(string? origin)
    {
        using var http = Client();
        var (code, body) = await Send(http, Post("/api/control/start", "{\"firstTo\":5,\"pace\":\"normal\"}", origin));
        Assert.Equal(HttpStatusCode.Forbidden, code);
        Assert.False(body.GetProperty("state").GetProperty("running").GetBoolean());
        (code, _) = await Send(http, Post("/api/control/stop", null, origin));
        Assert.Equal(HttpStatusCode.Forbidden, code);
        Assert.False(File.Exists(Path.Combine(_outbox, "args.txt")));
    }

    [Fact]
    public async Task AForeignHostIsRefused()
    {
        using var http = Client();
        var m = Post("/api/control/start", "{\"firstTo\":5,\"pace\":\"normal\"}", "http://rebound.example");
        m.Headers.Host = "rebound.example";
        var (code, _) = await Send(http, m);
        Assert.Equal(HttpStatusCode.Forbidden, code);
    }

    [Fact]
    public async Task WithLanOnMatchesCannotBeStartedAndTheMenuSaysWhy()
    {
        using var http = Client(lan: true);
        var status = await http.GetFromJsonAsync<JsonElement>("/api/control");
        Assert.False(status.GetProperty("available").GetBoolean());
        Assert.Contains("lan", status.GetProperty("reason").GetString(), StringComparison.Ordinal);
        var (code, _) = await Send(http, Post("/api/control/start", "{\"firstTo\":5,\"pace\":\"normal\"}"));
        Assert.Equal(HttpStatusCode.Forbidden, code);
        (code, _) = await Send(http, Post("/api/control/stop", null));
        Assert.Equal(HttpStatusCode.Forbidden, code);
        Assert.False(File.Exists(Path.Combine(_outbox, "args.txt")));
    }

    [Fact]
    public async Task OffLinuxTheMenuExplainsInsteadOfStarting()
    {
        using var http = Client(isLinux: false);
        var status = await http.GetFromJsonAsync<JsonElement>("/api/control");
        Assert.False(status.GetProperty("available").GetBoolean());
        Assert.Contains("Linux", status.GetProperty("reason").GetString(), StringComparison.Ordinal);
        var (code, _) = await Send(http, Post("/api/control/start", "{\"firstTo\":5,\"pace\":\"normal\"}"));
        Assert.Equal(HttpStatusCode.Forbidden, code);
    }

    [Fact]
    public async Task AMatchThatFailsToStartSaysWhy()
    {
        if (!OperatingSystem.IsLinux())
        {
            return;
        }
        using var http = Client(Script("echo 'python3: not found' >&2\nexit 3\n"));
        var (code, body) = await Send(http, Post("/api/control/start", "{\"firstTo\":5,\"pace\":\"normal\"}"));
        Assert.Equal(HttpStatusCode.InternalServerError, code);
        var msg = body.GetProperty("message").GetString();
        Assert.Contains("failed to start", msg, StringComparison.Ordinal);
        Assert.Contains("exit code 3", msg, StringComparison.Ordinal);
        Assert.Contains("python3: not found", msg, StringComparison.Ordinal);
        Assert.False(body.GetProperty("state").GetProperty("running").GetBoolean());

        // A failed start does not block the next one.
        (code, _) = await Send(http, Post("/api/control/start", "{\"firstTo\":5,\"pace\":\"normal\"}"));
        Assert.Equal(HttpStatusCode.InternalServerError, code);
    }

    [Fact]
    public async Task ShuttingTheServerDownEndsItsMatch()
    {
        if (!OperatingSystem.IsLinux())
        {
            return;
        }
        var http = Client();
        var (code, _) = await Send(http, Post("/api/control/start", "{\"firstTo\":5,\"pace\":\"normal\"}"));
        Assert.Equal(HttpStatusCode.OK, code);
        Assert.True(await Eventually(() => File.Exists(Path.Combine(_outbox, "child.pid"))));
        var child = int.Parse(File.ReadAllText(Path.Combine(_outbox, "child.pid")).Trim(), System.Globalization.CultureInfo.InvariantCulture);
        http.Dispose();
        await _factories[0].DisposeAsync();
        _factories.Clear();
        Assert.True(await Eventually(() => !Alive(child)), "the match outlived the server");
    }

    // ---- Fixes after review --------------------------------------------------------------

    [Theory]
    [InlineData("203.0.113.9")]
    [InlineData("192.168.1.50")]
    [InlineData("::ffff:10.0.0.7")]
    public async Task ARemotePeerIsRefusedEvenWithLocalhostHostAndOrigin(string peer)
    {
        using var http = Client();
        var m = Post("/api/control/start", "{\"firstTo\":5,\"pace\":\"normal\"}");
        m.Headers.Add("X-Test-Peer", peer);
        var (code, _) = await Send(http, m);
        Assert.Equal(HttpStatusCode.Forbidden, code);
        var stop = Post("/api/control/stop", null);
        stop.Headers.Add("X-Test-Peer", peer);
        (code, _) = await Send(http, stop);
        Assert.Equal(HttpStatusCode.Forbidden, code);
        Assert.False(File.Exists(Path.Combine(_outbox, "args.txt")));
    }

    [Fact]
    public async Task LeavingThePageWhileItStartsLetsTheMatchCarryOnAndStopStillWorks()
    {
        if (!OperatingSystem.IsLinux())
        {
            return;
        }
        // A slow start: the first event comes after a second; the browser leaves after 200 ms.
        using var http = Client(Script(
            "sleep 1\nmkdir -p \"$OUTBOX/runs/$G\"\n" +
            "printf '{\"v\":1,\"t\":\"2026-12-07T00:00:00.000Z\",\"type\":\"game_on\",\"game\":\"%s\",\"mode\":\"rally\",\"target\":5,\"left\":\"zip\",\"right\":\"bolt\"}\\n' \"$G\" >> \"$OUTBOX/runs/$G/events.jsonl\"\n" +
            "sleep 60 & echo $! > \"$OUTBOX/child.pid\"\nwait\n"));
        using (var cts = new CancellationTokenSource(200))
        {
            await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
                http.SendAsync(Post("/api/control/start", "{\"firstTo\":5,\"pace\":\"normal\"}"), cts.Token));
        }

        // The match still gets going, the stage follows it, and Stop ends it.
        Assert.True(await Eventually(() => File.Exists(Path.Combine(_outbox, "child.pid")), 8000));
        HttpStatusCode code = 0;
        Assert.True(await Eventually(() =>
        {
            code = Send(http, Post("/api/control/stop", null)).Result.Code;
            return code == HttpStatusCode.OK;
        }, 8000), $"Stop kept answering {code}");
        var child = int.Parse(File.ReadAllText(Path.Combine(_outbox, "child.pid")).Trim(), System.Globalization.CultureInfo.InvariantCulture);
        Assert.True(await Eventually(() => !Alive(child)));
        (code, _) = await Send(http, Post("/api/control/start", "{\"firstTo\":3,\"pace\":\"fast\"}"));
        Assert.Equal(HttpStatusCode.OK, code);
        await Send(http, Post("/api/control/stop", null));
    }

    [Fact]
    public async Task AQuickRestartGetsANewGameAndANewLog()
    {
        if (!OperatingSystem.IsLinux())
        {
            return;
        }
        var fixedClock = new DateTime(2026, 12, 7, 23, 30, 0, DateTimeKind.Local);   // both starts in the same second
        using var http = Client(now: () => fixedClock);
        var (code, body) = await Send(http, Post("/api/control/start", "{\"firstTo\":5,\"pace\":\"normal\"}"));
        Assert.Equal(HttpStatusCode.OK, code);
        var first = body.GetProperty("state").GetProperty("game").GetString();
        await Send(http, Post("/api/control/stop", null));
        Assert.True(await Eventually(() => !http.GetFromJsonAsync<JsonElement>("/api/control").Result.GetProperty("running").GetBoolean()));

        (code, body) = await Send(http, Post("/api/control/start", "{\"firstTo\":3,\"pace\":\"fast\"}"));
        Assert.Equal(HttpStatusCode.OK, code);
        var second = body.GetProperty("state").GetProperty("game").GetString()!;
        Assert.NotEqual(first, second);
        var lines = File.ReadAllLines(Path.Combine(_outbox, "runs", second, MatchState.FileName));
        Assert.Contains("\"type\":\"game_on\"", lines[0], StringComparison.Ordinal);
        Assert.DoesNotContain(lines, l => l.Contains("\"type\":\"final\"", StringComparison.Ordinal));
        await Send(http, Post("/api/control/stop", null));
    }

    [Fact]
    public async Task TheStageKeepsFollowingTheStartedMatchWhileAnotherGameWrites()
    {
        if (!OperatingSystem.IsLinux())
        {
            return;
        }
        using var http = Client();
        var (code, body) = await Send(http, Post("/api/control/start", "{\"firstTo\":5,\"pace\":\"normal\"}"));
        Assert.Equal(HttpStatusCode.OK, code);
        var ours = body.GetProperty("state").GetProperty("game").GetString();
        Assert.True(await Eventually(() => http.GetFromJsonAsync<JsonElement>("/api/match").Result.GetProperty("game").GetString() == ours));

        // Another referee writes to the same outbox for 2.5 s (the bridge rescans once a second).
        var other = Path.Combine(_dir.Sub("outbox", "runs", "OTHER-GAME"), MatchState.FileName);
        for (var i = 0; i < 25; i++)
        {
            TempDir.Append(other, "{\"v\":1,\"t\":\"2026-12-07T00:00:00.000Z\",\"type\":\"serve\",\"point\":1,\"to\":\"zip\"}\n");
            await Task.Delay(100);
            Assert.Equal(ours, (await http.GetFromJsonAsync<JsonElement>("/api/match")).GetProperty("game").GetString());
        }
        await Send(http, Post("/api/control/stop", null));
    }

    [Fact]
    public async Task AMatchThatEndsBeforeStartupFinishesIsNotLeftPinned()
    {
        if (!OperatingSystem.IsLinux())
        {
            return;
        }
        // The script writes game_on and exits at once, before the runner has pinned the game.
        using var http = Client(Script(
            "mkdir -p \"$OUTBOX/runs/$G\"\n" +
            "printf '{\"v\":1,\"t\":\"2026-12-07T00:00:00.000Z\",\"type\":\"game_on\",\"game\":\"%s\",\"mode\":\"rally\",\"target\":5,\"left\":\"zip\",\"right\":\"bolt\"}\\n' \"$G\" >> \"$OUTBOX/runs/$G/events.jsonl\"\n" +
            "exit 0\n"));
        await Send(http, Post("/api/control/start", "{\"firstTo\":5,\"pace\":\"normal\"}"));
        Assert.True(await Eventually(() => !http.GetFromJsonAsync<JsonElement>("/api/control").Result.GetProperty("running").GetBoolean()));

        // A later outside match must take the stage over.
        var other = Path.Combine(_dir.Sub("outbox", "runs", "LATER-GAME"), MatchState.FileName);
        var shown = await Eventually(() =>
        {
            TempDir.Append(other, "{\"v\":1,\"t\":\"2026-12-07T00:00:00.000Z\",\"type\":\"serve\",\"point\":1,\"to\":\"zip\"}\n");
            return http.GetFromJsonAsync<JsonElement>("/api/match").Result.GetProperty("game").GetString() == "LATER-GAME";
        }, 4000);
        Assert.True(shown, "the finished match stayed pinned");
    }
}
