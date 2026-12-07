using Microsoft.Extensions.Configuration;

namespace GitFighter.Stage.Tests;

public sealed class StageOptionsTests : IDisposable
{
    private readonly TempDir _dir = new();

    public void Dispose() => _dir.Dispose();

    private static IConfiguration Cfg(params (string Key, string Value)[] kv) =>
        new ConfigurationBuilder().AddInMemoryCollection(kv.Select(p => new KeyValuePair<string, string?>(p.Key, p.Value))).Build();

    private string Repo(string configJson)
    {
        File.WriteAllText(Path.Combine(_dir.Path, "gitfighter.config.json"), configJson);
        return _dir.Path;
    }

    [Fact]
    public void OutboxComesFromTheConfigFile()
    {
        var outbox = _dir.Sub("box");
        var repo = Repo($$"""{ "outbox": {{System.Text.Json.JsonSerializer.Serialize(outbox)}} }""");
        var o = StageOptions.From(Cfg(), repo);
        Assert.Equal(outbox, o.Outbox);
        Assert.Equal(Path.Combine(outbox, "runs"), o.RunsDir);
        Assert.Null(o.Game);
        Assert.False(o.Lan);
        Assert.Equal(StageOptions.DefaultPort, o.Port);
        Assert.Equal("http://localhost:5121", o.Url);
    }

    [Fact]
    public void CommandLineOverridesTheFile()
    {
        var other = _dir.Sub("other");
        var repo = Repo("""{ "outbox": "box", "stage": { "port": 6000, "lan": false } }""");
        _dir.Sub("box");
        var o = StageOptions.From(Cfg(("outbox", other), ("lan", "true"), ("port", "7000"), ("game", "HOME-NETWORK-GF-CLI-1")), repo);
        Assert.Equal(other, o.Outbox);
        Assert.True(o.Lan);
        Assert.Equal(7000, o.Port);
        Assert.Equal("HOME-NETWORK-GF-CLI-1", o.Game);
        Assert.Equal("http://0.0.0.0:7000", o.Url);
    }

    [Fact]
    public void RelativeOutboxIsUnderTheRepoAndStageBlockIsRead()
    {
        var repo = Repo("""{ "outbox": "box", "stage": { "port": 6001, "lan": true } }""");
        var box = _dir.Sub("box");
        var o = StageOptions.From(Cfg(), repo);
        Assert.Equal(box, o.Outbox);
        Assert.Equal("http://0.0.0.0:6001", o.Url);
        Assert.Equal("http://0.0.0.0:6001", StageOptions.ListenUrl(Cfg(), repo));
    }

    [Fact]
    public void ListenUrlNeedsNoOutbox()
    {
        Assert.Equal("http://localhost:5121", StageOptions.ListenUrl(Cfg(), _dir.Path));
        Assert.Equal("http://localhost:5200", StageOptions.ListenUrl(Cfg(("port", "5200")), _dir.Path));
    }

    [Theory]
    [InlineData("""{ }""")]
    [InlineData("""{ "outbox": "missing-folder" }""")]
    public void MissingOrAbsentOutboxIsAClearError(string json)
    {
        var repo = Repo(json);
        var ex = Assert.Throws<InvalidOperationException>(() => StageOptions.From(Cfg(), repo));
        Assert.Contains("outbox", ex.Message, StringComparison.OrdinalIgnoreCase);
    }

    [Theory]
    [InlineData("game", "..\\elsewhere")]
    [InlineData("lan", "maybe")]
    [InlineData("port", "99999")]
    public void BadValuesAreRejected(string key, string value)
    {
        var repo = Repo("""{ "outbox": "box" }""");
        _dir.Sub("box");
        Assert.Throws<InvalidOperationException>(() => StageOptions.From(Cfg((key, value)), repo));
    }

    [Fact]
    public void FindsTheRepoRootFromBelow()
    {
        File.WriteAllText(Path.Combine(_dir.Path, "gitfighter.ps1"), "");
        _dir.Sub("players");
        var deep = _dir.Sub("src", "GitFighter.Stage", "bin", "Debug");
        Assert.Equal(_dir.Path, StageOptions.FindRepoRoot(deep));
        Assert.Null(StageOptions.FindRepoRoot(Path.GetTempPath()));
    }
}
