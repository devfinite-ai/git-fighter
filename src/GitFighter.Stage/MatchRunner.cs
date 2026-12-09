using System.Diagnostics;
using System.Globalization;
using System.Text.Json;

namespace GitFighter.Stage;

/// <summary>One match to play: two different fighters, first to, and pace. Browser: the people among
/// them play from their own browsers, through PlayRoom, instead of a script playing for them (an
/// agent facing a person plays at human speed). Mode: "rally" (ping pong) or "duel" (a fight with
/// health bars, where FirstTo is the number of rounds to win).</summary>
public sealed record MatchRequest(int FirstTo, string Pace, string Left = "zip", string Right = "bolt", bool Browser = false, string Mode = "rally");

/// <summary>The fixed choices the settings menu may send. Nothing else is accepted.</summary>
public static class MatchChoices
{
    public static readonly IReadOnlyList<int> FirstTo = [3, 5, 11];
    public static readonly IReadOnlyList<int> Rounds = [1, 2, 3];
    public static readonly IReadOnlyList<string> Paces = ["normal", "fast"];
    public static readonly IReadOnlyList<string> Modes = ["rally", "duel"];

    /// <summary>Fighters that demos/codex-vs-grok/match.sh can seat, and how the menu names them.</summary>
    public static readonly IReadOnlyDictionary<string, string> Fighters = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["zip"] = "Zip (Codex)",
        ["bolt"] = "Bolt (Grok)",
        ["yoyo"] = "Yoyo (Claude)",
        ["michael"] = "Michael",
        ["ashley"] = "Ashley",
    };

    /// <summary>What is wrong with a request, or null when it may be played.</summary>
    public static string? Problem(MatchRequest m)
    {
        ArgumentNullException.ThrowIfNull(m);
        return !Modes.Contains(m.Mode) ? "Choose rally or duel."
            : m.Mode == "rally" && !FirstTo.Contains(m.FirstTo) ? "Choose first to 3, 5 or 11."
            : m.Mode == "duel" && !Rounds.Contains(m.FirstTo) ? "Choose 1, 2 or 3 rounds to win."
            : !Paces.Contains(m.Pace) ? "Choose pace normal or fast."
            : !Fighters.ContainsKey(m.Left) || !Fighters.ContainsKey(m.Right) ? "Choose the fighters from zip, bolt, yoyo, michael and ashley."
            : string.Equals(m.Left, m.Right, StringComparison.Ordinal) ? "Choose two different fighters."
            : m.Browser && !(PlayRoom.IsPerson(m.Left) || PlayRoom.IsPerson(m.Right)) ? "Browser play is for people: pick Michael or Ashley."
            : null;
    }

    /// <summary>
    /// The referee's timing for people playing from browsers: a window that starts at 1.5 s, shrinks
    /// by 6 to 12% a hit and never goes under 320 ms (the agents' window has no floor).
    /// </summary>
    public static readonly IReadOnlyDictionary<string, string> PeopleTiming = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["WIN0"] = "1500",
        ["SHRINK_MIN"] = "0.88",
        ["SHRINK_MAX"] = "0.94",
        ["WIN_MIN"] = "320",
        ["MAXHITS"] = "40",
    };

    /// <summary>Seconds between points (the referee's GAP): Normal is the referee's own default.</summary>
    public static string GapFor(string pace) => pace == "fast" ? "1" : "3";
}

/// <summary>What the menu shows: whether matches can be started here, and the match this server runs.</summary>
public sealed record ControlStatus(
    bool Available,
    string? Reason,
    bool Running,
    string? Game,
    int? FirstTo,
    string? Pace,
    string? Left,
    string? Right,
    DateTime? StartedUtc,
    string? LastResult,
    bool Waiting = false,
    LobbyView? Lobby = null,
    string? Mode = null);

/// <summary>The outcome of a start or stop. Status is the HTTP status to answer with.</summary>
public sealed record ControlResult(int Status, string Message, ControlStatus State);

