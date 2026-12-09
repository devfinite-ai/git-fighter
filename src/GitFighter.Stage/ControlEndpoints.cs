using System.Net;
using System.Text.Json;

namespace GitFighter.Stage;

/// <summary>
/// The settings menu's API: GET /api/control (can matches start here, and is one running),
/// POST /api/control/start ({"firstTo": 3|5|11, "pace": "normal"|"fast", and optionally
/// "left" and "right": two different ones of "zip"|"bolt"|"yoyo"|"michael"|"ashley",
/// default zip and bolt, "browser": true to have the people play from their browsers, and "mode":
/// "rally" or "duel"}),
/// GET /api/control/seats (the browser players' join links) and POST /api/control/stop. The POSTs are refused when lan is on, and unless the request comes
/// from this localhost page: a loopback peer address, a loopback Host and an Origin equal to it.
/// </summary>
public static class ControlEndpoints
{
    private const int MaxBody = 1024;
    private static readonly string[] LoopbackHosts = ["localhost", "127.0.0.1", "[::1]"];

    public static void MapControl(this WebApplication app)
    {
        ArgumentNullException.ThrowIfNull(app);
        app.MapGet("/api/control", (MatchRunner runner) => Results.Ok(runner.Status()));

        app.MapPost("/api/control/start", async (HttpRequest req, MatchRunner runner, StageOptions options, CancellationToken ct) =>
        {
            if (Refuse(req, options) is { } no)
            {
                return Answer(StatusCodes.Status403Forbidden, no, runner.Status());
            }
            var (match, error) = await ReadChoices(req, ct).ConfigureAwait(false);
            if (match is null)
            {
                return Answer(StatusCodes.Status400BadRequest, error!, runner.Status());
            }
            // Not the request's token: if the browser leaves (a reload), the match carries on.
            var r = await runner.StartAsync(match).ConfigureAwait(false);
            return Answer(r.Status, r.Message, r.State);
        });

        app.MapPost("/api/control/stop", (HttpRequest req, MatchRunner runner, StageOptions options) =>
        {
            if (Refuse(req, options) is { } no)
            {
                return Answer(StatusCodes.Status403Forbidden, no, runner.Status());
            }
            var r = runner.Stop();
            return Answer(r.Status, r.Message, r.State);
        });

        // The join links carry the seats' keys: only for the stage page on this computer.
        app.MapGet("/api/control/seats", (HttpRequest req, StageOptions options, PlayRoom room) =>
            Local(req, options) is { } no
                ? Results.Json(new { ok = false, message = no }, statusCode: StatusCodes.Status403Forbidden)
                : Results.Ok(new { ok = true, playPort = options.PlayPort, seats = room.Links() }));
    }

    private static IResult Answer(int status, string message, ControlStatus state) =>
        Results.Json(new { ok = status == StatusCodes.Status200OK, message, state }, statusCode: status);

    /// <summary>Why this request may not start or stop a match, or null when it may.</summary>
    public static string? Refuse(HttpRequest req, StageOptions options)
    {
        ArgumentNullException.ThrowIfNull(req);
        ArgumentNullException.ThrowIfNull(options);
        if (Local(req, options) is { } no)
        {
            return no;
        }
        var host = req.Host;
        var origin = req.Headers.Origin.ToString();
        var self = $"{req.Scheme}://{host.Value}";
        if (!string.Equals(origin, self, StringComparison.OrdinalIgnoreCase))
        {
            return "Matches can only be started from this stage page (the request came from another page).";
        }
        return null;
    }

    /// <summary>
    /// Why this request is not from this computer's own stage port, or null when it is: lan off,
    /// a loopback peer, a loopback Host, and not the browser-play port.
    /// </summary>
    public static string? Local(HttpRequest req, StageOptions options)
    {
        ArgumentNullException.ThrowIfNull(req);
        ArgumentNullException.ThrowIfNull(options);
        if (options.Lan)
        {
            return "This stage is open to the network (lan is on), so it cannot start or stop matches.";
        }
        const string here = "Matches can only be started from the stage page on this computer (localhost).";
        if (options.PlayPort is { } pp && req.HttpContext.Connection.LocalPort == pp)
        {
            return here;
        }
        // The peer itself must be this computer: Host and Origin are only headers, and a Kestrel
        // endpoint configured elsewhere could listen on a network interface with lan off.
        var peer = req.HttpContext.Connection.RemoteIpAddress;
        if (peer is null || !IPAddress.IsLoopback(peer.IsIPv4MappedToIPv6 ? peer.MapToIPv4() : peer))
        {
            return here;
        }
        var host = req.Host;
        return !host.HasValue || !LoopbackHosts.Contains(host.Host, StringComparer.OrdinalIgnoreCase) ? here : null;
    }

    /// <summary>
    /// Reads {"firstTo", "pace"} or {"firstTo", "pace", "left", "right"}: exactly those fields,
    /// each one of the fixed choices.
    /// </summary>
    private static async Task<(MatchRequest? Match, string? Error)> ReadChoices(HttpRequest req, CancellationToken ct)
    {
        const string bad = "Send firstTo (3, 5 or 11; 1 to 3 rounds for a duel) and pace (normal or fast), and optionally left and right (and browser, and mode).";
        if (!req.HasJsonContentType())
        {
            return (null, "Send the choices as JSON.");
        }
        if (req.ContentLength is > MaxBody)
        {
            return (null, bad);
        }
        try
        {
            using var doc = await JsonDocument.ParseAsync(req.Body, cancellationToken: ct).ConfigureAwait(false);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object
                || !root.TryGetProperty("firstTo", out var f) || f.ValueKind != JsonValueKind.Number || !f.TryGetInt32(out var firstTo)
                || Text(root, "pace") is not { } pace)
            {
                return (null, bad);
            }
            var fields = root.EnumerateObject().Count();
            MatchRequest match;
            if (fields == 2)
            {
                match = new MatchRequest(firstTo, pace);
            }
            else if (fields == 4 && Text(root, "left") is { } left && Text(root, "right") is { } right)
            {
                match = new MatchRequest(firstTo, pace, left, right);
            }
            else if (fields == 5 && Text(root, "left") is { } l5 && Text(root, "right") is { } r5
                && root.TryGetProperty("browser", out var b) && b.ValueKind is JsonValueKind.True or JsonValueKind.False)
            {
                match = new MatchRequest(firstTo, pace, l5, r5, b.GetBoolean());
            }
            else if (fields == 6 && Text(root, "left") is { } l6 && Text(root, "right") is { } r6
                && root.TryGetProperty("browser", out var b6) && b6.ValueKind is JsonValueKind.True or JsonValueKind.False
                && Text(root, "mode") is { } mode)
            {
                match = new MatchRequest(firstTo, pace, l6, r6, b6.GetBoolean(), mode);
            }
            else
            {
                return (null, bad);
            }
            return MatchChoices.Problem(match) is { } problem ? (null, problem) : (match, null);
        }
        catch (JsonException)
        {
            return (null, bad);
        }
    }

    private static string? Text(JsonElement root, string name) =>
        root.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
}
