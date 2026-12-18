using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Identity;
using Npgsql;

internal record Account(Guid Id, string Username, string Role, bool Enabled);
internal record LoginInput(string? Username, string? Password);
internal record CreateAccountInput(string? Username, string? Password);
internal record EnabledInput(bool Enabled);
internal record PasswordInput(string? CurrentPassword, string? NewPassword);

internal static class Auth
{
    public const string Cookie = "archforge_session";
    const string Item = "archforge.account";
    static readonly PasswordHasher<string> Hasher = new(new Microsoft.Extensions.Options.OptionsWrapper<PasswordHasherOptions>(new PasswordHasherOptions { IterationCount = 210_000 }));
    public static string? Username(string? input) => input is not null && Regex.IsMatch(input, @"\A[a-zA-Z0-9._-]{3,40}\z") ? input.ToLowerInvariant() : null;
    static bool Password(string? password) => password is { Length: >= 12 and <= 128 };
    static string Hash(string username, string password) => Hasher.HashPassword(username, password);
    static bool Verify(string username, string hash, string password) => Hasher.VerifyHashedPassword(username, hash, password) != PasswordVerificationResult.Failed;
    static byte[] Digest(string token) => SHA256.HashData(Encoding.UTF8.GetBytes(token));
    static string? Token(HttpContext context) => context.Request.Cookies.TryGetValue(Cookie, out var token) && token.Length == 64 && token.All(Uri.IsHexDigit) ? token : null;
    public static Account Current(HttpContext context) => (Account)context.Items[Item]!;
    static bool Admin(HttpContext ctx) => Current(ctx).Role == "admin";
    static CookieOptions Options(bool secure) => new() { HttpOnly = true, Secure = secure, SameSite = SameSiteMode.Strict, Path = "/api", IsEssential = true };
    static Account Read(NpgsqlDataReader reader) => new(reader.GetGuid(0), reader.GetString(1), reader.GetString(2), reader.GetBoolean(3));

