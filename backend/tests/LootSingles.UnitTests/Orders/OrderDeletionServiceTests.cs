using LootSingles.Application.Orders;
using LootSingles.UnitTests.CardCatalog;
using Microsoft.Extensions.Logging;

namespace LootSingles.UnitTests.Orders;

public sealed class OrderDeletionServiceTests
{
    private static readonly DateTimeOffset Now = new(2026, 10, 10, 15, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task DeleteAsync_LogsWhoAndHowMany_AndNothingElse()
    {
        var repository = new FakeRepository
        {
            Deletion = new OrderDeletion(2, [new KeptOrder(5, "SYN-0005-A1", null, "Sam")]),
        };
        var (service, logger) = NewService(repository);

        var result = await service.DeleteAsync([3, 4, 5], managerId: 7, Now, default);

        Assert.Same(repository.Deletion, result);
        var entry = Assert.Single(logger.Entries);
        Assert.Equal(LogLevel.Information, entry.Level);
        Assert.Equal("Manager 7 deleted 2 orders; 1 kept.", entry.Message);
        Assert.Equal(
            ["DeletedCount", "KeptCount", "ManagerId"],
            entry.Fields.Keys.Where(key => key != "{OriginalFormat}").Order()
        );
    }

    [Fact]
    public async Task DeleteAsync_WithATimeInTheFuture_IsRefusedAndTouchesNothing()
    {
        // It would delete orders claimed after the manager was told about them.
        var repository = new FakeRepository();
        var (service, logger) = NewService(repository);

        Assert.Null(await service.DeleteAsync([3], 7, Now.AddTicks(1), default));

        Assert.False(repository.DeleteCalled);
        Assert.Empty(logger.Entries);
    }

    private static (OrderDeletionService Service, CapturingLogger Logger) NewService(
        FakeRepository repository
    )
    {
        var logger = new CapturingLogger();
        return (new OrderDeletionService(repository, new FakeTimeProvider(Now), logger), logger);
    }

    private sealed class FakeRepository : IOrderDeletionRepository
    {
        public OrderDeletion Deletion { get; init; } = new(0, []);
        public bool DeleteCalled { get; private set; }

        public Task<OrderDeletion> DeleteAsync(
            IReadOnlyCollection<int> orderIds,
            int actorEmployeeId,
            DateTimeOffset now,
            DateTimeOffset asOf,
            CancellationToken cancellationToken
        )
        {
            DeleteCalled = true;
            return Task.FromResult(Deletion);
        }

        public Task<OrderDeletionCheck> CheckAsync(
            IReadOnlyCollection<int> orderIds,
            DateTimeOffset asOf,
            CancellationToken cancellationToken
        ) => throw new NotSupportedException();
    }

    private sealed record LogEntry(
        LogLevel Level,
        string Message,
        IReadOnlyDictionary<string, object?> Fields
    );

    private sealed class CapturingLogger : ILogger<OrderDeletionService>
    {
        public List<LogEntry> Entries { get; } = [];

        public IDisposable? BeginScope<TState>(TState state)
            where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(
            LogLevel logLevel,
            EventId eventId,
            TState state,
            Exception? exception,
            Func<TState, Exception?, string> formatter
        ) =>
            Entries.Add(
                new LogEntry(
                    logLevel,
                    formatter(state, exception),
                    (state as IEnumerable<KeyValuePair<string, object?>> ?? []).ToDictionary(
                        p => p.Key,
                        p => p.Value
                    )
                )
            );
    }
}
