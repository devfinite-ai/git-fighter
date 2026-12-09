using System.Globalization;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.SignalR;

namespace GitFighter.Stage;

/// <summary>One seat in a browser match, as the stage and the players see it. No key in it.</summary>
public sealed record SeatView(string Side, string Id, string Name, bool Joined, bool Ready, bool Agent = false);

/// <summary>The browser-play lobby: its two seats, and whether their match is being played.</summary>
public sealed record LobbyView(string Id, IReadOnlyList<SeatView> Seats, bool Playing, string Mode = "rally");

/// <summary>A seat's join links: on this computer, and on the network when the play port is on.</summary>
public sealed record SeatLink(string Side, string Id, string Name, string Local, string? Network);

/// <summary>What a press did: hit (returned the ball), late (after the window: not sent), early (no
/// ball yet: a short lockout follows), locked (still locked out), idle (no match is being played).</summary>
public sealed record HitAnswer(string Result, int? Point = null, int? Hit = null);

/// <summary>
/// Browser play for people (Michael and Ashley). Each seat gets a random key, carried in its join
/// link. Players join and say ready over /play-hub; when both are ready the runner starts the match,
/// with an idle stand-in process for each seat (demos/codex-vs-grok/browser_seat.py). While it is on,
/// this watches outbox/ready for hits sent to a seat, tells that seat's page ("incoming"), and a
/// press writes the return file, exactly as a player script would. A press with no ball waiting
/// counts as early and locks that seat out briefly, so holding a key down does not play by itself.
/// </summary>
public sealed partial class PlayRoom : IDisposable
{
    public const string HubRoute = "/play-hub";
    public static readonly TimeSpan Lockout = TimeSpan.FromMilliseconds(250);
    public static readonly TimeSpan Grace = TimeSpan.FromSeconds(1);   // after the window, a press is "late" for this long
    private static readonly HashSet<string> People = new(StringComparer.Ordinal) { "michael", "ashley" };

    private readonly StageOptions _options;
    private readonly IHubContext<PlayHub> _hub;
    private readonly ILogger<PlayRoom> _log;
    private readonly Func<DateTime> _now;
    private readonly Lock _lock = new();
    private Lobby? _lobby;
    private FileSystemWatcher? _watcher;
    private Timer? _scan;

    public PlayRoom(StageOptions options, IHubContext<PlayHub> hub, ILogger<PlayRoom> log, Func<DateTime>? now = null)
    {
        ArgumentNullException.ThrowIfNull(options);
        _options = options;
        _hub = hub;
        _log = log;
        _now = now ?? (() => DateTime.UtcNow);
    }

    /// <summary>Raised (off the lock) when both seats are ready and no match is on.</summary>
    public event Action? BothReady;

    /// <summary>People play from a browser. An agent can face one, through its script at human speed.</summary>
    public static bool IsPerson(string id) => People.Contains(id);

    private sealed class Seat(string side, string id, string key)
    {
        public string Side { get; } = side;
        public string Id { get; } = id;
        public string Tag { get; } = id.ToUpperInvariant();
        public byte[] Key { get; } = Encoding.ASCII.GetBytes(key);
        public string KeyText { get; } = key;
        public HashSet<string> Connections { get; } = [];
        public bool Agent { get; } = !IsPerson(id);   // played by its script at human speed: no page, always ready
        public bool Present => Agent || Connections.Count > 0;
        public bool Ready { get => Agent || _ready; set => _ready = value; }
        private bool _ready;
        public Pending? Ball { get; set; }
        public (int Point, int Hit) LastSeen { get; set; }
        public DateTime LockedUntil { get; set; }
    }

    /// <summary>A ball waiting for a seat. Deadline is the end of the window, timed like the referee
    /// does: from when the request file was written, not from when this server noticed it.</summary>
    private sealed record Pending(int Point, int Hit, int WindowMs, DateTime Deadline, DateTime Sent = default, DateTime Seen = default);

