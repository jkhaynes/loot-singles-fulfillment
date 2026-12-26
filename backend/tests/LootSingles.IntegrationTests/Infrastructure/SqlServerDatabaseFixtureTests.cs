using LootSingles.Domain.Employees;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace LootSingles.IntegrationTests.Infrastructure;

[Collection(SqlServerTestCollection.Name)]
public sealed class SqlServerDatabaseFixtureTests(SqlServerContainerFixture fixture)
{
    [Fact]
    public async Task Leases_have_unique_database_names()
    {
        await using var first = await fixture.CreateDatabaseLeaseAsync();
        await using var second = await fixture.CreateDatabaseLeaseAsync();

        Assert.NotEqual(first.DatabaseName, second.DatabaseName);
    }

    [Fact]
    public async Task Lease_applies_migrations_before_it_is_returned()
    {
        await using var lease = await fixture.CreateDatabaseLeaseAsync();
        await using var context = lease.CreateDbContext();

        var applied = await context.Database.GetAppliedMigrationsAsync();

        Assert.NotEmpty(applied);
        Assert.Equal(context.Database.GetMigrations(), applied);
    }

    [Fact]
    public async Task Concurrent_leases_cannot_observe_each_others_data()
    {
        await using var first = await fixture.CreateDatabaseLeaseAsync();
        await using var second = await fixture.CreateDatabaseLeaseAsync();
        await using var firstContext = first.CreateDbContext();
        await using var secondContext = second.CreateDbContext();

        firstContext.Employees.Add(
            new Employee
            {
                Username = "first.user",
                NormalizedUsername = "FIRST.USER",
                DisplayName = "First User",
                PinHash = "not-a-real-pin-hash",
                Role = EmployeeRole.Picker,
                CreatedAt = DateTimeOffset.UtcNow,
            }
        );
        await firstContext.SaveChangesAsync();

        Assert.True(await firstContext.Employees.AnyAsync());
        Assert.False(await secondContext.Employees.AnyAsync());
    }

    [Fact]
    public async Task Disposing_a_lease_drops_its_database()
    {
        var lease = await fixture.CreateDatabaseLeaseAsync();
        var databaseName = lease.DatabaseName;

        Assert.True(await fixture.DatabaseExistsAsync(databaseName));

        await lease.DisposeAsync();

        Assert.False(await fixture.DatabaseExistsAsync(databaseName));
    }

    [Fact]
    public async Task Closing_a_leases_connections_leaves_none_open_in_its_database()
    {
        // EF Core adds its own Application Name to the connection string, so its connections sit in
        // a different pool from plain SqlConnections. Clearing only the plain pool left one open,
        // and every drop then stalled for about three seconds: most of the suite's run time.
        await using var lease = await fixture.CreateDatabaseLeaseAsync();
        await using (var context = lease.CreateDbContext())
        {
            Assert.False(await context.Orders.AnyAsync());
        }
        await using (var connection = new SqlConnection(lease.ConnectionString))
        {
            await connection.OpenAsync();
        }

        await lease.CloseConnectionsAsync();

        // The server ends a closed connection's session a moment after the client closes it.
        var open = await fixture.CountSessionsAsync(lease.DatabaseName);
        for (var attempt = 0; open > 0 && attempt < 20; attempt++)
        {
            await Task.Delay(50);
            open = await fixture.CountSessionsAsync(lease.DatabaseName);
        }
        Assert.Equal(0, open);
    }

    [Fact]
    public async Task Disposing_a_lease_drops_its_database_while_a_connection_is_still_open()
    {
        var lease = await fixture.CreateDatabaseLeaseAsync();
        await using var connection = new SqlConnection(lease.ConnectionString);
        await connection.OpenAsync();

        await lease.DisposeAsync();

        Assert.False(await fixture.DatabaseExistsAsync(lease.DatabaseName));
    }

    [Fact]
    public async Task Failed_initialization_cleans_up_and_does_not_poison_later_leases()
    {
        var databaseName = $"loot_singles_test_{Guid.NewGuid():N}";

        await Assert.ThrowsAsync<InjectedLeaseFailureException>(() =>
            fixture.CreateDatabaseLeaseAsync(
                databaseName,
                _ => throw new InjectedLeaseFailureException()
            )
        );

        Assert.False(await fixture.DatabaseExistsAsync(databaseName));
        await using var later = await fixture.CreateDatabaseLeaseAsync();
        await using var context = later.CreateDbContext();
        Assert.False(await context.Orders.AnyAsync());
    }

    private sealed class InjectedLeaseFailureException : Exception { }
}