/// <summary>
/// Starts and stops one match between two of the fighters: demos/codex-vs-grok/match.sh, run with
/// bash and fixed arguments only (no shell string is ever built). One match at a time. Stop, and
/// shutting the server down, end the whole process tree this server started (the referee and
/// both players) and write a final "stopped" event so the stage shows the end.
/// </summary>
public sealed partial class MatchRunner : IHostedService, IDisposable
{
    private readonly StageOptions _options;
    private readonly MatchState _state;
    private readonly ILogger<MatchRunner> _log;
    private readonly string _script;
    private readonly bool _isLinux;
    private readonly TimeSpan _startWait;
    private readonly Func<DateTime> _now;
    private readonly Lock _lock = new();
    private readonly Queue<string> _output = new();
    private Process? _proc;
    private bool _starting;
    private string? _game;
    private MatchRequest? _match;
    private DateTime? _started;
    private string? _lastResult;
    private bool _stopRequested;
    private string _stopReason = "Stopped from the stage";
    private readonly PlayRoom? _room;
    private MatchRequest? _waiting;   // a browser match waiting for both players to be ready

    public MatchRunner(StageOptions options, MatchState state, ILogger<MatchRunner> log, string? script = null, bool? isLinux = null, TimeSpan? startWait = null, Func<DateTime>? now = null, PlayRoom? room = null)
    {
        ArgumentNullException.ThrowIfNull(options);
        _options = options;
        _room = room;
        if (room is not null)
        {
            room.BothReady += OnBothReady;
        }
        _state = state;
        _log = log;
        _script = script ?? Path.Combine(options.RepoRoot, "demos", "codex-vs-grok", "match.sh");
        _isLinux = isLinux ?? OperatingSystem.IsLinux();
        _startWait = startWait ?? TimeSpan.FromSeconds(5);
        _now = now ?? (() => DateTime.Now);
    }

    /// <summary>Why matches cannot be started from this server, or null when they can.</summary>
    public string? UnavailableReason =>
        _options.Lan ? "This stage is open to the network (lan is on), so it cannot start matches. Run it without --lan to start matches from here."
        : !_isLinux ? "Matches can only be started from the stage on Linux: the match script needs bash and python3. On Windows, start one with gitfighter.ps1."
        : !File.Exists(_script) ? $"The match script is missing: {_script}"
        : null;

    public ControlStatus Status()
    {
        lock (_lock)
        {
            return StatusLocked();
        }
    }

    public async Task<ControlResult> StartAsync(MatchRequest match)
    {
        ArgumentNullException.ThrowIfNull(match);
        if (UnavailableReason is { } why)
        {
            return new ControlResult(StatusCodes.Status403Forbidden, why, Status());
        }
        if (MatchChoices.Problem(match) is { } problem)
        {
            return new ControlResult(StatusCodes.Status400BadRequest, problem, Status());
        }
        if (!match.Browser)
        {
            lock (_lock)
            {
                if (_waiting is not null && _proc is null && !_starting)
                {
                    _waiting = null;
                    _room?.Close("The stage started another match.");
                }
            }
            return await LaunchAsync(match).ConfigureAwait(false);
        }
        if (_room is null)
        {
            return new ControlResult(StatusCodes.Status403Forbidden, "Browser play is not set up on this stage.", Status());
        }
        lock (_lock)
        {
            if (_proc is not null || _starting)
            {
                return new ControlResult(StatusCodes.Status409Conflict, $"A match is already running ({_game}). Stop it first.", StatusLocked());
            }
            _waiting = match;
            _room.Open(match.Left, match.Right, match.Mode);   // fresh keys every time; any older lobby is closed
        }
        return new ControlResult(StatusCodes.Status200OK,
            $"Waiting for {MatchChoices.Fighters[match.Left]} and {MatchChoices.Fighters[match.Right]}: send each one their link. The match starts when both press READY.", Status());
    }