    private sealed class Lobby(string id, Seat left, Seat right, string mode)
    {
        public string Id { get; } = id;
        public string Mode { get; } = mode;
        public Seat Left { get; } = left;
        public Seat Right { get; } = right;
        public string? Game { get; set; }
        public bool Playing => Game is not null;
        public bool Starting { get; set; }
        public IEnumerable<Seat> Seats => [Left, Right];
    }

    /// <summary>
    /// Opens a lobby for two people with fresh keys. An older lobby is closed and its pages told. (A
    /// rematch after a finished match needs no new lobby: End keeps it, and both press READY.)
    /// </summary>
    public LobbyView Open(string left, string right, string mode = "rally")
    {
        LobbyView view;
        string? old;
        lock (_lock)
        {
            old = _lobby?.Id;
            StopWatching();
            _lobby = new Lobby(NewKey()[..8], new Seat("left", left, NewKey()), new Seat("right", right, NewKey()), mode);
            view = ViewLocked()!;
        }
        if (old is not null)
        {
            _ = _hub.Clients.Group(GroupFor(old)).SendAsync("closed", "The stage opened a new lobby, with new links.");
        }
        _ = Push("lobby", view);
        return view;
    }

    /// <summary>Ends the lobby: its keys stop working and its pages are told.</summary>
    public void Close(string why)
    {
        string? id;
        lock (_lock)
        {
            id = _lobby?.Id;
            StopWatching();
            _lobby = null;
        }
        if (id is not null)
        {
            _ = _hub.Clients.Group(GroupFor(id)).SendAsync("closed", why);
        }
    }

    public LobbyView? View()
    {
        lock (_lock)
        {
            return ViewLocked();
        }
    }

    /// <summary>The join links, for the stage page on this computer only (ControlEndpoints checks that).</summary>
    public IReadOnlyList<SeatLink> Links()
    {
        lock (_lock)
        {
            if (_lobby is null)
            {
                return [];
            }
            var host = _options.PlayPort is null ? null : _options.PlayHost ?? NetworkAddress();
            return [.. _lobby.Seats.Where(s => !s.Agent).Select(s => new SeatLink(s.Side, s.Id, NameOf(s.Id),
                string.Create(CultureInfo.InvariantCulture, $"http://localhost:{_options.Port}/play.html#k={s.KeyText}"),
                host is null ? null : string.Create(CultureInfo.InvariantCulture, $"http://{host}:{_options.PlayPort}/play.html#k={s.KeyText}")))];
        }
    }

    /// <summary>A page with this key joins its seat. Null when the key opens no seat.</summary>
    public (SeatView Seat, SeatView Other, string Lobby)? Join(string? key, string connection)
    {
        LobbyView view;
        (SeatView, SeatView, string) answer;
        lock (_lock)
        {
            if (Find(key) is not { } seat || seat.Agent)
            {
                return null;
            }
            seat.Connections.Add(connection);
            view = ViewLocked()!;
            var other = ReferenceEquals(seat, _lobby!.Left) ? _lobby.Right : _lobby.Left;
            answer = (ViewOf(seat), ViewOf(other), _lobby.Id);
        }
        _ = Push("lobby", view);
        return answer;
    }

    /// <summary>A page went away. A seat with no page left is no longer ready.</summary>
    public void Leave(string connection)
    {
        LobbyView? view = null;
        lock (_lock)
        {
            foreach (var s in _lobby?.Seats ?? [])
            {
                if (s.Connections.Remove(connection))
                {
                    if (s.Connections.Count == 0 && _lobby is { Playing: false })
                    {
                        s.Ready = false;
                    }
                    view = ViewLocked();
                }
            }
        }
        if (view is not null)
        {
            _ = Push("lobby", view);
        }
    }

    /// <summary>Marks a seat ready (or not). Null when the key opens no seat.</summary>
    public LobbyView? SetReady(string? key, bool ready)
    {
        LobbyView view;
        var go = false;
        lock (_lock)
        {
            if (Find(key) is not { } seat || _lobby!.Playing)
            {
                return Find(key) is null ? null : ViewLocked();
            }
            seat.Ready = ready;
            if (_lobby.Seats.All(s => s.Ready && s.Present) && !_lobby.Starting)
            {
                _lobby.Starting = true;
                go = true;
            }
            view = ViewLocked()!;
        }
        _ = Push("lobby", view);
        if (go)
        {
            BothReady?.Invoke();
        }
        return view;
    }

