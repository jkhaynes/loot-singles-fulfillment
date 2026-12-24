namespace LootSingles.Application.Orders;

public interface IOrderDeletionRepository
{
    Task<OrderDeletionCheck> CheckAsync(
        IReadOnlyCollection<int> orderIds,
        DateTimeOffset asOf,
        CancellationToken cancellationToken
    );

    /// <summary>
    /// Soft-deletes the orders, except any whose current claim began after <paramref name="asOf"/>.
    /// </summary>
    Task<OrderDeletion> DeleteAsync(
        IReadOnlyCollection<int> orderIds,
        int actorEmployeeId,
        DateTimeOffset now,
        DateTimeOffset asOf,
        CancellationToken cancellationToken
    );
}