    /// <summary>Both people are ready: start their match.</summary>
    private void OnBothReady()
    {
        MatchRequest? match;
        lock (_lock)
        {
            match = _waiting;
            if (match is null || _proc is not null || _starting)
            {
                match = null;
            }
            else
            {
                _starting = true;   // claimed here, so a Stop or another start in between waits its turn
            }
        }
        if (match is null)
        {
            _room?.End();
            return;
        }
        _ = Task.Run(async () =>
        {
            try
            {
                var r = await LaunchAsync(match, claimed: true).ConfigureAwait(false);
                if (r.Status != StatusCodes.Status200OK)
                {
                    _room?.End();
                }
            }
            catch (Exception ex)
            {
                Process? started;
                lock (_lock)
                {
                    _starting = false;
                    started = _proc;
                    if (started is not null)
                    {
                        _stopRequested = true;   // nobody could play it: end it rather than leave it running
                        _stopReason = "The match could not be set up for its players";
                    }
                }
                if (started is not null)
                {
                    Kill(started);
                }
                lock (_lock)
                {
                    _lastResult = $"The match failed to start: {ex.Message}";
                }
                _room?.End();
                throw;
            }
        });
    }

    private async Task<ControlResult> LaunchAsync(MatchRequest match, bool claimed = false)
    {
        Process proc;
        string game;
        lock (_lock)
        {
            if (!claimed && (_proc is not null || _starting))
            {
                return new ControlResult(StatusCodes.Status409Conflict, $"A match is already running ({_game}). Stop it first.", StatusLocked());
            }
            _starting = true;
            // Unique even for two starts in one second: never reuse a log already in runs/.
            var stem = "GF-STAGE-" + _now().ToString("yyyyMMdd-HHmmss", CultureInfo.InvariantCulture);
            game = stem;
            for (var n = 2; Directory.Exists(Path.Combine(_options.RunsDir, game)) || string.Equals(game, _game, StringComparison.Ordinal); n++)
            {
                game = string.Create(CultureInfo.InvariantCulture, $"{stem}-{n}");
            }
            _game = game;
            _match = match;
            _started = DateTime.UtcNow;
            _stopRequested = false;
            _output.Clear();
        }

        try
        {
            var psi = new ProcessStartInfo("bash")
            {
                UseShellExecute = false,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                RedirectStandardInput = true,
                WorkingDirectory = _options.RepoRoot,
            };
            psi.ArgumentList.Add(_script);
            psi.ArgumentList.Add(match.FirstTo.ToString(CultureInfo.InvariantCulture));
            psi.ArgumentList.Add(match.Left);
            psi.ArgumentList.Add(match.Right);
            if (match.Mode == "duel")
            {
                psi.ArgumentList.Add("--duel");
            }
            foreach (var k in new[] { "WIN0", "SHRINK", "PAUSE", "MAXHITS", "SHRINK_MIN", "SHRINK_MAX", "TARGET", "SOUND", "HP", "COUNTER" })
            {
                psi.Environment.Remove(k);
            }
            psi.Environment["OUTBOX"] = _options.Outbox;
            psi.Environment["G"] = game;
            psi.Environment["GAP"] = MatchChoices.GapFor(match.Pace);
            psi.Environment.Remove("WIN_MIN");
            psi.Environment.Remove("BROWSER");
            if (match.Browser)
            {
                foreach (var (k, v) in MatchChoices.PeopleTiming)
                {
                    psi.Environment[k] = v;
                }
                // Seats played from browsers: the people. An agent facing one plays at human speed.
                psi.Environment["BROWSER"] = string.Join(' ', new[] { match.Left, match.Right }.Where(PlayRoom.IsPerson));
            }

            proc = new Process { StartInfo = psi, EnableRaisingEvents = true };
            proc.OutputDataReceived += (_, e) => Keep(e.Data);
            proc.ErrorDataReceived += (_, e) => Keep(e.Data);
            proc.Exited += (_, _) => OnExited(proc);
            proc.Start();
            proc.StandardInput.Close();
            proc.BeginOutputReadLine();
            proc.BeginErrorReadLine();
        }
        catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or InvalidOperationException or IOException)
        {
            lock (_lock)
            {
                _starting = false;
                _lastResult = $"The match failed to start: {ex.Message}";
                return new ControlResult(StatusCodes.Status500InternalServerError, _lastResult, StatusLocked());
            }
        }

        lock (_lock)
        {
            _proc = proc;
        }
        if (proc.HasExited)
        {
            OnExited(proc);   // it ended before Exited could find it recorded
        }
        LogStarted(_log, game, match.Left, match.Right, match.FirstTo, match.Pace, proc.Id);