    /// <summary>The runner started the match: watch for hits to the two seats.</summary>
    public void Begin(string game)
    {
        LobbyView? view;
        lock (_lock)
        {
            if (_lobby is null)
            {
                return;
            }
            _lobby.Game = game;
            _lobby.Starting = false;
            foreach (var s in _lobby.Seats)
            {
                s.Ball = null;
                s.LastSeen = (0, 0);
                s.LockedUntil = default;
            }
            var ready = Path.Combine(_options.Outbox, "ready");
            Directory.CreateDirectory(ready);
            // The scan is the safety net (and the fallback if the watcher cannot start), so it goes first.
            _scan = new Timer(_ => Scan(), null, TimeSpan.FromMilliseconds(100), TimeSpan.FromMilliseconds(100));
            try
            {
                _watcher = new FileSystemWatcher(ready, game + "-POINT-*") { NotifyFilter = NotifyFilters.FileName };
                _watcher.Created += (_, e) => Seen(e.Name);
                _watcher.Renamed += (_, e) => Seen(e.Name);
                _watcher.EnableRaisingEvents = true;
            }
            catch (Exception ex) when (ex is IOException or ArgumentException or PlatformNotSupportedException or UnauthorizedAccessException)
            {
                _watcher?.Dispose();
                _watcher = null;
                LogWatcherFailed(_log, ex.Message);
            }
            view = ViewLocked();
        }
        _ = Push("lobby", view!);
    }

    /// <summary>The match ended (or never started): stop watching, keep the lobby for a rematch.</summary>
    public void End()
    {
        LobbyView? view;
        lock (_lock)
        {
            StopWatching();
            if (_lobby is null)
            {
                return;
            }
            _lobby.Game = null;
            _lobby.Starting = false;
            foreach (var s in _lobby.Seats)
            {
                s.Ready = false;
                s.Ball = null;
            }
            view = ViewLocked();
        }
        _ = Push("lobby", view!);
    }

    /// <summary>A press from a seat's page.</summary>
    public HitAnswer? Hit(string? key)
    {
        Pending ball;
        string game, tag;
        lock (_lock)
        {
            if (Find(key) is not { } seat)
            {
                return null;
            }
            if (!_lobby!.Playing)
            {
                return new HitAnswer("idle");
            }
            var now = _now();
            if (now < seat.LockedUntil)
            {
                return new HitAnswer("locked");
            }
            if (seat.Ball is { } late && now > late.Deadline && now <= late.Deadline + Grace)
            {
                seat.Ball = null;
                LogLate(_log, seat.Id, late.Point, late.Hit, late.WindowMs, (late.Seen - late.Sent).TotalMilliseconds, (now - late.Seen).TotalMilliseconds);
                return new HitAnswer("late", late.Point, late.Hit);   // the referee has called it: send nothing
            }
            if (seat.Ball is not { } b || now > b.Deadline)
            {
                seat.Ball = null;
                seat.LockedUntil = now + Lockout;
                return new HitAnswer("early");
            }
            seat.Ball = null;
            ball = b;
            game = _lobby.Game!;
            tag = seat.Tag;
        }
        var name = string.Create(CultureInfo.InvariantCulture, $"{game}-POINT-{ball.Point}-HIT-{ball.Hit}-{tag}.md");
        try
        {
            // Written aside, then moved in whole: the referee never sees half a return.
            var staging = Path.Combine(_options.Outbox, ".staging");
            Directory.CreateDirectory(staging);
            var draft = Path.Combine(staging, $"{tag}-{Environment.ProcessId}-{ball.Point}-{ball.Hit}");
            File.WriteAllText(draft, string.Create(CultureInfo.InvariantCulture, $"Pong! Point {ball.Point} hit {ball.Hit}.\nAnswer: pong\n"));
            File.Move(draft, Path.Combine(_options.Outbox, "responses", name), overwrite: true);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            LogReturnFailed(_log, name, ex.Message);
            return new HitAnswer("error");
        }
        return new HitAnswer("hit", ball.Point, ball.Hit);
    }

