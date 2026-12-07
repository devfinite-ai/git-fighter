namespace GitFighter.Stage.Tests;

public sealed class PlayerCatalogTests : IDisposable
{
    private readonly TempDir _dir = new();

    public void Dispose() => _dir.Dispose();

    [Fact]
    public void ReadsDisplayFieldsInOrderAndSkipsBrokenManifests()
    {
        File.WriteAllText(Path.Combine(_dir.Sub("players", "b"), "player.json"),
            """{ "id": "b", "name": "Bee", "agent": "Bz", "color": "Yellow", "dimColor": "DarkYellow", "order": 2, "cli": { "env": { "X": "y" } }, "stage": { "artboard": "Bee" } }""");
        File.WriteAllText(Path.Combine(_dir.Sub("players", "a"), "player.json"),
            """{ "id": "a", "name": "Ay", "agent": "Az", "color": "Green", "order": 1, "enabled": false }""");
        File.WriteAllText(Path.Combine(_dir.Sub("players", "broken"), "player.json"), "{ nope");

        var players = PlayerCatalog.Load(_dir.Path);

        Assert.Equal(["a", "b"], players.Select(p => p.Id));
        Assert.False(players[0].Enabled);
        Assert.Null(players[0].Stage);
        Assert.Equal("Yellow", players[1].Color);
        Assert.Equal("Bee", players[1].Stage!.Value.GetProperty("artboard").GetString());
    }

    [Fact]
    public void TheRealPlayersAllLoadWithAStageBlock()
    {
        var repo = StageOptions.FindRepoRoot(AppContext.BaseDirectory)!;
        var players = PlayerCatalog.Load(repo);
        Assert.Contains(players, p => p.Id == "zip");
        Assert.Contains(players, p => p.Id == "yoyo");
        Assert.All(players, p => Assert.NotNull(p.Stage));
    }
}
