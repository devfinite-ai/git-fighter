namespace GitFighter.Stage;

/// <summary>
/// What the browser-play port lets through: the players' page and its scripts, the two hubs
/// (the stage feed is read-only; /play-hub needs a seat key) and a few read-only lookups. Only
/// GET. Everything else, the settings menu's API included, is not found there.
/// </summary>
public static class PlayGate
{
    private static readonly HashSet<string> Open = new(StringComparer.Ordinal)
    {
        "/play.html", "/play.js", "/signalr-lite.js", "/fighter-rig.js",
        StageHub.Route, PlayRoom.HubRoute,
        "/api/players", "/api/match", "/api/leaderboard",
    };

    public static bool Allows(HttpRequest req)
    {
        ArgumentNullException.ThrowIfNull(req);
        return HttpMethods.IsGet(req.Method) && Open.Contains(req.Path.Value ?? "");
    }

    /// <summary>At most this many requests at once through the play port (hub connections included),
    /// so devices on the network cannot use up the server; the host's own port is not counted.</summary>
    public const int MaxOpen = 32;

    private static readonly string[] LoopbackHosts = ["localhost", "127.0.0.1", "[::1]"];

    /// <summary>
    /// SignalR does not check Origin on WebSockets, so any website could open the hubs from a
    /// visitor's browser. A browser always sends Origin: it must be this page's own address. On
    /// the host's own port (lan off) the Host must also be a loopback name, which stops a website
    /// that rebinds its own name to this computer.
    /// </summary>
    public static void UseSameOriginHubs(this WebApplication app, StageOptions options)
    {
        ArgumentNullException.ThrowIfNull(app);
        ArgumentNullException.ThrowIfNull(options);
        app.Use((ctx, next) =>
        {
            var path = ctx.Request.Path;
            if (path.StartsWithSegments(StageHub.Route) || path.StartsWithSegments(PlayRoom.HubRoute))
            {
                var origin = ctx.Request.Headers.Origin.ToString();
                var onPlayPort = options.PlayPort is { } pp && ctx.Connection.LocalPort == pp;
                var hostOk = options.Lan || onPlayPort || LoopbackHosts.Contains(ctx.Request.Host.Host, StringComparer.OrdinalIgnoreCase);
                if (!hostOk || (origin.Length > 0 && !string.Equals(origin, $"{ctx.Request.Scheme}://{ctx.Request.Host.Value}", StringComparison.OrdinalIgnoreCase)))
                {
                    ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
                    return Task.CompletedTask;
                }
            }
            return next(ctx);
        });
    }

    public static void UsePlayGate(this WebApplication app, StageOptions options)
    {
        ArgumentNullException.ThrowIfNull(app);
        ArgumentNullException.ThrowIfNull(options);
        if (options.PlayPort is not { } port)
        {
            return;
        }
        var open = 0;
        app.Use(async (ctx, next) =>
        {
            if (ctx.Connection.LocalPort != port)
            {
                await next(ctx).ConfigureAwait(false);
                return;
            }
            if (Interlocked.Increment(ref open) > MaxOpen)
            {
                Interlocked.Decrement(ref open);
                ctx.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
                return;
            }
            try
            {
                await Gate(ctx, next).ConfigureAwait(false);
            }
            finally
            {
                Interlocked.Decrement(ref open);
            }
        });
    }

    private static Task Gate(HttpContext ctx, RequestDelegate next)
    {
        if (ctx.Request.Path == "/" && HttpMethods.IsGet(ctx.Request.Method))
        {
            ctx.Response.Redirect("/play.html");
            return Task.CompletedTask;
        }
        if (!Allows(ctx.Request))
        {
            ctx.Response.StatusCode = StatusCodes.Status404NotFound;
            return Task.CompletedTask;
        }
        return next(ctx);
    }
}
