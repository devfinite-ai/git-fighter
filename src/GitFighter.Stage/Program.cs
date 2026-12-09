// Git Fighter stage bridge. Follows the newest (or --game) <outbox>/runs/<game>/events.jsonl and
// pushes its events to the web stage over SignalR at /hub; serves the stage from wwwroot.
//   dotnet run --project src/GitFighter.Stage -- [--game <name>] [--lan true] [--port 5121]
// The outbox comes from gitfighter.config.json (or --outbox). Localhost only unless --lan true.
// No sign-in or stored secrets: it reads game events and player display fields, and on Linux
// (localhost only) can start and stop one match from the settings menu. With --playPort it also
// listens on the network for browser play, where each seat's random key is its only pass.
using GitFighter.Stage;
using Microsoft.Extensions.FileProviders;

var pre = new ConfigurationBuilder().AddCommandLine(args).Build();
var repoRoot = StageOptions.ResolveRepoRoot(pre);
// The stage's files live next to the project, wherever the build output runs from.
var webRoot = Path.Combine(repoRoot, "src", "GitFighter.Stage", "wwwroot");

var builder = WebApplication.CreateBuilder(new WebApplicationOptions { Args = args, WebRootPath = webRoot });
builder.Services.AddSingleton(sp => StageOptions.From(sp.GetRequiredService<IConfiguration>(), repoRoot));
builder.Services.AddSingleton(sp =>
{
    var o = sp.GetRequiredService<StageOptions>();
    return new MatchState(o.RunsDir, o.Game);
});
builder.Services.AddHostedService<MatchFeed>();
// Starts and stops a match from the settings menu; ends it when the server stops.
builder.Services.AddSingleton<PlayRoom>();
builder.Services.AddSingleton(sp => new MatchRunner(
    sp.GetRequiredService<StageOptions>(), sp.GetRequiredService<MatchState>(), sp.GetRequiredService<ILogger<MatchRunner>>(),
    room: sp.GetRequiredService<PlayRoom>()));
builder.Services.AddHostedService(sp => sp.GetRequiredService<MatchRunner>());
builder.Services.AddSignalR();

// Bind before Build: the address comes from the same settings (localhost, or every interface with lan).
builder.WebHost.UseUrls(StageOptions.ListenUrl(builder.Configuration, repoRoot));

var app = builder.Build();
var options = app.Services.GetRequiredService<StageOptions>();

// The browser-play port (playPort) serves the players' page and what it needs, and nothing else.
app.UsePlayGate(options);
app.UseSameOriginHubs(options);

app.UseDefaultFiles();
app.UseStaticFiles(new StaticFileOptions
{
    FileProvider = new PhysicalFileProvider(webRoot),
    OnPrepareResponse = ctx => ctx.Context.Response.Headers.CacheControl = "no-cache",
});

app.MapHub<StageHub>(StageHub.Route);
app.MapHub<PlayHub>(PlayRoom.HubRoute);
app.MapGet("/api/health", (MatchState state) => Results.Ok(new { ok = true, following = state.CurrentGame, chosen = options.Game, lan = options.Lan }));
app.MapGet("/api/players", () => Results.Ok(PlayerCatalog.Load(options.RepoRoot)));
app.MapGet("/api/games", () => Results.Ok(MatchState.ListGames(options.RunsDir)));
app.MapGet("/api/match", (MatchState state) => Results.Ok(state.Snapshot()));
var board = new Leaderboard.Cache(options.RunsDir, MatchChoices.Fighters.Keys, TimeSpan.FromSeconds(2));
app.MapGet("/api/leaderboard", () => Results.Ok(board.Get()));
app.MapControl();

app.Run();

/// <summary>Entry point, visible to the integration tests.</summary>
public partial class Program;
