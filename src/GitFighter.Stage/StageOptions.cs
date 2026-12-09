using System.Globalization;
using System.Text.Json;

namespace GitFighter.Stage;

/// <summary>
/// Bridge settings. The outbox comes from gitfighter.config.json at the repo root (the same file
/// the launcher reads); command-line keys override it: --outbox, --game, --lan, --port, --repo,
/// --config, --pollMs, --playPort, --playHost. Listens on localhost unless lan is true. With
/// playPort set (and lan off) it also listens on that port on every interface, for browser play
/// only: PlayGate lets nothing else through that port.
/// </summary>
public sealed record StageOptions(string RepoRoot, string Outbox, string? Game, bool Lan, int Port, int PollMs, int? PlayPort = null, string? PlayHost = null)
{
    public const int DefaultPort = 5121;
    public const int DefaultPollMs = 150;

    public string RunsDir => Path.Combine(Outbox, "runs");

    /// <summary>The URL Kestrel listens on: localhost only by default, every interface with lan.</summary>
    public string Url => Lan
        ? string.Create(CultureInfo.InvariantCulture, $"http://0.0.0.0:{Port}")
        : string.Create(CultureInfo.InvariantCulture, $"http://localhost:{Port}")
            + (PlayPort is { } pp ? string.Create(CultureInfo.InvariantCulture, $";http://0.0.0.0:{pp}") : "");

    /// <summary>Walks up from <paramref name="start"/> to the folder holding gitfighter.ps1 and players/.</summary>
    public static string? FindRepoRoot(string? start)
    {
        for (var dir = string.IsNullOrEmpty(start) ? null : new DirectoryInfo(start); dir is not null; dir = dir.Parent)
        {
            if (File.Exists(Path.Combine(dir.FullName, "gitfighter.ps1")) && Directory.Exists(Path.Combine(dir.FullName, "players")))
            {
                return dir.FullName;
            }
        }
        return null;
    }

    /// <summary>The repo root: --repo, else found above the app's own folder, else above the working folder.</summary>
    public static string ResolveRepoRoot(IConfiguration config)
    {
        var explicitRoot = config["repo"];
        if (!string.IsNullOrWhiteSpace(explicitRoot))
        {
            return Path.GetFullPath(explicitRoot);
        }
        return FindRepoRoot(AppContext.BaseDirectory)
            ?? FindRepoRoot(Directory.GetCurrentDirectory())
            ?? throw new InvalidOperationException("Could not find the git-fighter repo (gitfighter.ps1 and players/). Pass --repo <folder>.");
    }

    /// <summary>Where to listen, from --lan/--port or the config file's "stage" block. Needs no outbox.</summary>
    public static string ListenUrl(IConfiguration config, string repoRoot)
    {
        ArgumentNullException.ThrowIfNull(config);
        var f = ReadFile(config, repoRoot);
        var lan = ParseBool(config["lan"]) ?? f.Lan ?? false;
        var port = ParsePort(config["port"]) ?? f.Port ?? DefaultPort;
        return new StageOptions(repoRoot, "", null, lan, port, DefaultPollMs, PlayPortFor(config, f, lan, port)).Url;
    }

    public static StageOptions From(IConfiguration config, string repoRoot)
    {
        ArgumentNullException.ThrowIfNull(config);
        var f = ReadFile(config, repoRoot);
        var outbox = config["outbox"] is { Length: > 0 } arg ? arg : f.Outbox;
        if (string.IsNullOrWhiteSpace(outbox))
        {
            throw new InvalidOperationException($"No outbox set. Set \"outbox\" in {f.Path}, or pass --outbox <folder>.");
        }
        outbox = Environment.ExpandEnvironmentVariables(outbox);
        if (!Path.IsPathRooted(outbox))
        {
            outbox = Path.Combine(repoRoot, outbox);
        }
        outbox = Path.GetFullPath(outbox);
        if (!Directory.Exists(outbox))
        {
            throw new InvalidOperationException($"The outbox does not exist: {outbox}");
        }

        var game = config["game"];
        if (!string.IsNullOrWhiteSpace(game) && (game.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 || game.Contains("..", StringComparison.Ordinal)))
        {
            throw new InvalidOperationException($"Not a game name: {game}");
        }

        var lan = ParseBool(config["lan"]) ?? f.Lan ?? false;
        var port = ParsePort(config["port"]) ?? f.Port ?? DefaultPort;
        var playHost = config["playHost"] is { Length: > 0 } h ? h.Trim() : f.PlayHost;
        if (playHost is not null && !IsHostName(playHost))
        {
            throw new InvalidOperationException($"playHost must be a host name or address, not '{playHost}'.");
        }
        return new StageOptions(
            RepoRoot: repoRoot,
            Outbox: outbox,
            Game: string.IsNullOrWhiteSpace(game) ? null : game,
            Lan: lan,
            Port: port,
            PollMs: int.TryParse(config["pollMs"], NumberStyles.Integer, CultureInfo.InvariantCulture, out var poll) && poll > 0 ? poll : DefaultPollMs,
            PlayPort: PlayPortFor(config, f, lan, port),
            PlayHost: playHost);
    }