    // ---- Watching outbox/ready -----------------------------------------------------------------

    private void Scan()
    {
        string? game;
        lock (_lock)
        {
            game = _lobby?.Game;
        }
        if (game is null)
        {
            return;
        }
        try
        {
            foreach (var f in Directory.EnumerateFiles(Path.Combine(_options.Outbox, "ready"), game + "-POINT-*"))
            {
                Seen(Path.GetFileName(f));
            }
        }
        catch (IOException)
        {
        }
    }

    /// <summary>A request file appeared. If it is a new hit for one of the seats, that seat has a ball.</summary>
    private void Seen(string? name)
    {
        if (name is null || RequestName().Match(name) is not { Success: true } m)
        {
            return;
        }
        var point = int.Parse(m.Groups["p"].Value, CultureInfo.InvariantCulture);
        var hit = int.Parse(m.Groups["h"].Value, CultureInfo.InvariantCulture);
        string? group = null;
        Pending? ball = null;
        lock (_lock)
        {
            if (_lobby is not { Playing: true } l || m.Groups["g"].Value != l.Game)
            {
                return;
            }
            var seat = l.Seats.FirstOrDefault(s => s.Tag == m.Groups["t"].Value && !s.Agent);
            if (seat is null || (point, hit).CompareTo(seat.LastSeen) <= 0)
            {
                return;
            }
            var file = Path.Combine(_options.Outbox, "ready", name);
            var window = WindowOf(file);
            if (window is null)
            {
                return;   // not readable yet: the next scan picks it up
            }
            seat.LastSeen = (point, hit);
            var sent = File.GetLastWriteTimeUtc(file);
            if (sent > _now() || sent.Year < 2000)
            {
                sent = _now();
            }
            // The file is written a few ms before the referee starts its clock: give that back, so a
            // press the referee would count is never called late here. The referee has the last word.
            ball = new Pending(point, hit, window.Value, sent + TimeSpan.FromMilliseconds(window.Value + 30), sent, _now());
            seat.Ball = ball;
            foreach (var other in l.Seats.Where(s => !ReferenceEquals(s, seat)))
            {
                other.Ball = null;   // the ball is on this side now
            }
            group = GroupFor(l.Id, seat.Side);
        }
        var now = _now();
        var leftMs = (int)Math.Clamp((ball.Deadline - now).TotalMilliseconds, 0, ball.WindowMs);
        // at: when this was sent (Unix ms, this server's clock), to measure how long it took to arrive.
        var at = new DateTimeOffset(DateTime.SpecifyKind(now, DateTimeKind.Utc)).ToUnixTimeMilliseconds();
        _ = _hub.Clients.Group(group).SendAsync("incoming", new { point, hit, windowMs = ball.WindowMs, leftMs, at });
    }

    private static int? WindowOf(string file)
    {
        try
        {
            foreach (var line in File.ReadLines(file))
            {
                if (WindowLine().Match(line) is { Success: true } w)
                {
                    return int.Parse(w.Groups[1].Value, CultureInfo.InvariantCulture);
                }
            }
        }
        catch (IOException)
        {
        }
        catch (UnauthorizedAccessException)
        {
        }
        return null;
    }

    [GeneratedRegex(@"^(?<g>.+)-POINT-(?<p>\d{1,6})-HIT-(?<h>\d{1,6})-TO-(?<t>[A-Z]+)\.md$")]
    private static partial Regex RequestName();

    [GeneratedRegex(@"^- Window: (\d{1,7}) ms\s*$")]
    private static partial Regex WindowLine();

    // ---- Helpers -------------------------------------------------------------------------------

    public static string GroupFor(string lobby, string? side = null) => side is null ? $"play-{lobby}" : $"play-{lobby}-{side}";

