namespace GitFighter.Stage.Tests;

public sealed class MatchStateTests : IDisposable
{
    private readonly TempDir _dir = new();

    public void Dispose() => _dir.Dispose();

    private string Runs => Path.Combine(_dir.Path, "runs");

    private string Game(string name, string text, DateTime? written = null)
    {
        var f = Path.Combine(_dir.Sub("runs", name), MatchState.FileName);
        TempDir.Append(f, text);
        if (written is { } w)
        {
            File.SetLastWriteTimeUtc(f, w);
        }
        return f;
    }

    [Fact]
    public void NoRunsFolderMeansNothingToFollow()
    {
        var s = new MatchState(Runs, null);
        var r = s.Poll(rescan: true);
        Assert.Null(r.Reset);
        Assert.Empty(r.Events);
        Assert.Null(MatchState.FindNewestGame(Runs));
    }

    [Fact]
    public void FollowsTheNewestGameAndReplaysItFromTheStart()
    {
        Game("OLD", "{\"v\":1,\"type\":\"game_on\"}\n", DateTime.UtcNow.AddMinutes(-10));
        Game("NEW", "{\"v\":1,\"type\":\"game_on\"}\n{\"v\":1,\"type\":\"serve\",\"point\":1}\n", DateTime.UtcNow);
        _dir.Sub("runs", "NO-EVENTS");
        var s = new MatchState(Runs, null);
        var r = s.Poll(rescan: true);
        Assert.NotNull(r.Reset);
        Assert.Equal("NEW", r.Reset!.Game);
        Assert.Equal([1, 2], r.Reset.Events.Select(e => e.Seq));
        Assert.Empty(r.Events);
    }

    [Fact]
    public void PushesNewLinesWithIncreasingSeq()
    {
        var f = Game("G1", "{\"v\":1,\"type\":\"game_on\"}\n");
        var s = new MatchState(Runs, null);
        var epoch = s.Poll(rescan: true).Reset!.Epoch;
        TempDir.Append(f, "{\"v\":1,\"type\":\"serve\",\"point\":1}\n{\"v\":1,\"type\":\"hit\",\"point\":1,\"hit\":1}\n");
        var r = s.Poll(rescan: false);
        Assert.Null(r.Reset);
        Assert.Equal([2, 3], r.Events.Select(e => e.Seq));
        Assert.All(r.Events, e => Assert.Equal(epoch, e.Epoch));
        Assert.Equal(3, s.Snapshot().Events.Count);
    }

    [Fact]
    public void SwitchesWhenANewerGameStarts()
    {
        Game("FIRST", "{\"v\":1,\"type\":\"game_on\"}\n{\"v\":1,\"type\":\"final\"}\n", DateTime.UtcNow.AddMinutes(-1));
        var s = new MatchState(Runs, null);
        var e1 = s.Poll(rescan: true).Reset!.Epoch;
        Game("SECOND", "{\"v\":1,\"type\":\"game_on\"}\n", DateTime.UtcNow.AddSeconds(5));
        Assert.Null(s.Poll(rescan: false).Reset); // only a rescan looks for another game
        var r = s.Poll(rescan: true);
        Assert.Equal("SECOND", r.Reset!.Game);
        Assert.True(r.Reset.Epoch > e1);
        Assert.Single(r.Reset.Events);
        Assert.Equal(1, r.Reset.Events[0].Seq);
    }

    [Fact]
    public void AChosenGameIsFollowedEvenWhenNewerOnesExist()
    {
        Game("CHOSEN", "{\"v\":1,\"type\":\"game_on\"}\n", DateTime.UtcNow.AddHours(-1));
        Game("NEWER", "{\"v\":1,\"type\":\"game_on\"}\n", DateTime.UtcNow);
        var s = new MatchState(Runs, "CHOSEN");
        Assert.Equal("CHOSEN", s.Poll(rescan: true).Reset!.Game);
        Assert.Null(s.Poll(rescan: true).Reset);
        Assert.Equal("CHOSEN", s.CurrentGame);
    }