    /// <summary>The browser-play port, if any. It needs lan off and a port of its own.</summary>
    private static int? PlayPortFor(IConfiguration config, FileSettings f, bool lan, int port)
    {
        var pp = ParsePort(config["playPort"]) ?? f.PlayPort;
        if (pp is null)
        {
            return null;
        }
        if (lan)
        {
            throw new InvalidOperationException("playPort needs lan off: with lan on the whole stage is already open to the network.");
        }
        return pp == port ? throw new InvalidOperationException($"playPort must differ from port ({port}).") : pp;
    }

    /// <summary>Letters, digits, dots, hyphens, or an IPv4 address: what goes into a join link's host.</summary>
    private static bool IsHostName(string h) =>
        h.Length is > 0 and <= 253 && h.All(c => char.IsAsciiLetterOrDigit(c) || c is '.' or '-') && !h.StartsWith('-') && !h.StartsWith('.');

    private sealed record FileSettings(string Path, string? Outbox, int? Port, bool? Lan, int? PlayPort = null, string? PlayHost = null);

    private static FileSettings ReadFile(IConfiguration config, string repoRoot)
    {
        var file = config["config"] is { Length: > 0 } c ? System.IO.Path.GetFullPath(c) : System.IO.Path.Combine(repoRoot, "gitfighter.config.json");
        if (!File.Exists(file))
        {
            return new FileSettings(file, null, null, null);
        }
        using var doc = JsonDocument.Parse(File.ReadAllText(file));
        var root = doc.RootElement;
        string? outbox = null;
        int? port = null;
        bool? lan = null;
        int? playPort = null;
        string? playHost = null;
        if (root.TryGetProperty("outbox", out var o) && o.ValueKind == JsonValueKind.String)
        {
            outbox = o.GetString();
        }
        if (root.TryGetProperty("stage", out var s) && s.ValueKind == JsonValueKind.Object)
        {
            if (s.TryGetProperty("port", out var p) && p.TryGetInt32(out var n))
            {
                port = n;
            }
            if (s.TryGetProperty("lan", out var l) && l.ValueKind is JsonValueKind.True or JsonValueKind.False)
            {
                lan = l.GetBoolean();
            }
            if (s.TryGetProperty("playPort", out var pp) && pp.TryGetInt32(out var ppn))
            {
                playPort = ppn is > 0 and < 65536 ? ppn : throw new InvalidOperationException($"playPort must be 1-65535, not {ppn}.");
            }
            if (s.TryGetProperty("playHost", out var ph) && ph.ValueKind == JsonValueKind.String)
            {
                playHost = ph.GetString();
            }
        }
        return new FileSettings(file, outbox, port, lan, playPort, playHost);
    }

    private static int? ParsePort(string? v)
    {
        if (string.IsNullOrWhiteSpace(v))
        {
            return null;
        }
        return int.TryParse(v, NumberStyles.Integer, CultureInfo.InvariantCulture, out var n) && n is > 0 and < 65536
            ? n
            : throw new InvalidOperationException($"port must be 1-65535, not '{v}'.");
    }

    private static bool? ParseBool(string? v) => v?.Trim().ToUpperInvariant() switch
    {
        null or "" => null,
        "1" or "TRUE" or "YES" or "ON" => true,
        "0" or "FALSE" or "NO" or "OFF" => false,
        _ => throw new InvalidOperationException($"lan must be true or false, not '{v}'."),
    };
}
