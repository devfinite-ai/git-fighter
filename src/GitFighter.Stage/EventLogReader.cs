using System.Text;
using System.Text.Json;

namespace GitFighter.Stage;

/// <summary>
/// Tails one events.jsonl file: each call returns the complete lines written since the last
/// call. A line without its newline yet is held back until it is finished. Lines that are not a
/// JSON object are skipped. The file is opened with ReadWrite|Delete sharing so the referees'
/// appends are never blocked, and only for the duration of one read.
/// </summary>
public sealed class EventLogReader(string path)
{
    private byte[] _partial = [];
    private long _offset;

    public string Path { get; } = path;

    /// <summary>Lines that were not a JSON object (skipped).</summary>
    public int SkippedLines { get; private set; }

    public IReadOnlyList<JsonElement> ReadNew()
    {
        byte[] fresh;
        try
        {
            if (!File.Exists(Path))
            {
                return [];
            }
            using var fs = new FileStream(Path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            if (fs.Length < _offset)
            {
                // The file was replaced or truncated: start again from the top.
                _offset = 0;
                _partial = [];
            }
            fs.Seek(_offset, SeekOrigin.Begin);
            using var buf = new MemoryStream();
            fs.CopyTo(buf);
            fresh = buf.ToArray();
            _offset += fresh.Length;
        }
        catch (IOException)
        {
            return []; // busy or just moved: try again next poll
        }
        catch (UnauthorizedAccessException)
        {
            return [];
        }

        if (fresh.Length == 0)
        {
            return [];
        }
        var all = new byte[_partial.Length + fresh.Length];
        _partial.CopyTo(all, 0);
        fresh.CopyTo(all, _partial.Length);
        var lastNewline = Array.LastIndexOf(all, (byte)'\n');
        if (lastNewline < 0)
        {
            _partial = all;
            return [];
        }
        _partial = all[(lastNewline + 1)..];

        var result = new List<JsonElement>();
        foreach (var raw in Encoding.UTF8.GetString(all, 0, lastNewline).Split('\n'))
        {
            var line = raw.Trim().TrimStart('﻿');
            if (line.Length == 0)
            {
                continue;
            }
            try
            {
                using var doc = JsonDocument.Parse(line);
                if (doc.RootElement.ValueKind == JsonValueKind.Object)
                {
                    result.Add(doc.RootElement.Clone());
                    continue;
                }
            }
            catch (JsonException)
            {
            }
            SkippedLines++;
        }
        return result;
    }
}
