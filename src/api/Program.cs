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
app.Run();
