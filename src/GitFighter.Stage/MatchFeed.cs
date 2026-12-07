using Microsoft.AspNetCore.SignalR;

namespace GitFighter.Stage;

/// <summary>Stage clients connect here. On connect each one gets the whole match so far ("replay").</summary>
public sealed class StageHub(MatchState state) : Hub
{
    public const string Route = "/hub";

    public override async Task OnConnectedAsync()
    {
        await Clients.Caller.SendAsync("replay", state.Snapshot()).ConfigureAwait(false);
        await base.OnConnectedAsync().ConfigureAwait(false);
    }
}

/// <summary>
/// Polls the followed events.jsonl and pushes what is new: "event" for each new line, or
/// "replay" (the whole match) when the bridge moves to another game. Looks for a newer game
/// about once a second.
/// </summary>
public sealed partial class MatchFeed(MatchState state, IHubContext<StageHub> hub, StageOptions options, ILogger<MatchFeed> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var rescanEvery = Math.Max(1, 1000 / options.PollMs);
        var tick = 0;
        using var timer = new PeriodicTimer(TimeSpan.FromMilliseconds(options.PollMs));
        do
        {
            try
            {
                var r = state.Poll(rescan: tick++ % rescanEvery == 0);
                if (r.Reset is not null)
                {
                    LogFollowing(log, r.Reset.Game ?? "(none)", r.Reset.Events.Count);
                    await hub.Clients.All.SendAsync("replay", r.Reset, stoppingToken).ConfigureAwait(false);
                }
                foreach (var e in r.Events)
                {
                    await hub.Clients.All.SendAsync("event", e, stoppingToken).ConfigureAwait(false);
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidOperationException)
            {
                LogPollFailed(log, ex.Message);
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken).ConfigureAwait(false));
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Following {Game} ({Count} events so far)")]
    private static partial void LogFollowing(ILogger logger, string game, int count);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Poll failed: {Reason}")]
    private static partial void LogPollFailed(ILogger logger, string reason);
}
