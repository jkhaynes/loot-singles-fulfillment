using LootSingles.Application.Orders;
using LootSingles.Domain.Employees;
using LootSingles.Domain.Orders;
using LootSingles.Infrastructure.Persistence;
using LootSingles.IntegrationTests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit.Abstractions;

namespace LootSingles.IntegrationTests.Orders;

/// <summary>
/// The SQL repository behind order deletion (021, 023): any order can be deleted, its history is
/// kept, and a claim made after the manager was told about the orders keeps its order.
/// </summary>
[Collection(SqlServerTestCollection.Name)]
public sealed class OrderDeletionRepositoryTests(
    SqlServerContainerFixture fixture,
    ITestOutputHelper output
)
{
    private static readonly DateTimeOffset Now = DateTimeOffset.Parse(
        "2026-10-11T12:34:56.1234567+00:00"
    );
    private static readonly DateTimeOffset Recorded = DateTimeOffset.Parse("2026-10-01T09:00:00Z");

    // 023: this used to be the production rule refusing every order somebody had claimed.
    [Fact]
    public async Task Any_order_can_be_deleted_and_its_history_is_kept()
    {
        await using var lease = await fixture.CreateDatabaseLeaseAsync();
        var world = await SeedWorldAsync(lease);
        var before = new Dictionary<int, OrderRow>();
        foreach (var order in world.All)
        {
            before[order.Id] = await RowAsync(lease, order.Id);
        }

        var result = await DeleteAsync(lease, world.All, world.Manager);

        Assert.Equal(7, result.DeletedCount);
        Assert.Empty(result.Kept);
        foreach (var order in world.All)
        {
            // Only the deletion record and the customer's name changed: claims, packing and status
            // stay as they were.
            Assert.Equal(
                before[order.Id] with
                {
                    CustomerName = null,
                    DeletedAt = Now,
                    DeletedByEmployeeId = world.Manager.Id,
                },
                await RowAsync(lease, order.Id)
            );
        }
    }

    [Fact]
    public async Task Only_the_listed_orders_are_deleted()
    {
        await using var lease = await fixture.CreateDatabaseLeaseAsync();
        var world = await SeedWorldAsync(lease);

        var result = await DeleteAsync(lease, [world.Untouched], world.Manager);

        Assert.Equal(1, result.DeletedCount);
        Assert.Null((await RowAsync(lease, world.Late.Id)).DeletedAt);
        Assert.Null((await RowAsync(lease, world.Claimed.Id)).DeletedAt);
    }

    [Fact]
    public async Task Deleting_removes_the_packing_slip_and_keeps_the_retrieval_log()
    {
        await using var lease = await fixture.CreateDatabaseLeaseAsync();
        var world = await SeedWorldAsync(lease);

        await DeleteAsync(lease, [world.Untouched, world.Packed], world.Manager);

        Assert.False(await SlipExistsAsync(lease, world.Untouched.Id));
        Assert.False(await SlipExistsAsync(lease, world.Packed.Id));
        Assert.Equal(2, await AccessCountAsync(lease, world.Packed.Id));
        // A slip of an order nobody deleted is untouched.
        Assert.True(await SlipExistsAsync(lease, world.Late.Id));
    }

    [Fact]
    public async Task An_order_someone_already_deleted_counts_as_done_and_keeps_its_first_record()
    {
        await using var lease = await fixture.CreateDatabaseLeaseAsync();
        var world = await SeedWorldAsync(lease);
        await DeleteAsync(lease, [world.Picked], world.OtherManager);

        var result = await DeleteAsync(lease, [world.Picked, world.Untouched], world.Manager);

        Assert.Equal(1, result.DeletedCount);
        Assert.Empty(result.Kept);
        Assert.Equal(
            world.OtherManager.Id,
            (await RowAsync(lease, world.Picked.Id)).DeletedByEmployeeId
        );
    }

    [Fact]
    public async Task An_order_claimed_after_the_check_is_kept_and_named_and_the_rest_are_deleted()
    {
        await using var lease = await fixture.CreateDatabaseLeaseAsync();
        var world = await SeedWorldAsync(lease);
        // Both are being picked: one since before the manager was told, one since after.
        await using (var context = lease.CreateDbContext())
        {
            await context
                .Orders.Where(order => order.Id == world.Claimed.Id)
                .ExecuteUpdateAsync(set => set.SetProperty(order => order.ClaimedAt, Now));
        }

        var result = await DeleteAsync(
            lease,
            [world.Claimed, world.ClaimedWithoutStamp, world.Packed],
            world.Manager,
            asOf: Now.AddSeconds(-1)
        );

        Assert.Equal(2, result.DeletedCount);
        var kept = Assert.Single(result.Kept);
        Assert.Equal(world.Claimed.Id, kept.OrderId);
        Assert.Equal("DELETION-CLAIMED", kept.TcgplayerOrderId);
        Assert.Equal("Test Name", kept.CustomerName);
        Assert.Equal(world.Picker.DisplayName, kept.ClaimedByEmployeeName);
        Assert.Null((await RowAsync(lease, world.Claimed.Id)).DeletedAt);
        Assert.Equal("Test Name", (await RowAsync(lease, world.Claimed.Id)).CustomerName);
        Assert.Null((await RowAsync(lease, world.Packed.Id)).CustomerName);
        Assert.True(await SlipExistsAsync(lease, world.Claimed.Id));
        Assert.Equal(Now, (await RowAsync(lease, world.ClaimedWithoutStamp.Id)).DeletedAt);
        Assert.Equal(Now, (await RowAsync(lease, world.Packed.Id)).DeletedAt);
    }

    [Fact]
    public async Task Concurrent_claim_and_delete_of_an_order_succeed_exactly_once()
    {
        const int iterations = 20;
        await using var lease = await fixture.CreateDatabaseLeaseAsync();
        Employee manager;
        await using (var seed = lease.CreateDbContext())
        {
            manager = NewEmployee("racemanager", EmployeeRole.ManagerAdmin);
            seed.Employees.Add(manager);
            await seed.SaveChangesAsync();
        }

        var claimWins = 0;
        for (var iteration = 0; iteration < iterations; iteration++)
        {
            // A fresh picker per iteration: a winning claim holds that picker's one active claim.
            var picker = NewEmployee($"racepicker{iteration}", EmployeeRole.Picker);
            var order = NewOrder($"RACE-DELETE-{iteration}", OrderStatus.Ready, Recorded);
            await using (var seed = lease.CreateDbContext())
            {
                seed.Employees.Add(picker);
                seed.Orders.Add(order);
                await seed.SaveChangesAsync();
            }

            await using var claimContext = lease.CreateDbContext();
            await using var deleteContext = lease.CreateDbContext();
            var claimRepository = new OrderRepository(claimContext);
            var deleteRepository = new OrderDeletionRepository(deleteContext);
            // Open both connections first, so the race is between the two statements.
            await claimContext.Database.OpenConnectionAsync();
            await deleteContext.Database.OpenConnectionAsync();
            var asOf = DateTimeOffset.UtcNow;

            var start = new TaskCompletionSource(
                TaskCreationOptions.RunContinuationsAsynchronously
            );
            var claimTask = Task.Run(async () =>
            {
                await start.Task;
                return await claimRepository.ClaimSpecificAsync(
                    order.Id,
                    picker.Id,
                    CancellationToken.None
                );
            });
            var deleteTask = Task.Run(async () =>
            {
                await start.Task;
                return await deleteRepository.DeleteAsync(
                    [order.Id],
                    manager.Id,
                    Now,
                    asOf,
                    CancellationToken.None
                );
            });
            start.SetResult();
            await Task.WhenAll(claimTask, deleteTask);

            var claimSucceeded = (await claimTask).Succeeded;
            var deletion = await deleteTask;
            var row = await RowAsync(lease, order.Id);

            if (claimSucceeded)
            {
                claimWins++;
                Assert.Equal(0, deletion.DeletedCount);
                Assert.Equal(
                    picker.DisplayName,
                    Assert.Single(deletion.Kept).ClaimedByEmployeeName
                );
                Assert.Null(row.DeletedAt);
                Assert.Equal(picker.Id, row.ClaimedByEmployeeId);
            }
            else
            {
                Assert.Equal(1, deletion.DeletedCount);
                Assert.Empty(deletion.Kept);
                Assert.Equal(Now, row.DeletedAt);
                Assert.Null(row.ClaimedByEmployeeId);
            }
        }

        output.WriteLine($"Claim won {claimWins} of {iterations}.");
    }

    [Fact]
    public async Task Two_managers_deleting_the_same_orders_at_once_both_succeed()
    {
        await using var lease = await fixture.CreateDatabaseLeaseAsync();
        var world = await SeedWorldAsync(lease);

        var results = await Task.WhenAll(
            Task.Run(() => DeleteAsync(lease, world.All, world.Manager)),
            Task.Run(() => DeleteAsync(lease, [.. world.All.Reverse()], world.OtherManager))
        );

        Assert.All(results, result => Assert.Empty(result.Kept));
        // Each order is recorded once, by whoever got there first.
        Assert.Equal(7, results.Sum(result => result.DeletedCount));
    }

    [Fact]
    public async Task The_check_describes_the_selected_orders()
    {
        await using var lease = await fixture.CreateDatabaseLeaseAsync();
        var world = await SeedWorldAsync(lease);
        await using (var context = lease.CreateDbContext())
        {
            // Given up half way: nobody is picking it, but picking has started.
            await context
                .OrderLines.Where(line => line.OrderId == world.Released.Id)
                .ExecuteUpdateAsync(set =>
                    set.SetProperty(line => line.PickOutcome, PickOutcome.Picked)
                        .SetProperty(line => line.PickOutcomeRecordedByEmployeeId, world.Picker.Id)
                        .SetProperty(line => line.PickOutcomeRecordedAt, Recorded)
                );
            await context
                .Orders.Where(order => order.Id == world.Picked.Id)
                .ExecuteUpdateAsync(set =>
                    set.SetProperty(order => order.FulfillmentType, FulfillmentType.InStorePickup)
                );
        }

        var check = await CheckAsync(lease, world.All);

        Assert.Equal(Now, check.AsOf);
        Assert.Equal(1, check.OrderCounts[FulfillmentType.InStorePickup]);
        Assert.Equal(6, check.OrderCounts[FulfillmentType.Shipping]);
        Assert.False(check.IsEveryOrder);
        Assert.Equal(2, check.ClaimedCount);
        Assert.Equal(
            [world.Picker.Id, world.OtherPicker.Id],
            check.Pickers.Select(picker => picker.EmployeeId).Order()
        );
        Assert.Equal(1, check.WithUnresolvedIssueCount);
        Assert.Equal(1, check.StartedCount);
        Assert.Equal(2, check.FinishedCount);
    }

    [Fact]
    public async Task The_check_knows_every_order_is_selected_and_ignores_deleted_ones()
    {
        await using var lease = await fixture.CreateDatabaseLeaseAsync();
        var world = await SeedWorldAsync(lease);
        await DeleteAsync(lease, world.Touched, world.Manager);

        var every = await CheckAsync(lease, [world.Untouched, world.Late, world.Claimed]);
        var one = await CheckAsync(lease, [world.Late]);

        Assert.True(every.IsEveryOrder);
        Assert.Equal(2, every.OrderCounts.Values.Sum());
        Assert.Equal(0, every.ClaimedCount);
        Assert.False(one.IsEveryOrder);
    }

    private static Task<OrderDeletionCheck> CheckAsync(
        SqlServerDatabaseLease lease,
        IEnumerable<Order> orders
    ) =>
        NewService(lease).CheckAsync([.. orders.Select(order => order.Id)], CancellationToken.None);

    private static async Task<OrderDeletion> DeleteAsync(
        SqlServerDatabaseLease lease,
        IEnumerable<Order> orders,
        Employee manager,
        DateTimeOffset? asOf = null
    ) =>
        (
            await NewService(lease)
                .DeleteAsync(
                    [.. orders.Select(order => order.Id)],
                    manager.Id,
                    asOf ?? Now,
                    CancellationToken.None
                )
        )!;

    private static OrderDeletionService NewService(SqlServerDatabaseLease lease) =>
        new(
            new OrderDeletionRepository(lease.CreateDbContext()),
            new FixedTimeProvider(Now),
            NullLogger<OrderDeletionService>.Instance
        );

    private sealed record World(
        Employee Picker,
        Employee OtherPicker,
        Employee Manager,
        Employee OtherManager,
        Order Untouched,
        Order Claimed,
        Order ClaimedWithoutStamp,
        Order Released,
        Order Picked,
        Order WithIssue,
        Order Packed,
        Order Late
    )
    {
        public IReadOnlyList<Order> Touched =>
            [Claimed, ClaimedWithoutStamp, Released, Picked, WithIssue, Packed];

        /// <summary>Every order but <see cref="Late"/>.</summary>
        public IReadOnlyList<Order> All => [Untouched, .. Touched];
    }

    private static async Task<World> SeedWorldAsync(SqlServerDatabaseLease lease)
    {
        await using var context = lease.CreateDbContext();
        var picker = NewEmployee("deletionpicker", EmployeeRole.Picker);
        var otherPicker = NewEmployee("deletionpicker2", EmployeeRole.Picker);
        var packer = NewEmployee("deletionpacker", EmployeeRole.Picker);
        var manager = NewEmployee("deletionmanager", EmployeeRole.ManagerAdmin);
        var otherManager = NewEmployee("deletionmanager2", EmployeeRole.ManagerAdmin);
        context.Employees.AddRange(picker, otherPicker, packer, manager, otherManager);
        await context.SaveChangesAsync();

        var asOf = Now.AddMinutes(-5);

        var untouched = NewOrder("DELETION-UNTOUCHED", OrderStatus.Ready, asOf.AddHours(-1));
        untouched.OrderLines.Add(Line("Untouched Card"));

        var claimed = NewOrder("DELETION-CLAIMED", OrderStatus.InProgress, asOf.AddHours(-2));
        claimed.ClaimedByEmployeeId = picker.Id;
        claimed.ClaimedAt = Recorded;
        claimed.FirstClaimedAt = Recorded;
        claimed.OrderLines.Add(Line("Claimed Card"));

        // Claimed before FirstClaimedAt was recorded.
        var claimedWithoutStamp = NewOrder(
            "DELETION-CLAIMED-NO-STAMP",
            OrderStatus.InProgress,
            asOf.AddHours(-2)
        );
        claimedWithoutStamp.ClaimedByEmployeeId = otherPicker.Id;
        claimedWithoutStamp.ClaimedAt = Recorded;
        claimedWithoutStamp.OrderLines.Add(Line("Claimed No Stamp Card"));

        var released = NewOrder("DELETION-RELEASED", OrderStatus.Ready, asOf.AddHours(-3));
        released.FirstClaimedAt = Recorded;
        released.OrderLines.Add(Line("Released Card"));

        var picked = NewOrder("DELETION-PICKED", OrderStatus.Picked, asOf.AddHours(-4));
        picked.FirstClaimedAt = Recorded;
        picked.OrderLines.Add(Line("Picked Card", PickOutcome.Picked, picker.Id));

        var withIssue = NewOrder("DELETION-ISSUE", OrderStatus.NeedsAttention, asOf);
        withIssue.FirstClaimedAt = Recorded;
        var issueLine = Line("Issue Card", PickOutcome.HasIssue, picker.Id);
        withIssue.OrderLines.Add(issueLine);

        var packed = NewOrder("DELETION-PACKED", OrderStatus.Packed, asOf.AddHours(-5));
        packed.FirstClaimedAt = Recorded;
        packed.PackedAt = Recorded;
        packed.PackedByEmployeeId = packer.Id;
        packed.OrderLines.Add(Line("Packed Card", PickOutcome.Picked, picker.Id));

        // Imported after asOf but before now.
        var late = NewOrder("DELETION-LATE", OrderStatus.Ready, asOf.AddMinutes(1));
        late.OrderLines.Add(Line("Late Card"));

        context.Orders.AddRange(
            untouched,
            claimed,
            claimedWithoutStamp,
            released,
            picked,
            withIssue,
            packed,
            late
        );
        await context.SaveChangesAsync();

        var issue = new PickingIssue
        {
            OrderLineId = issueLine.Id,
            IssueType = PickingIssueType.CardNotFound,
            ReportedByEmployeeId = picker.Id,
            ReportedAt = Recorded,
        };
        context.PickingIssues.Add(issue);
        foreach (var order in new[] { untouched, claimed, packed, late })
        {
            context.OrderPackingSlips.Add(
                new OrderPackingSlip
                {
                    OrderId = order.Id,
                    Content = [1, 2, 3],
                    StoredAt = Recorded,
                }
            );
        }
        context.PackingSlipAccesses.AddRange(
            new PackingSlipAccess
            {
                OrderId = packed.Id,
                EmployeeId = packer.Id,
                RetrievedAt = Recorded,
            },
            new PackingSlipAccess
            {
                OrderId = packed.Id,
                EmployeeId = packer.Id,
                RetrievedAt = Recorded.AddMinutes(1),
            }
        );
        await context.SaveChangesAsync();
        issueLine.CurrentPickingIssueId = issue.Id;
        await context.SaveChangesAsync();

        return new World(
            picker,
            otherPicker,
            manager,
            otherManager,
            untouched,
            claimed,
            claimedWithoutStamp,
            released,
            picked,
            withIssue,
            packed,
            late
        );
    }

    private sealed record OrderRow(
        string? CustomerName,
        OrderStatus Status,
        int? ClaimedByEmployeeId,
        DateTimeOffset? ClaimedAt,
        DateTimeOffset? FirstClaimedAt,
        DateTimeOffset? PackedAt,
        int? PackedByEmployeeId,
        DateTimeOffset? DeletedAt,
        int? DeletedByEmployeeId
    );

    private static async Task<OrderRow> RowAsync(SqlServerDatabaseLease lease, int orderId)
    {
        await using var context = lease.CreateDbContext();
        return await context
            .Orders.IgnoreQueryFilters()
            .AsNoTracking()
            .Where(order => order.Id == orderId)
            .Select(order => new OrderRow(
                order.CustomerName,
                order.Status,
                order.ClaimedByEmployeeId,
                order.ClaimedAt,
                order.FirstClaimedAt,
                order.PackedAt,
                order.PackedByEmployeeId,
                order.DeletedAt,
                order.DeletedByEmployeeId
            ))
            .SingleAsync();
    }

    private static async Task<bool> SlipExistsAsync(SqlServerDatabaseLease lease, int orderId)
    {
        await using var context = lease.CreateDbContext();
        return await context
            .OrderPackingSlips.IgnoreQueryFilters()
            .AnyAsync(slip => slip.OrderId == orderId);
    }

    private static async Task<int> AccessCountAsync(SqlServerDatabaseLease lease, int orderId)
    {
        await using var context = lease.CreateDbContext();
        return await context
            .PackingSlipAccesses.IgnoreQueryFilters()
            .CountAsync(access => access.OrderId == orderId);
    }

    private static Employee NewEmployee(string username, EmployeeRole role) =>
        new()
        {
            Username = username,
            NormalizedUsername = username.ToUpperInvariant(),
            DisplayName = username,
            PinHash = "hash",
            Role = role,
            CreatedAt = Recorded,
        };

    private static Order NewOrder(
        string tcgplayerOrderId,
        OrderStatus status,
        DateTimeOffset importedAt
    ) =>
        new()
        {
            TcgplayerOrderId = tcgplayerOrderId,
            FulfillmentType = FulfillmentType.Shipping,
            Status = status,
            CustomerName = "Test Name",
            ImportedAt = importedAt,
        };

    private static OrderLine Line(
        string productName,
        PickOutcome? outcome = null,
        int? employeeId = null
    ) =>
        new()
        {
            RawDescription = $"{productName} - 001/100 - Near Mint",
            ProductLine = "Magic",
            ProductName = productName,
            Set = "Test Set",
            Condition = "Near Mint",
            Quantity = 1,
            PickOutcome = outcome,
            PickOutcomeRecordedByEmployeeId = outcome is null ? null : employeeId,
            PickOutcomeRecordedAt = outcome is null ? null : Recorded,
        };

    private sealed class FixedTimeProvider(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }
}
