using LootSingles.Application.Orders;
using LootSingles.Domain.Orders;
using Microsoft.EntityFrameworkCore;

namespace LootSingles.Infrastructure.Persistence;

/// <summary>
/// Order soft delete (021 research R7, 023). One conditional update marks the orders, the same
/// compare-and-swap as a claim (<see cref="OrderRepository"/>), so a claim and a delete of one
/// order serialize on the row lock and exactly one of them succeeds.
/// </summary>
/// <remarks>
/// The <c>DeletedAt == null</c> part of every condition comes from the <c>Order</c> query filters,
/// which also hide a closed order nobody holds: it has left the lists, so it can't be selected.
/// </remarks>
public sealed class OrderDeletionRepository(LootSinglesDbContext context) : IOrderDeletionRepository
{
    public async Task<OrderDeletionCheck> CheckAsync(
        IReadOnlyCollection<int> orderIds,
        DateTimeOffset asOf,
        CancellationToken cancellationToken
    )
    {
        var orders = await context
            .Orders.AsNoTracking()
            .Where(order => orderIds.Contains(order.Id))
            .Select(order => new
            {
                order.FulfillmentType,
                order.Status,
                order.ClaimedByEmployeeId,
                ClaimedByName = order.ClaimedByEmployee!.DisplayName,
                HasIssue = order.OrderLines.Any(line => line.PickOutcome == PickOutcome.HasIssue),
                HasOutcome = order.OrderLines.Any(line => line.PickOutcome != null),
            })
            .ToListAsync(cancellationToken);
        var allOrdersCount = await context.Orders.CountAsync(cancellationToken);

        var claimed = orders.Where(order => order.ClaimedByEmployeeId is not null).ToList();
        var finished = orders.Count(order =>
            order.Status is OrderStatus.Picked or OrderStatus.Packed
        );
        // Each of these is said on its own, so a started order is one nothing else describes.
        var started = orders.Count(order =>
            order.HasOutcome
            && !order.HasIssue
            && order.ClaimedByEmployeeId is null
            && order.Status is not (OrderStatus.Picked or OrderStatus.Packed)
        );

        return new OrderDeletionCheck(
            asOf,
            Enum.GetValues<FulfillmentType>()
                .ToDictionary(
                    type => type,
                    type => orders.Count(order => order.FulfillmentType == type)
                ),
            IsEveryOrder: orders.Count == allOrdersCount,
            claimed.Count,
            [
                .. claimed
                    .Select(order => new OrderPicker(
                        order.ClaimedByEmployeeId!.Value,
                        order.ClaimedByName
                    ))
                    .Distinct(),
            ],
            WithUnresolvedIssueCount: orders.Count(order => order.HasIssue),
            StartedCount: started,
            FinishedCount: finished
        );
    }

    public async Task<OrderDeletion> DeleteAsync(
        IReadOnlyCollection<int> orderIds,
        int actorEmployeeId,
        DateTimeOffset now,
        DateTimeOffset asOf,
        CancellationToken cancellationToken
    )
    {
        // Sorted, so two managers deleting the same orders ask for them in the same order. That
        // makes a deadlock unlikely; SQL Server decides the order it locks them in.
        int[] ids = [.. orderIds.Order()];

        await using var transaction = await context.Database.BeginTransactionAsync(
            cancellationToken
        );

        var deletedCount = await context
            .Orders.Where(order =>
                ids.Contains(order.Id)
                && (
                    order.ClaimedByEmployeeId == null
                    || order.ClaimedAt == null
                    || order.ClaimedAt <= asOf
                )
            )
            .ExecuteUpdateAsync(
                setters =>
                    setters
                        .SetProperty(order => order.DeletedAt, now)
                        .SetProperty(order => order.DeletedByEmployeeId, actorEmployeeId)
                        .SetProperty(order => order.CustomerName, (string?)null),
                cancellationToken
            );

        // Still visible, so the update left them: claimed after the manager was told.
        var kept = await context
            .Orders.Where(order => ids.Contains(order.Id))
            .OrderBy(order => order.Id)
            .Select(order => new KeptOrder(
                order.Id,
                order.TcgplayerOrderId,
                order.CustomerName,
                order.ClaimedByEmployee!.DisplayName
            ))
            .ToListAsync(cancellationToken);

        // Only the deleted ones: an order kept, or closed meanwhile, keeps its slip.
        await context
            .OrderPackingSlips.IgnoreQueryFilters()
            .Where(slip =>
                context
                    .Orders.IgnoreQueryFilters()
                    .Any(order =>
                        ids.Contains(order.Id)
                        && order.Id == slip.OrderId
                        && order.DeletedAt != null
                    )
            )
            .ExecuteDeleteAsync(cancellationToken);

        await transaction.CommitAsync(cancellationToken);
        return new OrderDeletion(deletedCount, kept);
    }
}
