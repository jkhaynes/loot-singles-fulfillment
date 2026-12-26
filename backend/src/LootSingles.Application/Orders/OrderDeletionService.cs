using Microsoft.Extensions.Logging;

namespace LootSingles.Application.Orders;

/// <summary>Manager/Admin order deletion (021, 023). The role check is the controller's.</summary>
public sealed class OrderDeletionService(
    IOrderDeletionRepository repository,
    TimeProvider timeProvider,
    ILogger<OrderDeletionService> logger
)
{
    public Task<OrderDeletionCheck> CheckAsync(
        IReadOnlyCollection<int> orderIds,
        CancellationToken cancellationToken
    ) => repository.CheckAsync(orderIds, timeProvider.GetUtcNow(), cancellationToken);

    /// <summary>
    /// <paramref name="asOf"/> is the time the check gave. Null when it is in the future, which no
    /// check gives and which would delete orders claimed since.
    /// </summary>
    public async Task<OrderDeletion?> DeleteAsync(
        IReadOnlyCollection<int> orderIds,
        int managerId,
        DateTimeOffset asOf,
        CancellationToken cancellationToken
    )
    {
        var now = timeProvider.GetUtcNow();
        if (asOf > now)
        {
            return null;
        }

        var deletion = await repository.DeleteAsync(
            orderIds,
            managerId,
            now,
            asOf,
            cancellationToken
        );

        logger.LogInformation(
            "Manager {ManagerId} deleted {DeletedCount} orders; {KeptCount} kept.",
            managerId,
            deletion.DeletedCount,
            deletion.Kept.Count
        );
        return deletion;
    }
}
