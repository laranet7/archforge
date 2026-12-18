using System.Text.Json;
using Npgsql;
using NpgsqlTypes;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 2_000_000);
var connection = builder.Configuration.GetConnectionString("Database")
    ?? throw new InvalidOperationException("Database connection is required.");
builder.Services.AddSingleton(_ => NpgsqlDataSource.Create(connection));
var app = builder.Build();
await using (var db = await app.Services.GetRequiredService<NpgsqlDataSource>().OpenConnectionAsync())
await using (var init = new NpgsqlCommand("""
    CREATE TABLE IF NOT EXISTS architecture (
      id integer PRIMARY KEY CHECK (id = 1),
      document jsonb NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS workspace_document (
      id integer PRIMARY KEY CHECK (id = 1),
      document jsonb NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    """, db))
    await init.ExecuteNonQueryAsync();

app.MapGet("/api/health", async (NpgsqlDataSource db, CancellationToken ct) =>
{
    await using var command = db.CreateCommand("SELECT 1");
    await command.ExecuteScalarAsync(ct);
    return Results.Ok(new { status = "ok" });
});
app.MapGet("/api/architecture", async (NpgsqlDataSource db, CancellationToken ct) =>
{
    await using var command = db.CreateCommand("SELECT document::text FROM architecture WHERE id = 1");
    var result = await command.ExecuteScalarAsync(ct) as string;
    return result is null ? Results.NotFound() : Results.Content(result, "application/json");
});
app.MapPut("/api/architecture", async (HttpRequest request, NpgsqlDataSource db, CancellationToken ct) =>
{
    if (!request.HasJsonContentType()) return Results.StatusCode(415);
    JsonDocument document;
    try { document = await JsonDocument.ParseAsync(request.Body, new JsonDocumentOptions { MaxDepth = 32 }, ct); }
    catch (JsonException) { return Results.BadRequest(new { error = "Invalid JSON" }); }
    using (document)
    {
        var root = document.RootElement;
        if (root.ValueKind != JsonValueKind.Object ||
            !root.TryGetProperty("version", out var version) || version.ValueKind != JsonValueKind.Number || !version.TryGetInt32(out var v) || v != 1 ||
            !root.TryGetProperty("title", out var title) || title.ValueKind != JsonValueKind.String || title.GetString() is not { Length: > 0 and <= 120 } ||
            !root.TryGetProperty("resources", out var resources) || resources.ValueKind != JsonValueKind.Object ||
            !root.TryGetProperty("workload", out var workload) || workload.ValueKind != JsonValueKind.Object ||
            !root.TryGetProperty("nodes", out var nodes) || nodes.ValueKind != JsonValueKind.Array || nodes.GetArrayLength() > 100 ||
            !root.TryGetProperty("edges", out var edges) || edges.ValueKind != JsonValueKind.Array || edges.GetArrayLength() > 300)
            return Results.BadRequest(new { error = "Unsupported architecture document" });
        await using var command = db.CreateCommand("""
            INSERT INTO architecture(id, document) VALUES(1, @document)
            ON CONFLICT(id) DO UPDATE SET document = EXCLUDED.document, updated_at = now()
            """);
        command.Parameters.AddWithValue("document", NpgsqlDbType.Jsonb, root.GetRawText());
        await command.ExecuteNonQueryAsync(ct);
        return Results.NoContent();
    }
});
app.MapGet("/api/workspace", async (NpgsqlDataSource db, CancellationToken ct) =>
{
    await using var command = db.CreateCommand("SELECT document::text FROM workspace_document WHERE id = 1");
    var result = await command.ExecuteScalarAsync(ct) as string;
    return result is null ? Results.NotFound() : Results.Content(result, "application/json");
});
app.MapPut("/api/workspace", async (HttpRequest request, NpgsqlDataSource db, CancellationToken ct) =>
{
    if (!request.HasJsonContentType()) return Results.StatusCode(415);
    JsonDocument document;
    try { document = await JsonDocument.ParseAsync(request.Body, new JsonDocumentOptions { MaxDepth = 48 }, ct); }
    catch (JsonException) { return Results.BadRequest(new { error = "Invalid JSON" }); }
    using (document)
    {
        var root = document.RootElement;
        if (!WorkspaceDocument.IsValid(root) || System.Text.Encoding.UTF8.GetByteCount(root.GetRawText()) > 1_800_000)
            return Results.BadRequest(new { error = "Invalid workspace document" });
        await using var command = db.CreateCommand("""
            INSERT INTO workspace_document(id, document) VALUES(1, @document)
            ON CONFLICT(id) DO UPDATE SET document = EXCLUDED.document, updated_at = now()
            """);
        command.Parameters.AddWithValue("document", NpgsqlDbType.Jsonb, root.GetRawText());
        await command.ExecuteNonQueryAsync(ct);
        return Results.NoContent();
    }
});
app.Run();

