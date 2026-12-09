using System.Diagnostics;
using System.Text.Json;

namespace GitFighter.Stage.Tests;

/// <summary>transports/local/statduel.py: a head-to-head of numbers played as a duel.</summary>
public sealed class StatDuelTests : IDisposable
{
    private readonly TempDir _dir = new();

    public void Dispose() => _dir.Dispose();

    private static string RepoRoot()
    {
        for (var d = new DirectoryInfo(AppContext.BaseDirectory); d is not null; d = d.Parent)
        {
            if (File.Exists(Path.Combine(d.FullName, "transports", "local", "statduel.py")))
            {
                return d.FullName;
            }
        }
        throw new InvalidOperationException("repo root not found");
    }

    private static string? Python()
    {
        foreach (var name in OperatingSystem.IsWindows() ? new[] { "python", "python3" } : ["python3", "python"])
        {
            try
            {
                using var p = Process.Start(new ProcessStartInfo(name, "--version") { RedirectStandardOutput = true, RedirectStandardError = true });
                p!.WaitForExit(10_000);
                if (p.ExitCode == 0)
                {
                    return name;
                }
            }
            catch (System.ComponentModel.Win32Exception)
            {
            }
        }
        return null;
    }

    /// <summary>Runs the referee on a file; returns its exit code and the events it wrote.</summary>
    private (int Code, List<JsonElement> Events, string Err) Run(string file, string game, params string[] extra)
    {
        var python = Python() ?? throw new InvalidOperationException("python is needed for these tests");
        var psi = new ProcessStartInfo(python) { RedirectStandardOutput = true, RedirectStandardError = true };
        psi.ArgumentList.Add(Path.Combine(RepoRoot(), "transports", "local", "statduel.py"));
        psi.ArgumentList.Add(file);
        foreach (var a in new[] { "--outbox", _dir.Path, "--game", game, "--pace", "0" }.Concat(extra))
        {
            psi.ArgumentList.Add(a);
        }
        using var p = Process.Start(psi)!;
        var err = p.StandardError.ReadToEnd();
        p.StandardOutput.ReadToEnd();
        p.WaitForExit(30_000);
        var log = Path.Combine(_dir.Path, "runs", game, MatchState.FileName);
        var events = File.Exists(log) ? File.ReadLines(log).Select(l => JsonDocument.Parse(l).RootElement.Clone()).ToList() : [];
        return (p.ExitCode, events, err);
    }

    private string Write(string json)
    {
        var f = Path.Combine(_dir.Path, $"h2h-{Guid.NewGuid():N}.json");
        File.WriteAllText(f, json);
        return f;
    }

    private static string Fight(string rounds, string fighters = """[{"id":"left-one","name":"Left"},{"id":"right-one","name":"Right"}]""") =>
        $$"""{"entity_type":"brand","period":{"as_of":"2026-04-01"},"fighters":{{fighters}},"rounds":{{rounds}}}""";

    [Fact]
    public void TheDemoGoesToADecisionTheSameWayEveryTime()
    {
        var demo = Path.Combine(RepoRoot(), "demos", "stat-duel", "brand-a-v-brand-b.json");
        var (code, ev, err) = Run(demo, "DEMO-A");
        Assert.True(code == 0, err);
        Assert.Equal(["game_on", "round", "strike", "strike", "strike", "strike", "strike", "strike", "final"], ev.Select(e => e.GetProperty("type").GetString()!));
        var on = ev[0];
        Assert.Equal("duel", on.GetProperty("mode").GetString());
        Assert.True(on.GetProperty("stats").GetBoolean());
        Assert.Equal("Brand A", on.GetProperty("names").GetProperty("left").GetString());

        var strikes = ev.Where(e => e.GetProperty("type").GetString() == "strike").ToList();
        Assert.Equal(["block", "block", "hit", "skip", "hit", "hit"], strikes.Select(e => e.GetProperty("result").GetString()));
        Assert.Equal([0, 4, 9, 0, 8, 16], strikes.Select(e => e.GetProperty("damage").GetInt32()));
        Assert.True(strikes[5].GetProperty("critical").GetBoolean());                  // reach: a gap of 0.45
        Assert.False(strikes[4].GetProperty("critical").GetBoolean());                 // low confidence: never critical
        Assert.Equal(JsonValueKind.Null, strikes[3].GetProperty("metric").GetProperty("margin").ValueKind);   // missing: skipped, not 0

        var final = ev[^1];
        Assert.Equal("brand-a", final.GetProperty("winner").GetString());
        Assert.Equal("a decision on points", final.GetProperty("reason").GetString());
        Assert.Equal(91, final.GetProperty("hp").GetProperty("left").GetInt32());
        Assert.Equal(72, final.GetProperty("hp").GetProperty("right").GetInt32());

        // Same data, same fight: only the times differ.
        var (_, again, _) = Run(demo, "DEMO-B");
        static string Plain(JsonElement e) => string.Join(",", e.EnumerateObject().Where(p => p.Name is not ("t" or "game")).Select(p => p.ToString()));
        Assert.Equal(ev.Select(Plain), again.Select(Plain));
    }

    [Fact]
    public void AFighterFarAheadWinsByKnockout()
    {
        const string stat = """{"key":"k","a":{"raw":9,"norm":1},"b":{"raw":1,"norm":0}}""";
        var (code, ev, err) = Run(Write(Fight($"[{stat},{stat},{stat},{stat},{stat}]")), "KO");
        Assert.True(code == 0, err);
        Assert.Equal(3, ev.Count(e => e.GetProperty("type").GetString() == "strike"));   // 35 + 35 + 30: down on the third
        var ko = ev.Single(e => e.GetProperty("type").GetString() == "ko");
        Assert.Equal("left-one", ko.GetProperty("winner").GetString());
        Assert.Equal(0, ko.GetProperty("hp").GetProperty("right").GetInt32());
        Assert.StartsWith("K.O.", ev[^1].GetProperty("reason").GetString(), StringComparison.Ordinal);
    }