        // Wait for the referee's first event, or for the script to give up early. Not cancellable:
        // a caller that leaves must never leave the runner stuck in "starting".
        var events = Path.Combine(_options.RunsDir, game, MatchState.FileName);
        try
        {
            var until = DateTime.UtcNow + _startWait;
            while (DateTime.UtcNow < until && !proc.HasExited && !HasContent(events))
            {
                await Task.Delay(50, CancellationToken.None).ConfigureAwait(false);
            }
        }
        finally
        {
            lock (_lock)
            {
                _starting = false;
            }
        }
        if (HasContent(events))
        {
            _state.Follow(game);
            lock (_lock)
            {
                if (!ReferenceEquals(_proc, proc))
                {
                    _state.Release(game);   // it already ended (OnExited ran first): show it, then let go
                }
                else if (match.Browser)
                {
                    _room?.Begin(game);   // under the lock: OnExited's End() can only come after it
                }
            }
            return new ControlResult(StatusCodes.Status200OK,
                match.Mode == "duel"
                    ? $"Fight on: {MatchChoices.Fighters[match.Left]} v {MatchChoices.Fighters[match.Right]}, {match.FirstTo} round{(match.FirstTo == 1 ? "" : "s")} to win, {match.Pace} pace."
                    : $"Match on: {MatchChoices.Fighters[match.Left]} v {MatchChoices.Fighters[match.Right]}, first to {match.FirstTo}, {match.Pace} pace.", Status());
        }

