using System.Text.Json;

namespace GitFighter.Stage;

/// <summary>One event as the stage receives it: its place in the match (1-based) and the JSON line.</summary>
public sealed record StageEvent(int Seq, JsonElement Data);

/// <summary>Everything so far in the match being followed. Epoch changes whenever the bridge moves to another game.</summary>
public sealed record MatchSnapshot(int Epoch, string? Game, IReadOnlyList<StageEvent> Events);

/// <summary>One new event pushed live.</summary>
public sealed record StageEventMessage(int Epoch, string? Game, int Seq, JsonElement Data);

/// <summary>What one poll found: a switch to another game (send the snapshot), or new events.</summary>
public sealed record PollResult(MatchSnapshot? Reset, IReadOnlyList<StageEventMessage> Events);

/// <summary>
/// The match the bridge follows: a chosen game (runs/&lt;game&gt;/events.jsonl) or, by default, the
/// newest events.jsonl under runs/. Thread-safe: the feed polls it, hub connections snapshot it.
/// </summary>
public sealed class MatchState(string runsDir, string? chosenGame)
{
    public const string FileName = "events.jsonl";
    private readonly Lock _lock = new();
    private readonly List<StageEvent> _events = [];
    private EventLogReader? _reader;
    private string? _game;
    private int _epoch;

    public string RunsDir { get; } = runsDir;
    public string? ChosenGame { get; } = chosenGame;

    public string? CurrentGame
    {
        get { lock (_lock) { return _game; } }
    }

    public MatchSnapshot Snapshot()
    {
        lock (_lock)
        {
            return new MatchSnapshot(_epoch, _game, [.. _events]);
        }
    }

    /// <summary>
    /// Reads anything new. With <paramref name="rescan"/> (and no chosen game) it first looks for a
    /// newer game and switches to it.
    /// </summary>
    public PollResult Poll(bool rescan)
    {
        lock (_lock)
        {
            var reset = false;
            if (_reader is null || (rescan && ChosenGame is null))
            {
                var target = ChosenGame ?? FindNewestGame(RunsDir);
                if (target is not null && !string.Equals(target, _game, StringComparison.OrdinalIgnoreCase))
                {
                    _game = target;
                    _reader = new EventLogReader(Path.Combine(RunsDir, target, FileName));
                    _events.Clear();
                    _epoch++;
                    reset = true;
                }
            }
            if (_reader is null)
            {
                return new PollResult(null, []);
            }

            var fresh = new List<StageEventMessage>();
            foreach (var data in _reader.ReadNew())
            {
                var ev = new StageEvent(_events.Count + 1, data);
                _events.Add(ev);
                fresh.Add(new StageEventMessage(_epoch, _game, ev.Seq, data));
            }
            return reset
                ? new PollResult(new MatchSnapshot(_epoch, _game, [.. _events]), [])
                : new PollResult(null, fresh);
        }
    }

    /// <summary>The game folder under runs/ whose events.jsonl was written most recently, or null.</summary>
    public static string? FindNewestGame(string runsDir)
    {
        if (!Directory.Exists(runsDir))
        {
            return null;
        }
        string? best = null;
        var bestTime = DateTime.MinValue;
        foreach (var dir in Directory.EnumerateDirectories(runsDir))
        {
            var f = new FileInfo(Path.Combine(dir, FileName));
            if (!f.Exists)
            {
                continue;
            }
            var t = f.LastWriteTimeUtc;
            var name = System.IO.Path.GetFileName(dir);
            if (best is null || t > bestTime || (t == bestTime && string.CompareOrdinal(name, best) > 0))
            {
                best = name;
                bestTime = t;
            }
        }
        return best;
    }

    /// <summary>Games that have an events log, newest first.</summary>
    public static IReadOnlyList<GameInfo> ListGames(string runsDir, int max = 50)
    {
        if (!Directory.Exists(runsDir))
        {
            return [];
        }
        return [.. Directory.EnumerateDirectories(runsDir)
            .Select(d => new FileInfo(Path.Combine(d, FileName)))
            .Where(f => f.Exists)
            .OrderByDescending(f => f.LastWriteTimeUtc)
            .Take(max)
            .Select(f => new GameInfo(f.Directory!.Name, f.LastWriteTimeUtc, f.Length))];
    }
}

public sealed record GameInfo(string Game, DateTime LastWriteUtc, long Bytes);
