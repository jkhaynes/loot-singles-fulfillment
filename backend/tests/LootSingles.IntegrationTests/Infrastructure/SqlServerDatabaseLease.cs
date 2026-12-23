using System.Collections.Concurrent;
using LootSingles.Infrastructure.Persistence;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace LootSingles.IntegrationTests.Infrastructure;

public sealed class SqlServerDatabaseLease : IAsyncDisposable
{
    private readonly string _masterConnectionString;
    private readonly string _databaseConnectionString;
    private readonly ConcurrentBag<LootSinglesDbContext> _contexts = [];
    private int _disposed;

    private SqlServerDatabaseLease(string masterConnectionString, string databaseName)
    {
        _masterConnectionString = masterConnectionString;
        DatabaseName = databaseName;
        _databaseConnectionString = new SqlConnectionStringBuilder(masterConnectionString)
        {
            InitialCatalog = databaseName,
        }.ConnectionString;
    }

    public string DatabaseName { get; }

    internal string ConnectionString => _databaseConnectionString;

    internal static async Task<SqlServerDatabaseLease> CreateAsync(
        string containerConnectionString,
        CancellationToken cancellationToken,
        string? databaseName = null,
        Func<CancellationToken, Task>? afterDatabaseCreated = null
    )
    {
        var masterConnectionString = new SqlConnectionStringBuilder(containerConnectionString)
        {
            InitialCatalog = "master",
        }.ConnectionString;
        databaseName ??= $"loot_singles_test_{Guid.NewGuid():N}";
        var lease = new SqlServerDatabaseLease(masterConnectionString, databaseName);

        try
        {
            await lease.ExecuteMasterCommandAsync(
                $"CREATE DATABASE [{databaseName}]",
                cancellationToken
            );
            // Match production's isolation level (branch review BR-012). Azure SQL Database has
            // READ_COMMITTED_SNAPSHOT on by default; the SQL Server container has it off. The
            // concurrency guarantees these tests exist to prove — claim-gated lock acquisition in
            // PickingRepository, and OrderStatusComputation evaluated inside an UPDATE ... SET —
            // depend on lock and snapshot behavior, so proving them under the other setting proves
            // little about production.
            //
            // No WITH ROLLBACK IMMEDIATE: nothing else can be connected to a database created on the
            // line above, and that clause alone costs about three seconds.
            await lease.ExecuteMasterCommandAsync(
                $"ALTER DATABASE [{databaseName}] SET READ_COMMITTED_SNAPSHOT ON",
                cancellationToken
            );
            if (afterDatabaseCreated is not null)
            {
                await afterDatabaseCreated(cancellationToken);
            }
            await using var context = lease.CreateUntrackedDbContext();
            await context.Database.MigrateAsync(cancellationToken);
            return lease;
        }
        catch (Exception creationException)
        {
            try
            {
                await lease.DisposeAsync();
            }
            catch (Exception cleanupException)
            {
                throw new AggregateException(
                    "SQL Server test database creation and cleanup both failed.",
                    creationException,
                    cleanupException
                );
            }

            throw;
        }
    }

    public LootSinglesDbContext CreateDbContext()
    {
        ObjectDisposedException.ThrowIf(Volatile.Read(ref _disposed) != 0, this);
        var context = CreateUntrackedDbContext();
        _contexts.Add(context);
        return context;
    }

    public async ValueTask DisposeAsync()
    {
        if (Interlocked.Exchange(ref _disposed, 1) != 0)
        {
            return;
        }

        await CloseConnectionsAsync();

        // Forcing other sessions off costs about three seconds even when there are none, so do it only
        // when a test really left one open.
        await ExecuteMasterCommandAsync(
            $"IF DB_ID(N'{DatabaseName}') IS NOT NULL BEGIN "
                + $"IF EXISTS (SELECT 1 FROM sys.dm_exec_sessions WHERE database_id = DB_ID(N'{DatabaseName}')) "
                + $"ALTER DATABASE [{DatabaseName}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; "
                + $"DROP DATABASE [{DatabaseName}]; END",
            CancellationToken.None
        );
    }

    internal async Task CloseConnectionsAsync()
    {
        while (_contexts.TryTake(out var context))
        {
            await context.DisposeAsync();
        }

        await using var databaseConnection = new SqlConnection(_databaseConnectionString);
        SqlConnection.ClearPool(databaseConnection);

        // EF Core adds its own Application Name to the connection string, which gives its connections
        // a pool of their own. Ask EF for the connection it really uses, or that pool stays open.
        await using var untracked = CreateUntrackedDbContext();
        SqlConnection.ClearPool((SqlConnection)untracked.Database.GetDbConnection());
    }

    private LootSinglesDbContext CreateUntrackedDbContext()
    {
        var options = new DbContextOptionsBuilder<LootSinglesDbContext>()
            .UseSqlServer(_databaseConnectionString)
            .Options;
        return new LootSinglesDbContext(options);
    }

    private async Task ExecuteMasterCommandAsync(
        string commandText,
        CancellationToken cancellationToken
    )
    {
        await using var connection = new SqlConnection(_masterConnectionString);
        await connection.OpenAsync(cancellationToken);
        await using var command = connection.CreateCommand();
        command.CommandText = commandText;
        await command.ExecuteNonQueryAsync(cancellationToken);
    }
}