        // It never got going: end whatever is left and report why.
        lock (_lock)
        {
            _proc = null;
        }
        Kill(proc);
        using (var cts = new CancellationTokenSource(2000))
        {
            try
            {
                await proc.WaitForExitAsync(cts.Token).ConfigureAwait(false);   // unlike WaitForExit(ms), also waits for its last output
            }
            catch (OperationCanceledException)
            {
                // still going: report what there is
            }
        }
        lock (_lock)
        {
            var tail = string.Join(" | ", _output.TakeLast(4));
            var code = proc.HasExited ? proc.ExitCode.ToString(CultureInfo.InvariantCulture) : "none";
            _lastResult = $"The match failed to start (exit code {code}){(tail.Length > 0 ? ": " + tail : ".")}";
            return new ControlResult(StatusCodes.Status500InternalServerError, _lastResult, StatusLocked());
        }
    }

    public ControlResult Stop()
    {
        if (UnavailableReason is { } why)
        {
            return new ControlResult(StatusCodes.Status403Forbidden, why, Status());
        }
        Process? proc;
        lock (_lock)
        {
            proc = _proc;
            if (proc is null && !_starting && _waiting is not null)
            {
                _waiting = null;
                _room?.Close("The match was called off from the stage.");
                return new ControlResult(StatusCodes.Status200OK, "Called off: the join links no longer work.", StatusLocked());
            }
            if (proc is null || _starting)
            {
                return new ControlResult(StatusCodes.Status409Conflict,
                    _starting ? "The match is still starting. Try Stop again in a moment." : "No match from this stage is running.", StatusLocked());
            }
            if (_waiting is not null)
            {
                _waiting = null;   // Stop ends a browser match for good: its players cannot restart it
                _room?.Close("The match was stopped from the stage.");
            }
            _stopRequested = true;
            _stopReason = "Stopped from the stage";
        }
        Kill(proc);
        proc.WaitForExit(3000);
        return new ControlResult(StatusCodes.Status200OK, "Match stopped.", Status());
    }

    private void OnExited(Process proc)
    {
        string? game;
        bool stopped;
        string reason;
        lock (_lock)
        {
            if (!ReferenceEquals(_proc, proc))
            {
                return;
            }
            game = _game;
            stopped = _stopRequested;
            reason = _stopReason;
            var code = proc.ExitCode;
            _lastResult = stopped ? $"{game} was stopped: {reason}."
                : code == 0 ? $"{game} finished."
                : $"{game} ended with exit code {code}: {string.Join(" | ", _output.TakeLast(3))}";
            _proc = null;
        }
        try
        {
            if (game is not null && (stopped || proc.ExitCode != 0))
            {
                WriteStoppedFinal(game, stopped ? reason : "The match ended early");
            }
        }
        finally
        {
            if (game is not null)
            {
                _state.Release(game);   // after the final, and even if writing it failed
            }
            _room?.End();   // a browser match's lobby stays open for a rematch
        }
        LogEnded(_log, game ?? "(none)", _lastResult ?? "");
    }

    /// <summary>A stopped game still ends with final (docs/EVENTS.md), so the stage shows it ended.</summary>
    private void WriteStoppedFinal(string game, string reason)
    {
        var file = Path.Combine(_options.RunsDir, game, MatchState.FileName);
        try
        {
            if (!File.Exists(file))
            {
                return;
            }
            int left = 0, right = 0;
            foreach (var line in File.ReadLines(file))
            {
                try
                {
                    using var doc = JsonDocument.Parse(line);
                    var r = doc.RootElement;
                    if (r.TryGetProperty("type", out var t) && t.GetString() == "final")
                    {
                        return;   // the referee already wrote one
                    }
                    if (r.TryGetProperty("scores", out var s))
                    {
                        left = s.GetProperty("left").GetInt32();
                        right = s.GetProperty("right").GetInt32();
                    }
                }
                catch (JsonException)
                {
                    // a half-written last line: skip it
                }
            }
            var json = JsonSerializer.Serialize(new Dictionary<string, object?>
            {
                ["v"] = 1,
                ["t"] = DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ", CultureInfo.InvariantCulture),
                ["type"] = "final",
                ["winner"] = null,
                ["stopped"] = true,
                ["reason"] = reason,
                ["scores"] = new Dictionary<string, int> { ["left"] = left, ["right"] = right },
            });
            using var fs = new FileStream(file, FileMode.Append, FileAccess.Write, FileShare.ReadWrite | FileShare.Delete);
            var bytes = System.Text.Encoding.UTF8.GetBytes(json + "\n");
            fs.Write(bytes, 0, bytes.Length);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            LogFinalFailed(_log, ex.Message);
        }
    }

    private ControlStatus StatusLocked()
    {
        var running = _proc is not null || _starting;
        var shown = running ? _match : _waiting;
        return new ControlStatus(UnavailableReason is null, UnavailableReason, running,
            running ? _game : null, shown?.FirstTo, shown?.Pace, shown?.Left, shown?.Right, running ? _started : null, _lastResult,
            Waiting: !running && _waiting is not null, Lobby: _room?.View(), Mode: shown?.Mode);
    }

    private void Keep(string? line)
    {
        if (string.IsNullOrWhiteSpace(line))
        {
            return;
        }
        lock (_lock)
        {
            _output.Enqueue(line.Trim());
            while (_output.Count > 20)
            {
                _output.Dequeue();
            }
        }
    }

    private static bool HasContent(string file)
    {
        try
        {
            return new FileInfo(file) is { Exists: true, Length: > 0 };
        }
        catch (IOException)
        {
            return false;
        }
    }

    private static void Kill(Process proc)
    {
        try
        {
            proc.Kill(entireProcessTree: true);
        }
        catch (InvalidOperationException)
        {
            // already gone
        }
        catch (System.ComponentModel.Win32Exception)
        {
        }
        catch (AggregateException)
        {
            // a child left while the tree was being ended
        }
    }

    Task IHostedService.StartAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    /// <summary>Shutting the server down ends its match.</summary>
    Task IHostedService.StopAsync(CancellationToken cancellationToken)
    {
        EndOnShutdown();
        return Task.CompletedTask;
    }

    public void Dispose() => EndOnShutdown();

    private void EndOnShutdown()
    {
        Process? proc;
        lock (_lock)
        {
            proc = _proc;
            if (proc is null)
            {
                return;
            }
            _stopRequested = true;
            _stopReason = "The stage server shut down";
        }
        Kill(proc);
        proc.WaitForExit(3000);
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Started {Game}: {Left} v {Right}, first to {FirstTo}, {Pace} pace (pid {Pid})")]
    private static partial void LogStarted(ILogger logger, string game, string left, string right, int firstTo, string pace, int pid);

    [LoggerMessage(Level = LogLevel.Information, Message = "Match {Game} ended: {Result}")]
    private static partial void LogEnded(ILogger logger, string game, string result);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not write the stopped final event: {Reason}")]
    private static partial void LogFinalFailed(ILogger logger, string reason);
}