    private Seat? Find(string? key)
    {
        if (_lobby is null || string.IsNullOrEmpty(key) || key.Length > 64)
        {
            return null;
        }
        var given = Encoding.ASCII.GetBytes(key);
        Seat? found = null;
        foreach (var s in _lobby.Seats)
        {
            if (CryptographicOperations.FixedTimeEquals(given, s.Key) && !s.Agent)
            {
                found = s;
            }
        }
        return found;
    }

    private LobbyView? ViewLocked() =>
        _lobby is null ? null : new LobbyView(_lobby.Id, [ViewOf(_lobby.Left), ViewOf(_lobby.Right)], _lobby.Playing, _lobby.Mode);

    private static SeatView ViewOf(Seat s) => new(s.Side, s.Id, NameOf(s.Id), s.Present, s.Ready, s.Agent);

    private static string NameOf(string id) => MatchChoices.Fighters.TryGetValue(id, out var n) ? n : id;

    private Task Push(string target, LobbyView view) =>
        _hub.Clients.Group(GroupFor(view.Id)).SendAsync(target, view);

    private void StopWatching()
    {
        _watcher?.Dispose();
        _watcher = null;
        _scan?.Dispose();
        _scan = null;
    }

    private static string NewKey() => Convert.ToBase64String(RandomNumberGenerator.GetBytes(24)).Replace('+', '-').Replace('/', '_');

    /// <summary>This computer's address on the local network: the first IPv4 address of an interface that is up.</summary>
    private static string? NetworkAddress()
    {
        try
        {
            return NetworkInterface.GetAllNetworkInterfaces()
                .Where(n => n.OperationalStatus == OperationalStatus.Up && n.NetworkInterfaceType != NetworkInterfaceType.Loopback)
                .SelectMany(n => n.GetIPProperties().UnicastAddresses)
                .Select(a => a.Address)
                .FirstOrDefault(a => a.AddressFamily == AddressFamily.InterNetwork && !System.Net.IPAddress.IsLoopback(a))?.ToString();
        }
        catch (NetworkInformationException)
        {
            return null;
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not watch outbox/ready (scanning instead): {Reason}")]
    private static partial void LogWatcherFailed(ILogger logger, string reason);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not write the return {Name}: {Reason}")]
    private static partial void LogReturnFailed(ILogger logger, string name, string reason);

    [LoggerMessage(Level = LogLevel.Information, Message = "Late press from {Seat} for {Point}/{Hit} (window {Window} ms): seen {SeenMs:F0} ms after it was written, pressed {PressMs:F0} ms after that")]
    private static partial void LogLate(ILogger logger, string seat, int point, int hit, int window, double seenMs, double pressMs);

    public void Dispose()
    {
        lock (_lock)
        {
            StopWatching();
        }
    }
}

/// <summary>
/// The players' pages talk to this: Join (with the key from the link), Ready, Hit. It sends them
/// "lobby" (who has joined and is ready), "incoming" (a ball for this seat, with its window) and
/// "closed". It answers only to a valid key.
/// </summary>
public sealed class PlayHub(PlayRoom room) : Hub
{
    private const string Bad = "This link no longer opens a seat. Ask for a new one.";

    public async Task<object> Join(string key)
    {
        if (room.Join(key, Context.ConnectionId) is not { } j)
        {
            return new { ok = false, message = Bad };
        }
        await Groups.AddToGroupAsync(Context.ConnectionId, PlayRoom.GroupFor(j.Lobby)).ConfigureAwait(false);
        await Groups.AddToGroupAsync(Context.ConnectionId, PlayRoom.GroupFor(j.Lobby, j.Seat.Side)).ConfigureAwait(false);
        return new { ok = true, seat = j.Seat, other = j.Other, lobby = room.View() };
    }

    public object Ready(string key, bool ready) =>
        room.SetReady(key, ready) is { } v ? new { ok = true, lobby = v } : new { ok = false, message = Bad };

    public object Hit(string key) =>
        room.Hit(key) is { } h ? new { ok = true, result = h.Result, point = h.Point, hit = h.Hit } : new { ok = false, message = Bad };

    public override Task OnDisconnectedAsync(Exception? exception)
    {
        room.Leave(Context.ConnectionId);
        return base.OnDisconnectedAsync(exception);
    }
}