    public static async Task Initialize(NpgsqlDataSource db, IConfiguration config)
    {
        await using var setup = db.CreateCommand("""
            CREATE TABLE IF NOT EXISTS af_account (
                id uuid PRIMARY KEY, username varchar(40) NOT NULL UNIQUE,
                password_hash text NOT NULL, role text NOT NULL CHECK(role IN ('admin','member')),
                enabled boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
            );
            CREATE TABLE IF NOT EXISTS af_session (
                token_hash bytea PRIMARY KEY, account_id uuid NOT NULL REFERENCES af_account(id) ON DELETE CASCADE,
                expires_at timestamptz NOT NULL
            );
            CREATE INDEX IF NOT EXISTS af_session_account ON af_session(account_id);
            CREATE TABLE IF NOT EXISTS account_workspace (
                account_id uuid PRIMARY KEY REFERENCES af_account(id) ON DELETE CASCADE,
                document jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
            );
            """);
        await setup.ExecuteNonQueryAsync();
        await using var existing = db.CreateCommand("SELECT EXISTS(SELECT 1 FROM af_account WHERE role='admin')");
        if ((bool)(await existing.ExecuteScalarAsync())!) return;
        var username = Username(config["Auth:AdminUsername"] ?? "admin") ?? throw new InvalidOperationException("Invalid administrator username.");
        var password = config["Auth:AdminPassword"];
        if (!Password(password)) throw new InvalidOperationException("Set Auth__AdminPassword (12–128 characters) to initialize the administrator.");
        await using var insert = db.CreateCommand("""
            INSERT INTO af_account(id, username, password_hash, role) VALUES(@id,@username,@hash,'admin')
            ON CONFLICT(username) DO NOTHING
            """);
        insert.Parameters.AddWithValue("id", Guid.NewGuid());
        insert.Parameters.AddWithValue("username", username);
        insert.Parameters.AddWithValue("hash", Hash(username, password!));
        await insert.ExecuteNonQueryAsync();
        await using var admin = db.CreateCommand("SELECT EXISTS(SELECT 1 FROM af_account WHERE role='admin')");
        if (!(bool)(await admin.ExecuteScalarAsync())!) throw new InvalidOperationException("Administrator initialization failed.");
    }
    public static async Task<Account?> Resolve(HttpContext context, NpgsqlDataSource db)
    {
        var token = Token(context); if (token is null) return null;
        await using var command = db.CreateCommand("""
            SELECT a.id,a.username,a.role,a.enabled FROM af_session s JOIN af_account a ON a.id=s.account_id
            WHERE s.token_hash=@token AND s.expires_at>now() AND a.enabled
            """);
        command.Parameters.AddWithValue("token", Digest(token));
        await using var reader = await command.ExecuteReaderAsync(context.RequestAborted);
        return await reader.ReadAsync(context.RequestAborted) ? Read(reader) : null;
    }
    public static void Configure(WebApplication app, bool secure)
    {
        app.Use(async (context, next) =>
        {
            if (!context.Request.Path.StartsWithSegments("/api")) { await next(); return; }
            context.Response.Headers.CacheControl = "no-store";
            var path = context.Request.Path.Value;
            var read = HttpMethods.IsGet(context.Request.Method) || HttpMethods.IsHead(context.Request.Method);
            // A cross-site HTML form cannot supply this header; no CORS is enabled.
            if (!read && context.Request.Headers["X-ArchForge-Request"] != "1") { context.Response.StatusCode = 403; return; }
            if (path == "/api/health" || (path == "/api/auth/login" && HttpMethods.IsPost(context.Request.Method))) { await next(); return; }
            var user = await Resolve(context, context.RequestServices.GetRequiredService<NpgsqlDataSource>());
            if (user is null) { context.Response.StatusCode = 401; return; }
            context.Items[Item] = user;
            await next();
        });

        app.MapPost("/api/auth/login", async Task<IResult> (LoginInput input, HttpContext ctx, NpgsqlDataSource db, CancellationToken ct) =>
        {
            var username = Username(input.Username);
            if (username is null || input.Password is not { Length: > 0 and <= 128 }) return Results.Unauthorized();
            Account? account = null; string? hash = null;
            await using (var query = db.CreateCommand("SELECT id,username,role,enabled,password_hash FROM af_account WHERE username=@username"))
            {
                query.Parameters.AddWithValue("username", username);
                await using var reader = await query.ExecuteReaderAsync(ct);
                if (await reader.ReadAsync(ct)) { account = Read(reader); hash = reader.GetString(4); }
            }
            // A missing account still incurs password-hashing work.
            if (account is null) { _ = Hash(username, input.Password); return Results.Unauthorized(); }
            if (!Verify(username, hash!, input.Password) || !account.Enabled) return Results.Unauthorized();
            var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
            // Login replaces an existing cookie session; expire old sessions and bound session count.
            await using var connection = await db.OpenConnectionAsync(ct);
            await using var transaction = await connection.BeginTransactionAsync(ct);
            await using (var lockAccount = new NpgsqlCommand("SELECT password_hash FROM af_account WHERE id=@id AND enabled FOR UPDATE", connection, transaction))
            {
                lockAccount.Parameters.AddWithValue("id", account.Id);
                var lockedHash = await lockAccount.ExecuteScalarAsync(ct) as string;
                if (lockedHash is null || (lockedHash != hash && !Verify(username, lockedHash, input.Password))) return Results.Unauthorized();
            }
            if (Token(ctx) is { } oldToken)
            {
                await using var removeOld = new NpgsqlCommand("DELETE FROM af_session WHERE token_hash=@token", connection, transaction);
                removeOld.Parameters.AddWithValue("token", Digest(oldToken)); await removeOld.ExecuteNonQueryAsync(ct);
            }
            await using (var cleanup = new NpgsqlCommand("""
                DELETE FROM af_session WHERE expires_at<=now() OR (account_id=@id AND token_hash NOT IN
                (SELECT token_hash FROM af_session WHERE account_id=@id ORDER BY expires_at DESC LIMIT 9))
                """, connection, transaction))
            {
                cleanup.Parameters.AddWithValue("id", account.Id); await cleanup.ExecuteNonQueryAsync(ct);
            }
            await using (var insert = new NpgsqlCommand("INSERT INTO af_session(token_hash,account_id,expires_at) VALUES(@token,@id,now()+interval '12 hours')", connection, transaction))
            {
                insert.Parameters.AddWithValue("token", Digest(token)); insert.Parameters.AddWithValue("id", account.Id); await insert.ExecuteNonQueryAsync(ct);
            }
            await transaction.CommitAsync(ct);
            var options = Options(secure); options.MaxAge = TimeSpan.FromHours(12);
            ctx.Response.Cookies.Append(Cookie, token, options);
            return Results.Ok(account);
        }).RequireRateLimiting("login");

        app.MapGet("/api/auth/session", (HttpContext ctx) => Results.Ok(Current(ctx)));
        app.MapPost("/api/auth/logout", async (HttpContext ctx, NpgsqlDataSource db, CancellationToken ct) =>
        {
            var token = Token(ctx);
            if (token is not null)
            {
                await using var command = db.CreateCommand("DELETE FROM af_session WHERE token_hash=@token");
                command.Parameters.AddWithValue("token", Digest(token)); await command.ExecuteNonQueryAsync(ct);
            }
            ctx.Response.Cookies.Delete(Cookie, Options(secure)); return Results.NoContent();
        });
        app.MapPost("/api/auth/password", async Task<IResult> (PasswordInput input, HttpContext ctx, NpgsqlDataSource db, CancellationToken ct) =>
        {
            if (!Password(input.NewPassword) || input.CurrentPassword is not { Length: > 0 and <= 128 }) return Results.BadRequest();
            var user = Current(ctx);
            await using var connection = await db.OpenConnectionAsync(ct);
            await using var transaction = await connection.BeginTransactionAsync(ct);
            string? hash;
            await using (var select = new NpgsqlCommand("SELECT password_hash FROM af_account WHERE id=@id FOR UPDATE", connection, transaction))
            {
                select.Parameters.AddWithValue("id", user.Id); hash = await select.ExecuteScalarAsync(ct) as string;
            }
            if (hash is null || !Verify(user.Username, hash, input.CurrentPassword)) return Results.Unauthorized();
            await using (var update = new NpgsqlCommand("UPDATE af_account SET password_hash=@hash WHERE id=@id; DELETE FROM af_session WHERE account_id=@id AND token_hash<>@token;", connection, transaction))
            {
                update.Parameters.AddWithValue("hash", Hash(user.Username,input.NewPassword!)); update.Parameters.AddWithValue("id", user.Id);
                update.Parameters.AddWithValue("token", Digest(Token(ctx)!)); await update.ExecuteNonQueryAsync(ct);
            }
            await transaction.CommitAsync(ct); return Results.NoContent();
        }).RequireRateLimiting("login");

        app.MapGet("/api/accounts", async Task<IResult> (HttpContext ctx, NpgsqlDataSource db, CancellationToken ct) =>
        {
            if (!Admin(ctx)) return Results.StatusCode(403);
            await using var query = db.CreateCommand("SELECT id,username,role,enabled FROM af_account ORDER BY username LIMIT 200");
            await using var reader = await query.ExecuteReaderAsync(ct); var users = new List<Account>();
            while (await reader.ReadAsync(ct)) users.Add(Read(reader));
            return Results.Ok(users);
        });
        app.MapPost("/api/accounts", async Task<IResult> (CreateAccountInput input, HttpContext ctx, NpgsqlDataSource db, CancellationToken ct) =>
        {
            if (!Admin(ctx)) return Results.StatusCode(403);
            var username=Username(input.Username); if(username is null||!Password(input.Password))return Results.BadRequest();
            var account=new Account(Guid.NewGuid(),username,"member",true);
            await using var connection = await db.OpenConnectionAsync(ct);
            await using var transaction = await connection.BeginTransactionAsync(ct);
            {
                // Execute the lock separately; ExecuteScalar on a multi-statement command can return no row.
                await using var tableLock = new NpgsqlCommand("LOCK TABLE af_account IN SHARE ROW EXCLUSIVE MODE",connection,transaction);
                await tableLock.ExecuteNonQueryAsync(ct);
                await using var count = new NpgsqlCommand("SELECT count(*) FROM af_account",connection,transaction);
                if ((long)(await count.ExecuteScalarAsync(ct))! >= 200) return Results.StatusCode(409);
            }
            await using (var create = new NpgsqlCommand("INSERT INTO af_account(id,username,password_hash,role) VALUES(@id,@username,@hash,'member') ON CONFLICT(username) DO NOTHING",connection,transaction))
            {
                create.Parameters.AddWithValue("id",account.Id);create.Parameters.AddWithValue("username",username);create.Parameters.AddWithValue("hash",Hash(username,input.Password!));
                if(await create.ExecuteNonQueryAsync(ct)==0)return Results.Conflict();
            }
            await transaction.CommitAsync(ct);return Results.Ok(account);
        });
        app.MapPut("/api/accounts/{id:guid}/enabled", async Task<IResult> (Guid id, EnabledInput input, HttpContext ctx, NpgsqlDataSource db, CancellationToken ct) =>
        {
            if (!Admin(ctx)) return Results.StatusCode(403);
            if (id == Current(ctx).Id) return Results.BadRequest();
            await using var connection = await db.OpenConnectionAsync(ct);
            await using var transaction = await connection.BeginTransactionAsync(ct);
            await using (var update = new NpgsqlCommand("UPDATE af_account SET enabled=@enabled WHERE id=@id AND role='member'",connection,transaction))
            {
                update.Parameters.AddWithValue("enabled",input.Enabled); update.Parameters.AddWithValue("id",id);
                if(await update.ExecuteNonQueryAsync(ct)==0)return Results.NotFound();
            }
            if(!input.Enabled){await using var revoke=new NpgsqlCommand("DELETE FROM af_session WHERE account_id=@id",connection,transaction);revoke.Parameters.AddWithValue("id",id);await revoke.ExecuteNonQueryAsync(ct);}
            await transaction.CommitAsync(ct);return Results.NoContent();
        });
    }
}
