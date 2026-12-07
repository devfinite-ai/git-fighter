namespace GitFighter.Stage.Tests;

public sealed class EventLogReaderTests : IDisposable
{
    private readonly TempDir _dir = new();

    public void Dispose() => _dir.Dispose();

    [Fact]
    public void MissingFileReadsNothingUntilItAppears()
    {
        var f = Path.Combine(_dir.Path, "events.jsonl");
        var r = new EventLogReader(f);
        Assert.Empty(r.ReadNew());
        TempDir.Append(f, "{\"v\":1,\"type\":\"game_on\"}\n");
        Assert.Single(r.ReadNew());
    }

    [Fact]
    public void ReturnsOnlyNewCompleteLines()
    {
        var f = Path.Combine(_dir.Path, "events.jsonl");
        var r = new EventLogReader(f);
        TempDir.Append(f, "{\"v\":1,\"type\":\"game_on\"}\n{\"v\":1,\"type\":\"serve\",\"point\":1}\n");
        var first = r.ReadNew();
        Assert.Equal(2, first.Count);
        Assert.Equal("serve", first[1].GetProperty("type").GetString());
        Assert.Empty(r.ReadNew());
        TempDir.Append(f, "{\"v\":1,\"type\":\"hit\",\"point\":1,\"hit\":1}\n");
        Assert.Equal(1, r.ReadNew().Single().GetProperty("hit").GetInt32());
    }

    [Fact]
    public void HoldsBackAHalfWrittenLine()
    {
        var f = Path.Combine(_dir.Path, "events.jsonl");
        var r = new EventLogReader(f);
        TempDir.Append(f, "{\"v\":1,\"type\":\"po");
        Assert.Empty(r.ReadNew());
        TempDir.Append(f, "int\",\"point\":3}\r\n");
        var e = Assert.Single(r.ReadNew());
        Assert.Equal("point", e.GetProperty("type").GetString());
        Assert.Equal(0, r.SkippedLines);
    }

    [Fact]
    public void SkipsLinesThatAreNotJsonObjects()
    {
        var f = Path.Combine(_dir.Path, "events.jsonl");
        TempDir.Append(f, "not json\n[1,2]\n\n{\"v\":1,\"type\":\"final\"}\n");
        var r = new EventLogReader(f);
        Assert.Single(r.ReadNew());
        Assert.Equal(2, r.SkippedLines);
    }

    [Fact]
    public void StartsAgainWhenTheFileIsReplaced()
    {
        var f = Path.Combine(_dir.Path, "events.jsonl");
        TempDir.Append(f, "{\"v\":1,\"type\":\"game_on\",\"game\":\"OLD-AND-LONGER\"}\n{\"v\":1,\"type\":\"serve\"}\n");
        var r = new EventLogReader(f);
        Assert.Equal(2, r.ReadNew().Count);
        File.WriteAllText(f, "{\"v\":1,\"type\":\"game_on\"}\n");
        Assert.Single(r.ReadNew());
    }

    [Fact]
    public async Task ReadingNeverBlocksTheWriter()
    {
        var f = Path.Combine(_dir.Path, "events.jsonl");
        var r = new EventLogReader(f);
        var writer = Task.Run(() =>
        {
            for (var i = 1; i <= 300; i++)
            {
                TempDir.Append(f, $"{{\"v\":1,\"type\":\"serve\",\"point\":{i}}}\n");
            }
        });
        var seen = new List<int>();
        while (!writer.IsCompleted)
        {
            seen.AddRange(r.ReadNew().Select(e => e.GetProperty("point").GetInt32()));
        }
        await writer;
        seen.AddRange(r.ReadNew().Select(e => e.GetProperty("point").GetInt32()));
        Assert.Equal(Enumerable.Range(1, 300), seen);
    }
}
