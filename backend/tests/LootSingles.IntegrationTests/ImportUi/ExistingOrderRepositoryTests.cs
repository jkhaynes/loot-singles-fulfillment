using LootSingles.Application.Import;
using LootSingles.Domain.Employees;
using LootSingles.Domain.Orders;
using LootSingles.Infrastructure.Persistence;
using LootSingles.IntegrationTests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Xunit.Abstractions;

namespace LootSingles.IntegrationTests.ImportUi;

/// <summary>023: a picker claims an order while an update is closing it.</summary>
[Collection(SqlServerTestCollection.Name)]
public sealed class ExistingOrderRepositoryTests(
    SqlServerContainerFixture fixture,
    ITestOutputHelper output
)
{
    [Fact]
    public async Task A_claim_racing_a_closure_either_fails_or_is_reported_as_the_holder()
    {
        const int iterations = 20;
        await using var lease = await fixture.CreateDatabaseLeaseAsync();
        var claimWins = 0;
        for (var iteration = 0; iteration < iterations; iteration++)
        {
            var picker = new Employee
            {
                Username = $"racepicker{iteration}",
                NormalizedUsername = $"RACEPICKER{iteration}",
                DisplayName = $"Race Picker {iteration}",
                PinHash = "not-a-real-hash",
                Role = EmployeeRole.Picker,
                IsActive = true,
                CreatedAt = DateTimeOffset.UtcNow,
            };
            var order = new Order
            {
                TcgplayerOrderId = $"RACE-CLOSE-{iteration}",
                FulfillmentType = FulfillmentType.Shipping,
                Status = OrderStatus.Ready,
                CustomerName = "Test Name",
                ImportedAt = DateTimeOffset.UtcNow,
            };
            await using (var seed = lease.CreateDbContext())
            {
                seed.AddRange(picker, order);
                await seed.SaveChangesAsync();
            }

            await using var claimContext = lease.CreateDbContext();
            await using var closeContext = lease.CreateDbContext();
            // Open both connections first, so the race is between the statements.
            await claimContext.Database.OpenConnectionAsync();
            await closeContext.Database.OpenConnectionAsync();

            var start = new TaskCompletionSource(
                TaskCreationOptions.RunContinuationsAsynchronously
            );
            var claimTask = Task.Run(async () =>
            {
                await start.Task;
                return await new OrderRepository(claimContext).ClaimSpecificAsync(
                    order.Id,
                    picker.Id,
                    CancellationToken.None
                );
            });
            var closeTask = Task.Run(async () =>
            {
                await start.Task;
                return await new ExistingOrderRepository(closeContext).ApplyAsync(
                    [
                        new TcgplayerOrderState(
                            order.TcgplayerOrderId,
                            FulfillmentType.Shipping,
                            OrderedAt: null,
                            CustomerName: null,
                            CloseReason.Cancelled
                        ),
                    ],
                    DateTimeOffset.UtcNow,
                    CancellationToken.None
                );
            });
            start.SetResult();
            await Task.WhenAll(claimTask, closeTask);

            var claimed = (await claimTask).Succeeded;
            claimWins += claimed ? 1 : 0;
            var closed = Assert.Single((await closeTask).Closed);
            Assert.Equal(claimed ? picker.Id : null, closed.ClaimedByEmployeeId);
            Assert.Equal(claimed ? picker.DisplayName : null, closed.ClaimedByEmployeeName);
            await using var read = lease.CreateDbContext();
            var row = await read
                .Orders.IgnoreQueryFilters()
                .SingleAsync(candidate => candidate.Id == order.Id);
            Assert.NotNull(row.ClosedAt);
            Assert.Equal(claimed ? picker.Id : null, row.ClaimedByEmployeeId);
            // Hidden, it has no name; still being picked, it does (026).
            Assert.Equal(claimed ? "Test Name" : null, row.CustomerName);
            // Listed only while someone holds it.
            Assert.Equal(
                claimed,
                await read.Orders.AnyAsync(candidate => candidate.Id == order.Id)
            );
        }

        output.WriteLine($"Claim won {claimWins} of {iterations}.");
    }

    // 026: whichever is first, the later of the two sees that the order is both closed and free.
    [Fact]
    public async Task A_release_racing_a_closure_never_leaves_a_hidden_order_with_a_name()
    {
        await using var lease = await fixture.CreateDatabaseLeaseAsync();
        var closureWins = 0;
        const int iterations = 20;
        for (var iteration = 0; iteration < iterations; iteration++)
        {
            var picker = new Employee
            {
                Username = $"releasepicker{iteration}",
                NormalizedUsername = $"RELEASEPICKER{iteration}",
                DisplayName = $"Release Picker {iteration}",
                PinHash = "not-a-real-hash",
                Role = EmployeeRole.Picker,
                IsActive = true,
                CreatedAt = DateTimeOffset.UtcNow,
            };
            var order = new Order
            {
                TcgplayerOrderId = $"RACE-RELEASE-{iteration}",
                FulfillmentType = FulfillmentType.Shipping,
                Status = OrderStatus.InProgress,
                CustomerName = "Test Name",
                ImportedAt = DateTimeOffset.UtcNow,
                ClaimedByEmployee = picker,
                ClaimedAt = DateTimeOffset.UtcNow,
            };
            await using (var seed = lease.CreateDbContext())
            {
                seed.Add(order);
                await seed.SaveChangesAsync();
            }

            await using var releaseContext = lease.CreateDbContext();
            await using var closeContext = lease.CreateDbContext();
            await releaseContext.Database.OpenConnectionAsync();
            await closeContext.Database.OpenConnectionAsync();
            var start = new TaskCompletionSource(
                TaskCreationOptions.RunContinuationsAsynchronously
            );
            var releaseTask = Task.Run(async () =>
            {
                await start.Task;
                return await new OrderRepository(releaseContext).ReleaseAsync(
                    order.Id,
                    picker.Id,
                    isFinished: false,
                    CancellationToken.None
                );
            });
            var closeTask = Task.Run(async () =>
            {
                await start.Task;
                return await new ExistingOrderRepository(closeContext).ApplyAsync(
                    [
                        new TcgplayerOrderState(
                            order.TcgplayerOrderId,
                            FulfillmentType.Shipping,
                            OrderedAt: null,
                            CustomerName: "Test Name",
                            CloseReason.Finished
                        ),
                    ],
                    DateTimeOffset.UtcNow,
                    CancellationToken.None
                );
            });
            start.SetResult();
            await Task.WhenAll(releaseTask, closeTask);

            Assert.True((await releaseTask).Succeeded);
            closureWins += Assert.Single((await closeTask).Closed).ClaimedByEmployeeId is null
                ? 0
                : 1;
            await using var read = lease.CreateDbContext();
            var row = await read
                .Orders.IgnoreQueryFilters()
                .SingleAsync(candidate => candidate.Id == order.Id);
            Assert.NotNull(row.ClosedAt);
            Assert.Null(row.ClaimedByEmployeeId);
            Assert.Null(row.CustomerName);
        }

        output.WriteLine($"The closure came first in {closureWins} of {iterations}.");
    }
}
