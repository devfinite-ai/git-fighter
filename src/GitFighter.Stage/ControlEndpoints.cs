using System.Net;
using System.Text.Json;

namespace GitFighter.Stage;

/// <summary>
/// The settings menu's API: GET /api/control (can matches start here, and is one running),
/// POST /api/control/start ({"firstTo": 3|5|11, "pace": "normal"|"fast"}) and
/// POST /api/control/stop. The POSTs are refused when lan is on, and unless the request comes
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
            var (firstTo, pace, error) = await ReadChoices(req, ct).ConfigureAwait(false);
            if (error is not null)
            {
                return Answer(StatusCodes.Status400BadRequest, error, runner.Status());
            }
            // Not the request's token: if the browser leaves (a reload), the match carries on.
            var r = await runner.StartAsync(firstTo, pace!).ConfigureAwait(false);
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
    }

    private static IResult Answer(int status, string message, ControlStatus state) =>
        Results.Json(new { ok = status == StatusCodes.Status200OK, message, state }, statusCode: status);

    /// <summary>Why this request may not start or stop a match, or null when it may.</summary>
    public static string? Refuse(HttpRequest req, StageOptions options)
    {
        ArgumentNullException.ThrowIfNull(req);
        ArgumentNullException.ThrowIfNull(options);
        if (options.Lan)
        {
            return "This stage is open to the network (lan is on), so it cannot start or stop matches.";
        }
        // The peer itself must be this computer: Host and Origin are only headers, and a Kestrel
        // endpoint configured elsewhere could listen on a network interface with lan off.
        var peer = req.HttpContext.Connection.RemoteIpAddress;
        if (peer is null || !IPAddress.IsLoopback(peer.IsIPv4MappedToIPv6 ? peer.MapToIPv4() : peer))
        {
            return "Matches can only be started from the stage page on this computer (localhost).";
        }
        var host = req.Host;
        if (!host.HasValue || !LoopbackHosts.Contains(host.Host, StringComparer.OrdinalIgnoreCase))
        {
            return "Matches can only be started from the stage page on this computer (localhost).";
        }
        var origin = req.Headers.Origin.ToString();
        var self = $"{req.Scheme}://{host.Value}";
        if (!string.Equals(origin, self, StringComparison.OrdinalIgnoreCase))
        {
            return "Matches can only be started from this stage page (the request came from another page).";
        }
        return null;
    }

    /// <summary>Reads {"firstTo", "pace"}: exactly those two fields, each one of the fixed choices.</summary>
    private static async Task<(int FirstTo, string? Pace, string? Error)> ReadChoices(HttpRequest req, CancellationToken ct)
    {
        const string bad = "Choose first to 3, 5 or 11, and pace normal or fast.";
        if (!req.HasJsonContentType())
        {
            return (0, null, "Send the choices as JSON.");
        }
        if (req.ContentLength is > MaxBody)
        {
            return (0, null, bad);
        }
        try
        {
            using var doc = await JsonDocument.ParseAsync(req.Body, cancellationToken: ct).ConfigureAwait(false);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object || root.EnumerateObject().Count() != 2
                || !root.TryGetProperty("firstTo", out var f) || f.ValueKind != JsonValueKind.Number || !f.TryGetInt32(out var firstTo)
                || !root.TryGetProperty("pace", out var p) || p.ValueKind != JsonValueKind.String
                || !MatchChoices.FirstTo.Contains(firstTo) || !MatchChoices.Paces.Contains(p.GetString()!))
            {
                return (0, null, bad);
            }
            return (firstTo, p.GetString(), null);
        }
        catch (JsonException)
        {
            return (0, null, bad);
        }
    }
}
