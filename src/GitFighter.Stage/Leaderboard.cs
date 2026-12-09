using System.Text.Json;

namespace GitFighter.Stage;

/// <summary>One fighter's record: finished matches only (a stopped match counts for nobody).
/// Ranked by wins minus losses, then wins, then points won minus lost.</summary>
public sealed record Standing(string Id, int Played, int Wins, int Losses, int PointsFor, int PointsAgainst, DateTime? LastPlayed);

/// <summary>
/// Win and loss records, worked out from the games in the outbox (runs/&lt;game&gt;/events.jsonl):
/// each game's game_on says who sat where, and its final says who won and the score. So the
/// board is kept between matches for as long as the outbox keeps its runs. Read fresh on every
/// request; the newest 2,000 games count.
/// </summary>
public static class Leaderboard
{
    public const int MaxGames = 2000;

    /// <summary>The board, worked out at most once per interval however often it is asked for.</summary>
    public sealed class Cache(string runsDir, IEnumerable<string> fighters, TimeSpan every)
    {
        private readonly string[] _fighters = [.. fighters];
        private readonly Lock _lock = new();
        private IReadOnlyList<Standing>? _board;
        private DateTime _at;

        public IReadOnlyList<Standing> Get()
        {
            lock (_lock)
            {
                if (_board is null || DateTime.UtcNow - _at > every)
                {
                    _board = Load(runsDir, _fighters);
                    _at = DateTime.UtcNow;
                }
                return _board;
            }
        }
    }

    public static IReadOnlyList<Standing> Load(string runsDir, IEnumerable<string> fighters)
    {
        var table = fighters.ToDictionary(id => id, _ => new Tally(), StringComparer.Ordinal);
        if (Directory.Exists(runsDir))
        {
            var games = new DirectoryInfo(runsDir).EnumerateDirectories()
                .Select(d => new FileInfo(Path.Combine(d.FullName, MatchState.FileName)))
                .Where(f => f.Exists)
                .OrderByDescending(f => f.LastWriteTimeUtc)
                .Take(MaxGames);
            foreach (var f in games)
            {
                if (Result(f) is not { } r)
                {
                    continue;
                }
                foreach (var (id, mine, theirs) in new[] { (r.Left, r.LeftScore, r.RightScore), (r.Right, r.RightScore, r.LeftScore) })
                {
                    if (!table.TryGetValue(id, out var t))
                    {
                        continue;   // a fighter the stage does not offer
                    }
                    t.Played++;
                    if (id == r.Winner)
                    {
                        t.Wins++;
                    }
                    else
                    {
                        t.Losses++;
                    }
                    t.For += mine;
                    t.Against += theirs;
                    t.Last = t.Last is { } l && l > r.When ? l : r.When;
                }
            }
        }
        return [.. table
            .Select(kv => new Standing(kv.Key, kv.Value.Played, kv.Value.Wins, kv.Value.Losses, kv.Value.For, kv.Value.Against, kv.Value.Last))
            .OrderByDescending(s => s.Played > 0)   // anyone who has played, above anyone who has not
            .ThenByDescending(s => s.Wins - s.Losses)
            .ThenByDescending(s => s.Wins)
            .ThenByDescending(s => s.PointsFor - s.PointsAgainst)
            .ThenBy(s => s.Id, StringComparer.Ordinal)];
    }

    private sealed class Tally
    {
        public int Played { get; set; }
        public int Wins { get; set; }
        public int Losses { get; set; }
        public int For { get; set; }
        public int Against { get; set; }
        public DateTime? Last { get; set; }
    }

    private sealed record Finished(string Left, string Right, string Winner, int LeftScore, int RightScore, DateTime When);

    /// <summary>The result of one finished game, or null for one still on, stopped, or unreadable.</summary>
    private static Finished? Result(FileInfo file)
    {
        if (file.Length > 4 * 1024 * 1024)
        {
            return null;   // far bigger than any real game: not worth reading
        }
        string? left = null, right = null;
        var duel = false;
        try
        {
            using var fs = new FileStream(file.FullName, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            using var reader = new StreamReader(fs);
            while (reader.ReadLine() is { } line)
            {
                try
                {
                    using var doc = JsonDocument.Parse(line);
                    var e = doc.RootElement;
                    var type = e.TryGetProperty("type", out var t) && t.ValueKind == JsonValueKind.String ? t.GetString() : null;
                    if (type == "game_on")
                    {
                        left = Str(e, "left");
                        right = Str(e, "right");
                        duel = Str(e, "mode") == "duel";
                        if (e.TryGetProperty("stats", out var stats) && stats.ValueKind == JsonValueKind.True)
                        {
                            return null;   // a stat duel compares numbers, not fighters' play: not on the board
                        }
                    }
                    else if (type == "final")
                    {
                        if (left is null || right is null || left == right
                            || (e.TryGetProperty("stopped", out var st) && st.ValueKind == JsonValueKind.True)
                            || Str(e, "winner") is not { } winner || (winner != left && winner != right)
                            || !e.TryGetProperty("scores", out var sc) || sc.ValueKind != JsonValueKind.Object
                            || !sc.TryGetProperty("left", out var ls) || !ls.TryGetInt32(out var l)
                            || !sc.TryGetProperty("right", out var rs) || !rs.TryGetInt32(out var r))
                        {
                            return null;
                        }
                        var when = e.TryGetProperty("t", out var tt) && tt.ValueKind == JsonValueKind.String && tt.TryGetDateTime(out var d)
                            ? d.ToUniversalTime() : file.LastWriteTimeUtc;
                        // A duel's scores are rounds won, not points: it counts as a win or a loss only.
                        return duel ? new Finished(left, right, winner, 0, 0, when) : new Finished(left, right, winner, l, r, when);
                    }
                }
                catch (JsonException)
                {
                    // a half-written line: skip it
                }
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
        }
        return null;
    }

    private static string? Str(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
}