internal static class WorkspaceDocument
{
    static bool Text(JsonElement element, string name, out string value)
    {
        value = "";
        if (element.ValueKind != JsonValueKind.Object || !element.TryGetProperty(name, out var item) ||
            item.ValueKind != JsonValueKind.String || item.GetString() is not { Length: > 0 and <= 120 } text ||
            string.IsNullOrWhiteSpace(text)) return false;
        value = text;
        return true;
    }
    static bool Version(JsonElement element, int expected) =>
        element.ValueKind == JsonValueKind.Object && element.TryGetProperty("version", out var version) &&
        version.ValueKind == JsonValueKind.Number && version.TryGetInt32(out var v) && v == expected;
    static bool Array(JsonElement element, string name, int min, int max, out JsonElement items)
    {
        items = default;
        return element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out items) &&
            items.ValueKind == JsonValueKind.Array && items.GetArrayLength() >= min && items.GetArrayLength() <= max;
    }
    static bool Graph(JsonElement container)
    {
        return container.ValueKind == JsonValueKind.Object && container.TryGetProperty("model", out var model) &&
            Version(model, 1) && Text(model, "title", out _) &&
            model.TryGetProperty("resources", out var resources) && resources.ValueKind == JsonValueKind.Object &&
            model.TryGetProperty("workload", out var workload) && workload.ValueKind == JsonValueKind.Object &&
            Array(workload, "endpoints", 1, 100, out _) &&
            Array(model, "nodes", 1, 100, out _) && Array(model, "edges", 0, 300, out _);
    }
    public static bool IsValid(JsonElement root)
    {
        if (!Version(root, 2) || !Text(root, "activeProjectId", out var projectId) ||
            !Text(root, "activeScenarioId", out var scenarioId) || !Array(root, "projects", 1, 12, out var projects)) return false;
        var ids = new HashSet<string>(StringComparer.Ordinal);
        bool activeFound = false;
        foreach (var project in projects.EnumerateArray())
        {
            if (!Text(project, "id", out var p) || !ids.Add(p) || !Text(project, "name", out _) ||
                !Array(project, "scenarios", 1, 12, out var scenarios)) return false;
            foreach (var scenario in scenarios.EnumerateArray())
            {
                if (!Text(scenario, "id", out var s) || !ids.Add(s) || !Text(scenario, "name", out _) ||
                    !Graph(scenario) || !Array(scenario, "versions", 0, 20, out var versions)) return false;
                if (p == projectId && s == scenarioId) activeFound = true;
                foreach (var snapshot in versions.EnumerateArray())
                {
                    if (!Text(snapshot, "id", out var v) || !ids.Add(v) || !Text(snapshot, "name", out _) ||
                        !Text(snapshot, "createdAt", out var createdAt) || !DateTimeOffset.TryParse(createdAt, out _) || !Graph(snapshot))
                        return false;
                }
            }
        }
        return activeFound;
    }
}