    [Fact]
    public void AChosenGameThatHasNotStartedYetIsPickedUpWhenItDoes()
    {
        var s = new MatchState(Runs, "LATER");
        var first = s.Poll(rescan: true);
        Assert.Equal("LATER", first.Reset!.Game);
        Assert.Empty(first.Reset.Events);
        Game("LATER", "{\"v\":1,\"type\":\"game_on\"}\n");
        Assert.Single(s.Poll(rescan: false).Events);
    }

    [Fact]
    public void ListsGamesNewestFirst()
    {
        Game("A", "{}\n", DateTime.UtcNow.AddMinutes(-2));
        Game("B", "{}\n", DateTime.UtcNow);
        Assert.Equal(["B", "A"], MatchState.ListGames(Runs).Select(g => g.Game));
    }

    // ---- A started match is held until its final has been read ------------------------

    private const string Final = "{\"v\":1,\"type\":\"final\",\"winner\":null,\"stopped\":true}\n";

    private static List<string?> Types(PollResult r) =>
        [.. (r.Reset?.Events.Select(e => e.Data) ?? r.Events.Select(e => e.Data)).Select(d => d.GetProperty("type").GetString())];

    [Fact]
    public void AStoppedFinalIsDeliveredEvenWhenStopComesBeforeTheFirstPoll()
    {
        // --game OTHER is chosen; the stage starts OURS and it is stopped before the feed polls.
        Game("OTHER", "{\"v\":1,\"type\":\"game_on\"}\n");
        var ours = Game("OURS", "{\"v\":1,\"type\":\"game_on\"}\n");
        var s = new MatchState(Runs, "OTHER");
        s.Follow("OURS");
        TempDir.Append(ours, Final);
        s.Release("OURS");

        var r = s.Poll(rescan: true);
        Assert.Equal("OURS", r.Reset?.Game);
        Assert.Equal(["game_on", "final"], Types(r));

        // Read to the end, it lets go, but stays on screen: with a chosen game there is no
        // rescan, so GAME STOPPED is not wiped by a jump back.
        Assert.Null(s.Poll(rescan: true).Reset);
        Assert.Equal("OURS", s.CurrentGame);
    }

    [Fact]
    public void AStoppedFinalIsDeliveredBeforeANewerGameTakesOver()
    {
        var ours = Game("OURS", "{\"v\":1,\"type\":\"game_on\"}\n", DateTime.UtcNow.AddMinutes(-1));
        var s = new MatchState(Runs, null);
        s.Follow("OURS");
        Assert.Equal("OURS", s.Poll(rescan: true).Reset?.Game);

        TempDir.Append(ours, Final);
        File.SetLastWriteTimeUtc(ours, DateTime.UtcNow.AddMinutes(-1));
        Game("NEWER", "{\"v\":1,\"type\":\"game_on\"}\n", DateTime.UtcNow);
        s.Release("OURS");

        var r = s.Poll(rescan: true);
        Assert.Null(r.Reset);
        Assert.Equal(["final"], Types(r));
        Assert.Equal("NEWER", s.Poll(rescan: true).Reset?.Game);
    }

    [Fact]
    public void AReleaseBeforeFollowDoesNotLeaveTheGamePinned()
    {
        // The match ended (Release) before the runner got round to Follow: Follow then Release again.
        Game("OURS", "{\"v\":1,\"type\":\"game_on\"}\n" + Final, DateTime.UtcNow.AddMinutes(-1));
        var s = new MatchState(Runs, null);
        s.Release("OURS");
        s.Follow("OURS");
        s.Release("OURS");
        Assert.Equal("OURS", s.Poll(rescan: true).Reset?.Game);
        Game("NEWER", "{\"v\":1,\"type\":\"game_on\"}\n", DateTime.UtcNow);
        Assert.Equal("NEWER", s.Poll(rescan: true).Reset?.Game);
    }
}
