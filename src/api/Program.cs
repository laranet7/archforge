using System.Text.Json;
using Npgsql;
using NpgsqlTypes;
using Microsoft.AspNetCore.RateLimiting;
using System.Threading.RateLimiting;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 2_000_000);
var connection = builder.Configuration.GetConnectionString("Database")
    ?? throw new InvalidOperationException("Database connection is required.");
builder.Services.AddSingleton(_ => NpgsqlDataSource.Create(connection));
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = 429;
    options.AddFixedWindowLimiter("login", limiter =>
    {
        limiter.PermitLimit = 15; limiter.Window = TimeSpan.FromMinutes(1);
        limiter.QueueLimit = 0; limiter.AutoReplenishment = true;
    });
});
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

await Auth.Initialize(app.Services.GetRequiredService<NpgsqlDataSource>(), app.Configuration);
app.UseRouting();
app.UseRateLimiter();
Auth.Configure(app, app.Configuration.GetValue<bool>("Auth:SecureCookies"));
app.MapGet("/api/health", async (NpgsqlDataSource db, CancellationToken ct) =>
{
    await using var command = db.CreateCommand("SELECT 1");
    await command.ExecuteScalarAsync(ct);
    return Results.Ok(new { status = "ok" });
});
app.MapGet("/api/architecture", async Task<IResult> (HttpContext ctx, NpgsqlDataSource db, CancellationToken ct) =>
{
    if (Auth.Current(ctx).Role != "admin") return Results.StatusCode(403);
    await using var command = db.CreateCommand("SELECT document::text FROM architecture WHERE id=1");
    var result = await command.ExecuteScalarAsync(ct) as string;
    return result is null ? Results.NotFound() : Results.Content(result, "application/json");
});
app.MapGet("/api/legacy-workspace", async Task<IResult> (HttpContext ctx, NpgsqlDataSource db, CancellationToken ct) =>
{
    if (Auth.Current(ctx).Role != "admin") return Results.StatusCode(403);
    await using var command = db.CreateCommand("SELECT document::text FROM workspace_document WHERE id=1");
    var result = await command.ExecuteScalarAsync(ct) as string;
    return result is null ? Results.NotFound() : Results.Content(result, "application/json");
});
app.MapGet("/api/workspace", async Task<IResult> (HttpContext ctx, NpgsqlDataSource db, CancellationToken ct) =>
{
    await using var command = db.CreateCommand("SELECT document::text FROM account_workspace WHERE account_id=@id");
    command.Parameters.AddWithValue("id", Auth.Current(ctx).Id);
    var result = await command.ExecuteScalarAsync(ct) as string;
    return result is null ? Results.NotFound() : Results.Content(result, "application/json");
});
app.MapPut("/api/workspace", async Task<IResult> (HttpContext ctx, HttpRequest request, NpgsqlDataSource db, CancellationToken ct) =>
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
            INSERT INTO account_workspace(account_id, document) VALUES(@id,@document)
            ON CONFLICT(account_id) DO UPDATE SET document=EXCLUDED.document, updated_at=now()
            """);
        command.Parameters.AddWithValue("id", Auth.Current(ctx).Id);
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
    static bool Object(JsonElement e, string field, out JsonElement result)
    {
        result = default;
        return e.ValueKind == JsonValueKind.Object && e.TryGetProperty(field, out result) && result.ValueKind == JsonValueKind.Object;
    }
    static bool Number(JsonElement e, string field, double min, double max) =>
        e.ValueKind == JsonValueKind.Object && e.TryGetProperty(field, out var value) && value.ValueKind == JsonValueKind.Number &&
        value.TryGetDouble(out var n) && double.IsFinite(n) && n >= min && n <= max;
    static bool Integer(JsonElement e, string field, int min, int max) =>
        Number(e, field, min, max) && e.GetProperty(field).TryGetInt32(out _);
    static bool Boolean(JsonElement e, string field) =>
        e.ValueKind == JsonValueKind.Object && e.TryGetProperty(field, out var value) && value.ValueKind is JsonValueKind.True or JsonValueKind.False;
    static bool ResilienceConfig(JsonElement config) =>
        (!config.TryGetProperty("dependencyMode", out var dependencyMode) || dependencyMode.ValueKind == JsonValueKind.String && dependencyMode.GetString() is ("required" or "optional" or "local")) &&
        (!config.TryGetProperty("deepHealthCheck", out var deepHealthCheck) || deepHealthCheck.ValueKind is JsonValueKind.True or JsonValueKind.False) &&
        (!config.TryGetProperty("breaker", out var breaker) || breaker.ValueKind == JsonValueKind.Object &&
            Number(breaker, "thresholdPct", 1, 100) && Integer(breaker, "badTicks", 1, 20) &&
            Integer(breaker, "cooldownSec", 1, 120) && Number(breaker, "probeRps", .01, 1000000)) &&
        (!config.TryGetProperty("replica", out var replica) || replica.ValueKind == JsonValueKind.Object &&
            Boolean(replica, "readFallback") && Number(replica, "maxLagMs", 0, 600000) && Number(replica, "replayFactor", 0, 10)) &&
        (!config.TryGetProperty("shard", out var shard) || shard.ValueKind == JsonValueKind.Object && Integer(shard, "count", 1, 32));
    static bool Resources(JsonElement e) =>
        Number(e, "cores", 1, 256) && Number(e, "memoryMb", 128, 1048576) && Text(e, "os", out _);
    static bool Graph(JsonElement container)
    {
        if (!Object(container, "model", out var model) || !Version(model, 1) || !Text(model, "title", out _) ||
            (model.TryGetProperty("exampleId", out var example) && (example.ValueKind != JsonValueKind.String || example.GetString() is not ("web" or "gateway" or "gatewayChain" or "failover" or "breaker" or "replicas" or "shards" or "monolith" or "layered" or "hexagonal" or "clean" or "modularMonolith" or "microservices" or "ecommerceMicroservices" or "ecommerceCheckout" or "eventDriven" or "cqrs" or "cacheAside" or "cdnStatic" or "rateLimited"))) ||
            !Object(model, "resources", out var resources) || !Resources(resources) ||
            !Object(model, "workload", out var workload) || !Number(workload, "users", 0, 10000000) ||
            !Number(workload, "interactions", 0, 1000) || !Array(workload, "endpoints", 0, 100, out var endpoints) ||
            !Array(model, "nodes", 0, 100, out var nodes) || !Array(model, "edges", 0, 300, out var edges) ||
            (model.TryGetProperty("templates", out var templates) && (templates.ValueKind != JsonValueKind.Array || templates.GetArrayLength() > 20)) ||
            (model.TryGetProperty("costs", out var costs) && costs.ValueKind != JsonValueKind.Object)) return false;
        var endpointIds = new HashSet<string>(StringComparer.Ordinal);
        foreach (var ep in endpoints.EnumerateArray())
            if (!Text(ep, "id", out var eid) || !endpointIds.Add(eid) || !Text(ep, "method", out _) ||
                !ep.TryGetProperty("path", out var route) || route.ValueKind != JsonValueKind.String || route.GetString() is not { Length: > 0 and <= 200 } ||
                !Number(ep, "weight", 0, 10000) || !Number(ep, "calls", 1, 1000) || !Number(ep, "complexity", .01, 1000) ||
                (ep.TryGetProperty("shardKey", out var key) && (key.ValueKind != JsonValueKind.String || key.GetString() is not { Length: <= 120 }))) return false;
        var nodeIds = new HashSet<string>(StringComparer.Ordinal);
        var sourceCount = 0;
        foreach (var node in nodes.EnumerateArray())
        {
            if (!Text(node, "id", out var id) || !nodeIds.Add(id) || !Text(node, "type", out var type) || type != "component" ||
                !Object(node, "position", out var pos) || !Number(pos, "x", -100000, 100000) || !Number(pos, "y", -100000, 100000) ||
                !Object(node, "data", out var data) || !Text(data, "kind", out var kind) ||
                !Text(data, "label", out _) || !Text(data, "technology", out _) || !Object(data, "config", out var config) ||
                !Object(config, "resources", out var ownResources) || !Resources(ownResources) ||
                !Number(config, "cpuMs", 0, 60000) || !Number(config, "serviceMs", 0, 600000) ||
                !Number(config, "baseMb", 0, 1048576) || !Number(config, "requestMb", 0, 1048576) ||
                !Number(config, "limitRps", 0, 1000000000) || !Number(config, "hitRate", 0, 100) ||
                !Number(config, "queueLimit", 0, 1000000000) || !ResilienceConfig(config)) return false;
            if (kind is not ("source" or "gateway" or "apiGateway" or "rateLimiter" or "api" or "cache" or "database" or "queue" or "worker" or "cdn" or "storage" or "circuitBreaker" or "replicaRouter" or "shardRouter" or "sink")) return false;
            if (kind == "source") sourceCount++;
        }
        if (sourceCount > 1) return false;
        var edgeIds = new HashSet<string>(StringComparer.Ordinal);
        foreach (var edge in edges.EnumerateArray())
            if (!Text(edge, "id", out var id) || !edgeIds.Add(id) || !Text(edge, "type", out var edgeType) || edgeType != "traffic" ||
                !Text(edge, "source", out var source) || !nodeIds.Contains(source) || !Text(edge, "target", out var target) ||
                !nodeIds.Contains(target) || source == target || !Object(edge, "data", out var data) ||
                !Number(data, "weight", .01, 10000) || !Number(data, "networkMs", 0, 600000) ||
                (data.TryGetProperty("replicaRole", out var role) && (role.ValueKind != JsonValueKind.String || role.GetString() is not ("primary" or "replica"))) ||
                (data.TryGetProperty("lagMs", out _) && !Number(data, "lagMs", 0, 600000)) ||
                (data.TryGetProperty("shardIndex", out _) && !Integer(data, "shardIndex", 0, 31))) return false;
        if (model.TryGetProperty("faults", out var faults))
        {
            if (faults.ValueKind != JsonValueKind.Array || faults.GetArrayLength() > 32) return false;
            var faultIds = new HashSet<string>(StringComparer.Ordinal);
            foreach (var fault in faults.EnumerateArray())
                if (!Text(fault, "id", out var faultId) || !faultIds.Add(faultId) ||
                    !Text(fault, "targetType", out var targetType) || targetType is not ("node" or "edge") ||
                    !Text(fault, "targetId", out var targetId) || !(targetType == "node" ? nodeIds : edgeIds).Contains(targetId) ||
                    !Text(fault, "kind", out var faultKind) || faultKind is not ("outage" or "capacity" or "latency" or "loss") ||
                    (faultKind == "capacity" && targetType != "node") || (faultKind == "loss" && targetType != "edge") ||
                    !Integer(fault, "startSec", 0, 119) || !Integer(fault, "durationSec", 1, 120) ||
                    !Number(fault, "value", 0, faultKind == "latency" ? 600000 : 100)) return false;
        }
        return true;
    }
    public static bool IsValid(JsonElement root)
    {
        if (!Version(root, 2) || !Array(root, "projects", 0, 12, out var projects)) return false;
        if (projects.GetArrayLength() == 0)
            return root.TryGetProperty("activeProjectId", out var emptyProject) && emptyProject.ValueKind == JsonValueKind.String && emptyProject.GetString() == "" &&
                root.TryGetProperty("activeScenarioId", out var emptyScenario) && emptyScenario.ValueKind == JsonValueKind.String && emptyScenario.GetString() == "";
        if (!Text(root, "activeProjectId", out var projectId) || !Text(root, "activeScenarioId", out var scenarioId)) return false;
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
