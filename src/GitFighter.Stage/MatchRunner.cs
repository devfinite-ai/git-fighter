using System.Diagnostics;
using System.Globalization;
using System.Text.Json;

namespace GitFighter.Stage;

/// <summary>The fixed choices the settings menu may send. Nothing else is accepted.</summary>
public static class MatchChoices
{
    public static readonly IReadOnlyList<int> FirstTo = [3, 5, 11];
    public static readonly IReadOnlyList<string> Paces = ["normal", "fast"];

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
    DateTime? StartedUtc,
    string? LastResult);

/// <summary>The outcome of a start or stop. Status is the HTTP status to answer with.</summary>
public sealed record ControlResult(int Status, string Message, ControlStatus State);

/// <summary>
/// Starts and stops one Zip (Codex) v Bolt (Grok) match: demos/codex-vs-grok/match.sh, run with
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
    private int? _firstTo;
    private string? _pace;
    private DateTime? _started;
    private string? _lastResult;
    private bool _stopRequested;
    private string _stopReason = "Stopped from the stage";

    public MatchRunner(StageOptions options, MatchState state, ILogger<MatchRunner> log, string? script = null, bool? isLinux = null, TimeSpan? startWait = null, Func<DateTime>? now = null)
    {
        ArgumentNullException.ThrowIfNull(options);
        _options = options;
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
        : !_isLinux ? "Matches can only be started from the stage on Linux: the Zip v Bolt match script needs bash and python3. On Windows, start one with gitfighter.ps1."
        : !File.Exists(_script) ? $"The match script is missing: {_script}"
        : null;

    public ControlStatus Status()
    {
        lock (_lock)
        {
            var running = _proc is not null || _starting;
            return new ControlStatus(UnavailableReason is null, UnavailableReason, running,
                running ? _game : null, running ? _firstTo : null, running ? _pace : null, running ? _started : null, _lastResult);
        }
    }

    public async Task<ControlResult> StartAsync(int firstTo, string pace)
    {
        if (UnavailableReason is { } why)
        {
            return new ControlResult(StatusCodes.Status403Forbidden, why, Status());
        }
        if (!MatchChoices.FirstTo.Contains(firstTo) || !MatchChoices.Paces.Contains(pace))
        {
            return new ControlResult(StatusCodes.Status400BadRequest, "First to must be 3, 5 or 11, and pace normal or fast.", Status());
        }

        Process proc;
        string game;
        lock (_lock)
        {
            if (_proc is not null || _starting)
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
            _firstTo = firstTo;
            _pace = pace;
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
            psi.ArgumentList.Add(firstTo.ToString(CultureInfo.InvariantCulture));
            foreach (var k in new[] { "WIN0", "SHRINK", "PAUSE", "MAXHITS", "SHRINK_MIN", "SHRINK_MAX", "TARGET", "SOUND" })
            {
                psi.Environment.Remove(k);
            }
            psi.Environment["OUTBOX"] = _options.Outbox;
            psi.Environment["G"] = game;
            psi.Environment["GAP"] = MatchChoices.GapFor(pace);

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
        LogStarted(_log, game, firstTo, pace, proc.Id);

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
            }
            return new ControlResult(StatusCodes.Status200OK, $"Match on: Zip (Codex) v Bolt (Grok), first to {firstTo}, {pace} pace.", Status());
        }

        // It never got going: end whatever is left and report why.
        lock (_lock)
        {
            _proc = null;
        }
        Kill(proc);
        proc.WaitForExit(2000);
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
            if (proc is null || _starting)
            {
                return new ControlResult(StatusCodes.Status409Conflict,
                    _starting ? "The match is still starting. Try Stop again in a moment." : "No match from this stage is running.", StatusLocked());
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
        return new ControlStatus(UnavailableReason is null, UnavailableReason, running,
            running ? _game : null, running ? _firstTo : null, running ? _pace : null, running ? _started : null, _lastResult);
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

    [LoggerMessage(Level = LogLevel.Information, Message = "Started {Game}: first to {FirstTo}, {Pace} pace (pid {Pid})")]
    private static partial void LogStarted(ILogger logger, string game, int firstTo, string pace, int pid);

    [LoggerMessage(Level = LogLevel.Information, Message = "Match {Game} ended: {Result}")]
    private static partial void LogEnded(ILogger logger, string game, string result);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not write the stopped final event: {Reason}")]
    private static partial void LogFinalFailed(ILogger logger, string reason);
}
