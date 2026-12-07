using System.Text.Json;

namespace GitFighter.Stage;

/// <summary>
/// What the stage needs about a player, from players/&lt;id&gt;/player.json. Only display fields:
/// the cli block (commands, environment) is never sent. Stage is the optional "stage" block
/// (for step 4: a Rive file, artboard and state machine).
/// </summary>
public sealed record PlayerInfo(string Id, string Name, string Agent, string Color, string DimColor, int Order, bool Enabled, JsonElement? Stage);

public static class PlayerCatalog
{
    public static IReadOnlyList<PlayerInfo> Load(string repoRoot)
    {
        var dir = Path.Combine(repoRoot, "players");
        if (!Directory.Exists(dir))
        {
            return [];
        }
        var list = new List<PlayerInfo>();
        foreach (var file in Directory.EnumerateFiles(dir, "player.json", SearchOption.AllDirectories))
        {
            try
            {
                using var doc = JsonDocument.Parse(File.ReadAllText(file));
                var r = doc.RootElement;
                var id = Str(r, "id") ?? Path.GetFileName(Path.GetDirectoryName(file)!);
                list.Add(new PlayerInfo(
                    Id: id,
                    Name: Str(r, "name") ?? id,
                    Agent: Str(r, "agent") ?? id,
                    Color: Str(r, "color") ?? "White",
                    DimColor: Str(r, "dimColor") ?? "Gray",
                    Order: r.TryGetProperty("order", out var o) && o.TryGetInt32(out var n) ? n : 99,
                    Enabled: !r.TryGetProperty("enabled", out var e) || e.ValueKind != JsonValueKind.False,
                    Stage: r.TryGetProperty("stage", out var s) && s.ValueKind == JsonValueKind.Object ? s.Clone() : null));
            }
            catch (JsonException)
            {
                // A broken manifest is the self-test's business; the stage just leaves it out.
            }
        }
        return [.. list.OrderBy(p => p.Order).ThenBy(p => p.Id, StringComparer.Ordinal)];
    }

    private static string? Str(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
}
