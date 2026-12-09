using System.Net;
using System.Net.Http.Json;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace GitFighter.Stage.Tests;

/// <summary>
/// Browser play and the leaderboard, in memory: the lobby and its keys, the play port's gate,
/// and (Linux) a whole Michael v Ashley match played by two test pages over /play-hub, with the
/// real match script and referee.
/// </summary>
[Collection(PlayAlone.Name)]
public sealed class PlayTests : IDisposable
{
    private const string Origin = "http://localhost";
    private const int PlayPort = 5999;
    private readonly TempDir _dir = new();
    private readonly string _outbox;
    private readonly List<WebApplicationFactory<Program>> _factories = [];

    public PlayTests()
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

    private WebApplicationFactory<Program> Factory(bool playPort = true)
    {
        var f = new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
        {
            b.UseSetting("outbox", _outbox)
             .UseSetting("config", Path.Combine(_dir.Path, "no-such-config.json"))
             .UseSetting("pollMs", "50")
             .ConfigureTestServices(s => s.AddSingleton<IStartupFilter, ConnectionFilter>());
            if (playPort)
            {
                b.UseSetting("playPort", PlayPort.ToString(System.Globalization.CultureInfo.InvariantCulture));
            }
        });
        _factories.Add(f);
        return f;
    }

    /// <summary>The in-memory server has no socket: this gives each request a loopback peer (or the
    /// X-Test-Peer address) and the local port in X-Test-Port, before the play gate looks.</summary>
    private sealed class ConnectionFilter : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
        {
            app.Use((ctx, go) =>
            {
                var peer = ctx.Request.Headers["X-Test-Peer"].ToString();
                ctx.Connection.RemoteIpAddress = peer.Length > 0 ? IPAddress.Parse(peer) : IPAddress.Loopback;
                var port = ctx.Request.Headers["X-Test-Port"].ToString();
                ctx.Connection.LocalPort = port.Length > 0 ? int.Parse(port, System.Globalization.CultureInfo.InvariantCulture) : StageOptions.DefaultPort;
                return go(ctx);
            });
            next(app);
        };
    }

    private static async Task<(HttpStatusCode Code, JsonElement Body)> Post(HttpClient http, string path, string? json)
    {
        using var m = new HttpRequestMessage(HttpMethod.Post, path);
        if (json is not null)
        {
            m.Content = new StringContent(json, Encoding.UTF8, "application/json");
        }
        m.Headers.Add("Origin", Origin);
        using var res = await http.SendAsync(m);
        return (res.StatusCode, await res.Content.ReadFromJsonAsync<JsonElement>());
    }

    private const string BrowserMatch = "{\"firstTo\":3,\"pace\":\"fast\",\"left\":\"michael\",\"right\":\"ashley\",\"browser\":true}";

    private static async Task<(string Left, string Right)> Keys(HttpClient http)
    {
        var seats = await http.GetFromJsonAsync<JsonElement>("/api/control/seats");
        string Key(string side) => seats.GetProperty("seats").EnumerateArray().Single(s => s.GetProperty("side").GetString() == side)
            .GetProperty("local").GetString()!.Split("#k=")[1];
        return (Key("left"), Key("right"));
    }

    [Theory]
    [InlineData("{\"firstTo\":3,\"pace\":\"fast\",\"left\":\"zip\",\"right\":\"bolt\",\"browser\":true}")]
    [InlineData("{\"firstTo\":5,\"pace\":\"fast\",\"left\":\"michael\",\"right\":\"bolt\",\"browser\":true,\"mode\":\"duel\"}")]
    [InlineData("{\"firstTo\":2,\"pace\":\"fast\",\"left\":\"michael\",\"right\":\"bolt\",\"browser\":true,\"mode\":\"rally\"}")]
    [InlineData("{\"firstTo\":2,\"pace\":\"fast\",\"left\":\"michael\",\"right\":\"bolt\",\"browser\":true,\"mode\":\"boxing\"}")]
    [InlineData("{\"firstTo\":3,\"pace\":\"fast\",\"left\":\"michael\",\"right\":\"ashley\",\"browser\":\"yes\"}")]
    [InlineData("{\"firstTo\":3,\"pace\":\"fast\",\"left\":\"michael\",\"right\":\"ashley\",\"browser\":true,\"x\":1}")]
    [InlineData("{\"firstTo\":3,\"pace\":\"fast\",\"left\":\"michael\",\"browser\":true,\"x\":1}")]
    public async Task BrowserPlayNeedsAPersonAndValidChoices(string json)
    {
        using var http = Factory().CreateClient();
        var (code, body) = await Post(http, "/api/control/start", json);
        Assert.Equal(HttpStatusCode.BadRequest, code);
        Assert.False(body.GetProperty("state").GetProperty("waiting").GetBoolean());
    }

    [Fact]
    public async Task ABrowserMatchWaitsInALobbyWithKeyedLinksUntilCalledOff()
    {
        if (!OperatingSystem.IsLinux())
        {
            return;   // starting matches needs Linux
        }
        var f = Factory();
        using var http = f.CreateClient();
        var (code, body) = await Post(http, "/api/control/start", BrowserMatch);
        Assert.Equal(HttpStatusCode.OK, code);
        var state = body.GetProperty("state");
        Assert.True(state.GetProperty("waiting").GetBoolean());
        Assert.False(state.GetProperty("running").GetBoolean());
        Assert.Equal(2, state.GetProperty("lobby").GetProperty("seats").GetArrayLength());
        Assert.DoesNotContain("#k=", body.GetRawText(), StringComparison.Ordinal);   // no key in the status

        var seats = await http.GetFromJsonAsync<JsonElement>("/api/control/seats");
        var links = seats.GetProperty("seats").EnumerateArray().ToList();
        Assert.Equal(2, links.Count);
        Assert.All(links, l => Assert.StartsWith("http://localhost:5121/play.html#k=", l.GetProperty("local").GetString(), StringComparison.Ordinal));
        Assert.All(links, l => Assert.Contains($":{PlayPort}/play.html#k=", l.GetProperty("network").GetString() ?? $":{PlayPort}/play.html#k=", StringComparison.Ordinal));
        var (left, right) = await Keys(http);
        Assert.NotEqual(left, right);
        Assert.True(left.Length >= 32);

        // Only this computer's stage page gets the links.
        using (var foreign = new HttpRequestMessage(HttpMethod.Get, "/api/control/seats"))
        {
            foreign.Headers.Add("X-Test-Peer", "10.0.0.50");
            using var res = await http.SendAsync(foreign);
            Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
            Assert.DoesNotContain(left, await res.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        }

        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(20));
        await using var page = await HubClient.ConnectAsync(f, PlayRoom.HubRoute, cts.Token);
        var bad = await page.InvokeAsync("Join", cts.Token, "not-a-key");
        Assert.False(bad.GetProperty("ok").GetBoolean());
        var joined = await page.InvokeAsync("Join", cts.Token, right);
        Assert.True(joined.GetProperty("ok").GetBoolean());
        Assert.Equal("right", joined.GetProperty("seat").GetProperty("side").GetString());
        Assert.Equal("ashley", joined.GetProperty("seat").GetProperty("id").GetString());
        Assert.Equal("Michael", joined.GetProperty("other").GetProperty("name").GetString());

        // One ready is not enough.
        var ready = await page.InvokeAsync("Ready", cts.Token, right, true);
        Assert.True(ready.GetProperty("ok").GetBoolean());
        var status = await http.GetFromJsonAsync<JsonElement>("/api/control");
        Assert.True(status.GetProperty("waiting").GetBoolean());
        Assert.False(status.GetProperty("running").GetBoolean());

        // Calling it off ends the keys.
        (code, _) = await Post(http, "/api/control/stop", null);
        Assert.Equal(HttpStatusCode.OK, code);
        Assert.False((await http.GetFromJsonAsync<JsonElement>("/api/control")).GetProperty("waiting").GetBoolean());
        var after = await page.InvokeAsync("Hit", cts.Token, right);
        Assert.False(after.GetProperty("ok").GetBoolean());
    }

    [Theory]
    [InlineData("/hub")]
    [InlineData("/play-hub")]
    public async Task OtherWebsitesCannotOpenTheHubs(string route)
    {
        var f = Factory();
        var client = f.Server.CreateWebSocketClient();
        client.ConfigureRequest = r => r.Headers.Origin = "http://evil.example";
        await Assert.ThrowsAnyAsync<Exception>(() => client.ConnectAsync(new Uri(f.Server.BaseAddress, route.TrimStart('/')), CancellationToken.None));
        var same = f.Server.CreateWebSocketClient();
        same.ConfigureRequest = r => r.Headers.Origin = "http://localhost";
        using var ws = await same.ConnectAsync(new Uri(f.Server.BaseAddress, route.TrimStart('/')), CancellationToken.None);
        Assert.Equal(WebSocketState.Open, ws.State);
    }

    [Fact]
    public async Task StoppingARunningBrowserMatchClosesItsLobby()
    {
        if (!OperatingSystem.IsLinux())
        {
            return;
        }
        var f = Factory();
        using var http = f.CreateClient();
        await Post(http, "/api/control/start", BrowserMatch);
        var (left, right) = await Keys(http);
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(30));
        await using var a = await HubClient.ConnectAsync(f, PlayRoom.HubRoute, cts.Token);
        await using var b = await HubClient.ConnectAsync(f, PlayRoom.HubRoute, cts.Token);
        await a.InvokeAsync("Join", cts.Token, left);
        await b.InvokeAsync("Join", cts.Token, right);
        await a.InvokeAsync("Ready", cts.Token, left, true);
        await b.InvokeAsync("Ready", cts.Token, right, true);
        for (var i = 0; i < 100 && !(await http.GetFromJsonAsync<JsonElement>("/api/control")).GetProperty("running").GetBoolean(); i++)
        {
            await Task.Delay(100);
        }
        HttpStatusCode code = default;
        for (var i = 0; i < 50; i++)   // Stop answers 409 while the match is still starting
        {
            (code, _) = await Post(http, "/api/control/stop", null);
            if (code == HttpStatusCode.OK)
            {
                break;
            }
            await Task.Delay(100);
        }
        Assert.Equal(HttpStatusCode.OK, code);
        var closed = await a.NextAsync("closed", cts.Token);
        Assert.Contains("stopped", closed.GetString(), StringComparison.Ordinal);
        var after = await http.GetFromJsonAsync<JsonElement>("/api/control");
        Assert.False(after.GetProperty("waiting").GetBoolean());
        Assert.Equal(JsonValueKind.Null, after.GetProperty("lobby").ValueKind);
        Assert.False((await a.InvokeAsync("Ready", cts.Token, left, true)).GetProperty("ok").GetBoolean());   // the players cannot restart it
    }

    [Theory]
    [InlineData("GET", "/api/control")]
    [InlineData("GET", "/api/control/seats")]
    [InlineData("POST", "/api/control/start")]
    [InlineData("POST", "/api/control/stop")]
    [InlineData("GET", "/index.html")]
    [InlineData("GET", "/settings.js")]
    [InlineData("GET", "/api/games")]
    [InlineData("GET", "/api/health")]
    [InlineData("POST", "/play.html")]
    public async Task ThePlayPortLetsNothingElseThrough(string method, string path)
    {
        using var http = Factory().CreateClient();
        using var m = new HttpRequestMessage(new HttpMethod(method), path);
        m.Headers.Add("X-Test-Port", PlayPort.ToString(System.Globalization.CultureInfo.InvariantCulture));
        m.Headers.Add("Origin", Origin);
        if (method == "POST")
        {
            m.Content = new StringContent(BrowserMatch, Encoding.UTF8, "application/json");
        }
        using var res = await http.SendAsync(m);
        Assert.Equal(HttpStatusCode.NotFound, res.StatusCode);
        Assert.False((await http.GetFromJsonAsync<JsonElement>("/api/control")).GetProperty("waiting").GetBoolean());
    }

    [Theory]
    [InlineData("/play.html", "HIT!")]
    [InlineData("/play.js", "play-hub")]
    [InlineData("/signalr-lite.js", "invoke")]
    [InlineData("/api/leaderboard", "wins")]
    [InlineData("/api/players", "ashley")]
    public async Task ThePlayPortServesThePlayersPage(string path, string expect)
    {
        using var http = Factory().CreateClient();
        using var m = new HttpRequestMessage(HttpMethod.Get, path);
        m.Headers.Add("X-Test-Port", PlayPort.ToString(System.Globalization.CultureInfo.InvariantCulture));
        using var res = await http.SendAsync(m);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Contains(expect, await res.Content.ReadAsStringAsync(), StringComparison.Ordinal);
    }

    [Fact]
    public async Task WithoutAPlayPortTheStageWorksAsBefore()
    {
        using var http = Factory(playPort: false).CreateClient();
        Assert.Contains("SELECT YOUR FIGHTER", await http.GetStringAsync("/"), StringComparison.Ordinal);
        var seats = await http.GetFromJsonAsync<JsonElement>("/api/control/seats");
        Assert.True(seats.GetProperty("ok").GetBoolean());
        Assert.Equal(JsonValueKind.Null, seats.GetProperty("playPort").ValueKind);
        Assert.Equal(0, seats.GetProperty("seats").GetArrayLength());
    }

    [Fact]
    public void TheLeaderboardCountsFinishedMatchesOnly()
    {
        var runs = _dir.Sub("board", "runs");
        void Game(string name, string left, string right, string final)
        {
            var dir = Path.Combine(runs, name);
            Directory.CreateDirectory(dir);
            File.WriteAllText(Path.Combine(dir, MatchState.FileName),
                $"{{\"v\":1,\"t\":\"2026-12-08T10:00:00.000Z\",\"type\":\"game_on\",\"game\":\"{name}\",\"mode\":\"rally\",\"target\":5,\"left\":\"{left}\",\"right\":\"{right}\"}}\n" +
                "{\"v\":1,\"t\":\"2026-12-08T10:00:01.000Z\",\"type\":\"point\",\"point\":1,\"winner\":\"" + left + "\",\"scores\":{\"left\":1,\"right\":0}}\n" + final);
        }
        Game("A", "zip", "bolt", "{\"v\":1,\"t\":\"2026-12-08T10:01:00.000Z\",\"type\":\"final\",\"winner\":\"bolt\",\"stopped\":false,\"scores\":{\"left\":5,\"right\":7}}\n");
        Game("B", "zip", "bolt", "{\"v\":1,\"t\":\"2026-12-08T10:02:00.000Z\",\"type\":\"final\",\"winner\":\"zip\",\"stopped\":false,\"scores\":{\"left\":5,\"right\":3}}\n");
        Game("C", "bolt", "yoyo", "{\"v\":1,\"t\":\"2026-12-08T10:03:00.000Z\",\"type\":\"final\",\"winner\":\"bolt\",\"stopped\":false,\"scores\":{\"left\":5,\"right\":1}}\n");
        Game("D", "michael", "ashley", "{\"v\":1,\"t\":\"2026-12-08T10:04:00.000Z\",\"type\":\"final\",\"winner\":null,\"stopped\":true,\"reason\":\"x\",\"scores\":{\"left\":2,\"right\":2}}\n");
        Game("E", "michael", "ashley", "");                                                                          // still on
        Game("F", "michael", "ashley", "{\"v\":1,\"type\":\"final\",\"winner\":\"ryu\",\"stopped\":false,\"scores\":{\"left\":1,\"right\":5}}\n");   // not a seated fighter
        Game("G", "michael", "ashley", "{not json\n");

        var board = Leaderboard.Load(runs, MatchChoices.Fighters.Keys);
        Assert.Equal(["bolt", "zip", "yoyo", "ashley", "michael"], board.Select(s => s.Id));   // wins minus losses, then wins, then points; fighters with no games last
        var bolt = board[0];
        Assert.Equal((3, 2, 1, 7 + 3 + 5, 5 + 5 + 1), (bolt.Played, bolt.Wins, bolt.Losses, bolt.PointsFor, bolt.PointsAgainst));
        Assert.Equal(new DateTime(2026, 12, 8, 10, 3, 0, DateTimeKind.Utc), bolt.LastPlayed);
        Assert.Equal(0, board.Single(s => s.Id == "michael").Played);
        Assert.Empty(Leaderboard.Load(Path.Combine(_dir.Path, "nowhere"), []));
    }

    /// <summary>
    /// The whole thing: two test pages join Michael's and Ashley's seats and press READY; the real
    /// match script and referee play first to 3. Michael returns every ball; Ashley returns only
    /// the first ball of each point, so Michael wins 3-0. An early press is refused and locks out.
    /// </summary>
    [Fact]
    public async Task TwoBrowserPlayersPlayAWholeMatch()
    {
        if (!OperatingSystem.IsLinux())
        {
            return;
        }
        var f = Factory();
        using var http = f.CreateClient();
        var (code, _) = await Post(http, "/api/control/start", BrowserMatch);
        Assert.Equal(HttpStatusCode.OK, code);
        var (left, right) = await Keys(http);

        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(90));
        await using var michael = await HubClient.ConnectAsync(f, PlayRoom.HubRoute, cts.Token);
        await using var ashley = await HubClient.ConnectAsync(f, PlayRoom.HubRoute, cts.Token);
        Assert.True((await michael.InvokeAsync("Join", cts.Token, left)).GetProperty("ok").GetBoolean());
        Assert.True((await ashley.InvokeAsync("Join", cts.Token, right)).GetProperty("ok").GetBoolean());

        // Before the match, a press does nothing.
        Assert.Equal("idle", (await ashley.InvokeAsync("Hit", cts.Token, right)).GetProperty("result").GetString());

        await michael.InvokeAsync("Ready", cts.Token, left, true);
        await ashley.InvokeAsync("Ready", cts.Token, right, true);

        // Both ready: the match starts by itself.
        JsonElement status = default;
        for (var i = 0; i < 100; i++)
        {
            status = await http.GetFromJsonAsync<JsonElement>("/api/control");
            if (status.GetProperty("running").GetBoolean() && status.GetProperty("lobby").GetProperty("playing").GetBoolean())
            {
                break;   // the referee is on and the room is watching for balls
            }
            await Task.Delay(100);
        }
        Assert.True(status.GetProperty("running").GetBoolean());
        var game = status.GetProperty("game").GetString()!;

        // A press with no ball coming is early, and the next one straight after is locked out.
        Assert.Equal("early", (await ashley.InvokeAsync("Hit", cts.Token, right)).GetProperty("result").GetString());
        Assert.Equal("locked", (await ashley.InvokeAsync("Hit", cts.Token, right)).GetProperty("result").GetString());

        var played = new List<string>();
        async Task Play(HubClient page, string key, string who, Func<int, bool> returns)
        {
            while (!cts.IsCancellationRequested)
            {
                var ball = await page.NextAsync("incoming", cts.Token);
                Assert.True(ball.GetProperty("windowMs").GetInt32() >= 320);   // people's window floor
                if (!returns(ball.GetProperty("hit").GetInt32()))
                {
                    continue;
                }
                await Task.Delay(40, cts.Token);   // a quick person
                var r = await page.InvokeAsync("Hit", cts.Token, key);
                lock (played)
                {
                    played.Add($"{who}:{r.GetProperty("result").GetString()}");
                }
            }
        }
        var events = Path.Combine(_outbox, "runs", game, MatchState.FileName);
        bool Over() => File.Exists(events) && File.ReadAllText(events).Contains("\"type\":\"final\"", StringComparison.Ordinal);
        var players = new[]
        {
            Play(michael, left, "michael", _ => true),
            Play(ashley, right, "ashley", hit => hit <= 2),   // her first ball of a point is hit 1 or 2
        };
        while (!Over() && !cts.IsCancellationRequested)
        {
            await Task.Delay(200);
        }
        Assert.True(Over(), "the match did not finish");

        var final = JsonDocument.Parse(File.ReadLines(events).Last()).RootElement;
        Assert.Equal("final", final.GetProperty("type").GetString());
        Assert.Equal("michael", final.GetProperty("winner").GetString());
        Assert.Equal(3, final.GetProperty("scores").GetProperty("left").GetInt32());
        var lines = File.ReadLines(events).Select(l => JsonDocument.Parse(l).RootElement).ToList();
        Assert.Contains(lines, e => e.GetProperty("type").GetString() == "hit" && e.GetProperty("player").GetString() == "ashley");
        var firstHit = lines.First(e => e.GetProperty("type").GetString() == "hit");
        Assert.Equal(1500, firstHit.GetProperty("window_ms").GetInt32());
        lock (played)
        {
            Assert.All(played, p => Assert.EndsWith(":hit", p, StringComparison.Ordinal));
        }

        // The leaderboard has it, and the lobby stays open for a rematch with the same links.
        for (var i = 0; i < 50 && (await http.GetFromJsonAsync<JsonElement>("/api/control")).GetProperty("running").GetBoolean(); i++)
        {
            await Task.Delay(100);
        }
        var board = await http.GetFromJsonAsync<JsonElement>("/api/leaderboard");
        var m = board.EnumerateArray().Single(s => s.GetProperty("id").GetString() == "michael");
        Assert.Equal(1, m.GetProperty("wins").GetInt32());
        var after = await http.GetFromJsonAsync<JsonElement>("/api/control");
        Assert.True(after.GetProperty("waiting").GetBoolean());
        Assert.False(after.GetProperty("lobby").GetProperty("playing").GetBoolean());
        Assert.Equal((left, right), await Keys(http));
        await cts.CancelAsync();
        await Task.WhenAll(players.Select(p => p.ContinueWith(_ => { }, TaskScheduler.Default)));
    }

    [Fact]
    public async Task APersonFightsAnAgentInADuel()
    {
        if (!OperatingSystem.IsLinux())
        {
            return;
        }
        var f = Factory();
        using var http = f.CreateClient();
        var (code, body) = await Post(http, "/api/control/start",
            "{\"firstTo\":1,\"pace\":\"fast\",\"left\":\"michael\",\"right\":\"zip\",\"browser\":true,\"mode\":\"duel\"}");
        Assert.Equal(HttpStatusCode.OK, code);
        var agent = body.GetProperty("state").GetProperty("lobby").GetProperty("seats").EnumerateArray().Single(s => s.GetProperty("id").GetString() == "zip");
        Assert.True(agent.GetProperty("agent").GetBoolean());
        Assert.True(agent.GetProperty("ready").GetBoolean());   // an agent is always ready

        // Only the person gets a link.
        var links = (await http.GetFromJsonAsync<JsonElement>("/api/control/seats")).GetProperty("seats").EnumerateArray().ToList();
        Assert.Equal("michael", Assert.Single(links).GetProperty("id").GetString());
        var key = links[0].GetProperty("local").GetString()!.Split("#k=")[1];

        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(240));
        await using var michael = await HubClient.ConnectAsync(f, PlayRoom.HubRoute, cts.Token);
        Assert.True((await michael.InvokeAsync("Join", cts.Token, key)).GetProperty("ok").GetBoolean());
        await michael.InvokeAsync("Ready", cts.Token, key, true);   // that is enough: the match starts

        JsonElement status = default;
        for (var i = 0; i < 100; i++)
        {
            status = await http.GetFromJsonAsync<JsonElement>("/api/control");
            if (status.GetProperty("running").GetBoolean() && status.GetProperty("lobby").GetProperty("playing").GetBoolean())
            {
                break;
            }
            await Task.Delay(100);
        }
        Assert.Equal("duel", status.GetProperty("mode").GetString());
        var game = status.GetProperty("game").GetString()!;
        var events = Path.Combine(_outbox, "runs", game, MatchState.FileName);
        bool Over() => File.Exists(events) && File.ReadAllText(events).Contains("\"type\":\"final\"", StringComparison.Ordinal);

        var results = new List<string>();
        var quickMisses = 0;
        var notCounted = 0;
        var blocking = Task.Run(async () =>
        {
            while (!cts.IsCancellationRequested)
            {
                var strike = await michael.NextAsync("incoming", cts.Token);
                var took = System.Diagnostics.Stopwatch.StartNew();
                var delivery = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() - strike.GetProperty("at").GetInt64();
                Assert.True(strike.GetProperty("windowMs").GetInt32() >= 320);
                await Task.Delay(40, cts.Token);   // a quick person: blocks everything
                var r = await michael.InvokeAsync("Hit", cts.Token, key);
                var result = r.GetProperty("result").GetString()!;
                lock (results)
                {
                    results.Add($"{result}({strike.GetProperty("hit").GetInt32()}:{strike.GetProperty("leftMs").GetInt32()}/{strike.GetProperty("windowMs").GetInt32()}, delivered in {delivery} ms, pressed {took.ElapsedMilliseconds} ms later)");
                    // From the server sending it to the press reaching the server: under 150 ms is
                    // quick, and a quick press inside the window must count.
                    if (result != "hit" && delivery + took.ElapsedMilliseconds < 150)
                    {
                        quickMisses++;   // a quick press that did not count: unfair
                    }
                    if (result != "hit")
                    {
                        notCounted++;
                    }
                }
            }
        });
        while (!Over() && !cts.IsCancellationRequested)
        {
            await Task.Delay(200);
        }
        Assert.True(Over(), "the duel did not finish");
        var lines = File.ReadLines(events).Select(l => JsonDocument.Parse(l).RootElement).ToList();
        Assert.Equal("duel", lines[0].GetProperty("mode").GetString());
        var final = lines[^1];
        Assert.Equal("michael", final.GetProperty("winner").GetString());
        Assert.Equal(0, final.GetProperty("hp").GetProperty("right").GetInt32());
        Assert.Contains(lines, e => e.GetProperty("type").GetString() == "ko");
        // Michael never let a strike land; the agent answered at human speed, not in a few ms.
        var strikes = lines.Where(e => e.GetProperty("type").GetString() == "strike").ToList();
        var landed = strikes.Where(e => e.GetProperty("player").GetString() == "michael" && e.GetProperty("result").GetString() == "hit").ToList();
        string said;
        lock (results)
        {
            said = string.Join(",", results);
        }
        // Every quick press counts. A strike lands on Michael only when this machine was too busy to
        // press in time (then the referee is right to call it late): never more than those.
        Assert.True(quickMisses == 0 && landed.Count <= notCounted,
            $"strikes landed on michael: {string.Join(" | ", landed.Select(e => e.GetRawText()))}; presses: {said}");
        var zipTimes = strikes.Where(e => e.GetProperty("player").GetString() == "zip" && e.GetProperty("ms").ValueKind == JsonValueKind.Number)
            .Select(e => e.GetProperty("ms").GetInt32()).ToList();
        Assert.NotEmpty(zipTimes);
        Assert.True(zipTimes.Average() > 150, $"zip answered in {zipTimes.Average()} ms on average");
        await cts.CancelAsync();
        await blocking.ContinueWith(_ => { }, TaskScheduler.Default);
    }

    [Fact]
    public async Task AnAgentReturnsThePersonsBallsInABrowserRally()
    {
        if (!OperatingSystem.IsLinux())
        {
            return;
        }
        var f = Factory();
        using var http = f.CreateClient();
        var (code, _) = await Post(http, "/api/control/start",
            "{\"firstTo\":3,\"pace\":\"fast\",\"left\":\"michael\",\"right\":\"bolt\",\"browser\":true,\"mode\":\"rally\"}");
        Assert.Equal(HttpStatusCode.OK, code);
        var key = (await http.GetFromJsonAsync<JsonElement>("/api/control/seats")).GetProperty("seats")[0]
            .GetProperty("local").GetString()!.Split("#k=")[1];

        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(60));
        await using var michael = await HubClient.ConnectAsync(f, PlayRoom.HubRoute, cts.Token);
        Assert.True((await michael.InvokeAsync("Join", cts.Token, key)).GetProperty("ok").GetBoolean());
        await michael.InvokeAsync("Ready", cts.Token, key, true);
        var returning = Task.Run(async () =>
        {
            while (!cts.IsCancellationRequested)
            {
                await michael.NextAsync("incoming", cts.Token);
                await Task.Delay(40, cts.Token);
                await michael.InvokeAsync("Hit", cts.Token, key);
            }
        });

        // Bolt, at human speed, returns Michael's balls: the rally counts its replies.
        string? game = null;
        bool BoltHit() => game is not null && File.Exists(Path.Combine(_outbox, "runs", game, MatchState.FileName))
            && File.ReadLines(Path.Combine(_outbox, "runs", game, MatchState.FileName))
                .Any(l => l.Contains("\"type\":\"hit\"", StringComparison.Ordinal) && l.Contains("\"player\":\"bolt\"", StringComparison.Ordinal));
        while (!cts.IsCancellationRequested && !BoltHit())
        {
            game ??= (await http.GetFromJsonAsync<JsonElement>("/api/control")).GetProperty("game").GetString();
            await Task.Delay(200);
        }
        Assert.True(BoltHit(), "Bolt never returned a ball");
        var hits = File.ReadLines(Path.Combine(_outbox, "runs", game!, MatchState.FileName))
            .Select(l => JsonDocument.Parse(l).RootElement)
            .Where(e => e.GetProperty("type").GetString() == "hit" && e.GetProperty("player").GetString() == "bolt").ToList();
        Assert.All(hits, e => Assert.True(e.GetProperty("ms").GetInt32() > 100));   // human speed, not a few ms
        await Post(http, "/api/control/stop", null);
        await cts.CancelAsync();
        await returning.ContinueWith(_ => { }, TaskScheduler.Default);
    }

    /// <summary>A SignalR JSON-protocol client over a raw WebSocket, like wwwroot/signalr-lite.js.</summary>
    private sealed class HubClient : IAsyncDisposable
    {
        private const char Rs = '\u001e';
        private readonly WebSocket _ws;
        private readonly Dictionary<string, TaskCompletionSource<JsonElement>> _calls = [];
        private readonly Dictionary<string, System.Threading.Channels.Channel<JsonElement>> _messages = [];
        private readonly Lock _lock = new();
        private readonly Task _reader;
        private int _next;

        private HubClient(WebSocket ws)
        {
            _ws = ws;
            _reader = Task.Run(ReadAsync);
        }

        public static async Task<HubClient> ConnectAsync(WebApplicationFactory<Program> f, string route, CancellationToken ct)
        {
            var ws = await f.Server.CreateWebSocketClient().ConnectAsync(new Uri(f.Server.BaseAddress, route.TrimStart('/')), ct);
            await ws.SendAsync(Encoding.UTF8.GetBytes("{\"protocol\":\"json\",\"version\":1}" + Rs), WebSocketMessageType.Text, true, ct);
            return new HubClient(ws);
        }

        public async Task<JsonElement> InvokeAsync(string target, CancellationToken ct, params object[] args)
        {
            var tcs = new TaskCompletionSource<JsonElement>(TaskCreationOptions.RunContinuationsAsynchronously);
            string id;
            lock (_lock)
            {
                id = (++_next).ToString(System.Globalization.CultureInfo.InvariantCulture);
                _calls[id] = tcs;
            }
            var json = JsonSerializer.Serialize(new { type = 1, invocationId = id, target, arguments = args });
            await _ws.SendAsync(Encoding.UTF8.GetBytes(json + Rs), WebSocketMessageType.Text, true, ct);
            return await tcs.Task.WaitAsync(ct);
        }

        public Task<JsonElement> NextAsync(string target, CancellationToken ct) => Inbox(target).Reader.ReadAsync(ct).AsTask();

        private System.Threading.Channels.Channel<JsonElement> Inbox(string target)
        {
            lock (_lock)
            {
                if (!_messages.TryGetValue(target, out var c))
                {
                    _messages[target] = c = System.Threading.Channels.Channel.CreateUnbounded<JsonElement>();
                }
                return c;
            }
        }

        private async Task ReadAsync()
        {
            var pending = new StringBuilder();
            var buf = new byte[64 * 1024];
            try
            {
                while (_ws.State == WebSocketState.Open)
                {
                    var res = await _ws.ReceiveAsync(buf, CancellationToken.None);
                    if (res.MessageType == WebSocketMessageType.Close)
                    {
                        return;
                    }
                    pending.Append(Encoding.UTF8.GetString(buf, 0, res.Count));
                    var text = pending.ToString();
                    var last = text.LastIndexOf(Rs);
                    if (last < 0)
                    {
                        continue;
                    }
                    pending.Clear().Append(text[(last + 1)..]);
                    foreach (var rec in text[..last].Split(Rs).Where(r => r.Length > 0))
                    {
                        using var doc = JsonDocument.Parse(rec);
                        var r = doc.RootElement;
                        var type = r.TryGetProperty("type", out var t) ? t.GetInt32() : 0;
                        if (type == 1)
                        {
                            Inbox(r.GetProperty("target").GetString()!).Writer.TryWrite(r.GetProperty("arguments")[0].Clone());
                        }
                        else if (type == 3)
                        {
                            TaskCompletionSource<JsonElement>? tcs;
                            lock (_lock)
                            {
                                _calls.Remove(r.GetProperty("invocationId").GetString()!, out tcs);
                            }
                            if (r.TryGetProperty("error", out var e))
                            {
                                tcs?.TrySetException(new InvalidOperationException(e.GetString()));
                            }
                            else
                            {
                                tcs?.TrySetResult(r.GetProperty("result").Clone());
                            }
                        }
                    }
                }
            }
            catch (WebSocketException)
            {
            }
            catch (ObjectDisposedException)
            {
            }
        }

        public async ValueTask DisposeAsync()
        {
            try
            {
                await _ws.CloseAsync(WebSocketCloseStatus.NormalClosure, "", CancellationToken.None);
            }
            catch (WebSocketException)
            {
            }
            catch (InvalidOperationException)
            {
            }
            _ws.Dispose();
            await _reader.ConfigureAwait(false);
        }
    }
}

/// <summary>The play tests time real presses against the referee: run them on their own, not while
/// other tests load the machine, or a 40 ms press can take long enough to be called late.</summary>
[CollectionDefinition(Name, DisableParallelization = true)]
public sealed class PlayAlone
{
    public const string Name = "Play tests, alone";
}