    [Fact]
    public void EvenStatsAreADraw()
    {
        const string even = """{"key":"k","a":{"norm":0.5},"b":{"norm":0.52}}""";
        var (code, ev, err) = Run(Write(Fight($"[{even},{even}]")), "DRAW");
        Assert.True(code == 0, err);
        var final = ev[^1];
        Assert.True(final.GetProperty("draw").GetBoolean());
        Assert.Equal(JsonValueKind.Null, final.GetProperty("winner").ValueKind);
    }

    [Theory]
    [InlineData("""{"fighters":[{"id":"a"}],"rounds":[{"key":"k","a":{"norm":1},"b":{"norm":0}}]}""")]                              // one fighter
    [InlineData("""{"fighters":["a","a"],"rounds":[{"key":"k","a":{"norm":1},"b":{"norm":0}}]}""")]                                   // the same twice
    [InlineData("""{"fighters":["../x","b"],"rounds":[{"key":"k","a":{"norm":1},"b":{"norm":0}}]}""")]                                // not a safe id
    [InlineData("""{"fighters":["a","b"],"rounds":[{"key":"k","a":{"norm":1.5},"b":{"norm":0}}]}""")]                                 // norm out of range
    [InlineData("""{"fighters":["a","b"],"rounds":[]}""")]                                                                            // nothing to fight over
    [InlineData("""{"fighters":[{"id":"a","color":"Pink"},"b"],"rounds":[{"key":"k","a":{"norm":1},"b":{"norm":0}}]}""")]             // unknown colour
    [InlineData("""{"fighters":["zip","b"],"rounds":[{"key":"k","a":{"norm":1},"b":{"norm":0}}]}""")]                                 // a roster player
    [InlineData("""{"fighters":["a\n","b"],"rounds":[{"key":"k","a":{"norm":1},"b":{"norm":0}}]}""")]                                // a newline in the id
    [InlineData("""{"fighters":["a","b"],"rounds":[{"key":"k","a":0,"b":{"norm":0}}]}""")]                                           // 0 is not a side
    [InlineData("""{"fighters":["a","b"],"rounds":[{"key":"k","a":{"raw":1e400,"norm":1},"b":{"norm":0}}]}""")]                      // a number too big
    public void BadFilesAreRefusedAndWriteNothing(string json)
    {
        var (code, ev, _) = Run(Write(json), "BAD");
        Assert.Equal(2, code);
        Assert.Empty(ev);
    }

    [Theory]
    [InlineData(0.58, 0.53, "block", 2)]   // a gap of exactly 0.05: chip damage, not even
    [InlineData(0.65, 0.50, "block", 5)]   // exactly 0.15: still blocked
    [InlineData(0.66, 0.50, "hit", 6)]     // over 0.15: a clean hit
    [InlineData(0.52, 0.50, "block", 0)]   // under 0.05: even
    public void GapsAtTheEdgesLandAsDocumented(double a, double b, string result, int damage)
    {
        var inv = System.Globalization.CultureInfo.InvariantCulture;
        var json = Fight("[{\"key\":\"k\",\"a\":{\"norm\":" + a.ToString(inv) + "},\"b\":{\"norm\":" + b.ToString(inv) + "}}]");
        var (code, ev, err) = Run(Write(json), "EDGE");
        Assert.True(code == 0, err);
        var strike = ev.Single(e => e.GetProperty("type").GetString() == "strike");
        Assert.Equal(result, strike.GetProperty("result").GetString());
        Assert.Equal(damage, strike.GetProperty("damage").GetInt32());
    }

    [Theory]
    [InlineData("11")]
    [InlineData("-1")]
    [InlineData("inf")]
    [InlineData("nan")]
    public void APaceOutsideZeroToTenIsRefused(string pace)
    {
        const string stat = """{"key":"k","a":{"norm":1},"b":{"norm":0}}""";
        var python = Python()!;
        var psi = new ProcessStartInfo(python) { RedirectStandardOutput = true, RedirectStandardError = true };
        foreach (var x in new[] { Path.Combine(RepoRoot(), "transports", "local", "statduel.py"), Write(Fight($"[{stat}]")), "--outbox", _dir.Path, "--game", "PACE", "--pace", pace })
        {
            psi.ArgumentList.Add(x);
        }
        using var p = Process.Start(psi)!;
        p.StandardOutput.ReadToEnd();
        p.StandardError.ReadToEnd();
        p.WaitForExit(30_000);
        Assert.Equal(2, p.ExitCode);
        Assert.False(Directory.Exists(Path.Combine(_dir.Path, "runs", "PACE")));
    }

    [Fact]
    public void TheLeaderboardLeavesStatDuelsOut()
    {
        const string stat = """{"key":"k","a":{"norm":1},"b":{"norm":0}}""";
        var (code, _, err) = Run(Write(Fight($"[{stat},{stat},{stat}]", """["left-one","right-one"]""")), "STAT-ZIP");
        Assert.True(code == 0, err);
        var board = Leaderboard.Load(Path.Combine(_dir.Path, "runs"), ["left-one", "right-one"]);
        Assert.All(board, s => Assert.Equal(0, s.Played));
    }
}
