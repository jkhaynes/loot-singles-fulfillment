using LootSingles.Application.Dashboard;
using LootSingles.Domain.Orders;
using Microsoft.EntityFrameworkCore;

namespace LootSingles.Infrastructure.Persistence;

public sealed class DashboardRepository(LootSinglesDbContext context) : IDashboardRepository
{
    /// <summary>How many people Home names before leaving the rest to the Orders list.</summary>
    private const int NamedPickers = 2;

    private IQueryable<Order> Orders => context.Orders.AsNoTracking();

    public async Task<DashboardData> GetAsync(
        int employeeId,
        CancellationToken cancellationToken
    ) =>
        new(
            await Orders.AnyAsync(cancellationToken),
            new Dictionary<FulfillmentType, ReadyOrders>
            {
                [FulfillmentType.InStorePickup] = await GetReadyAsync(
                    FulfillmentType.InStorePickup,
                    cancellationToken
                ),
                [FulfillmentType.Shipping] = await GetReadyAsync(
                    FulfillmentType.Shipping,
                    cancellationToken
                ),
            },
            await GetNeedingAttentionAsync(cancellationToken),
            await GetBeingPickedAsync(cancellationToken),
            await Orders.WaitingToBePacked().CountAsync(cancellationToken),
            await GetActiveClaimAsync(employeeId, cancellationToken)
        );

    private async Task<ReadyOrders> GetReadyAsync(
        FulfillmentType type,
        CancellationToken cancellationToken
    )
    {
        var ready = Orders.ReadyToPick(type);
        var next = await ready
            .OldestFirst()
            .Select(order => new
            {
                order.Id,
                order.TcgplayerOrderId,
                order.CustomerName,
                order.OrderedAt,
                CardCount = order.OrderLines.Sum(line => line.Quantity),
                Sets = order.OrderLines.Select(line => line.Set).ToList(),
            })
            .FirstOrDefaultAsync(cancellationToken);

        return new ReadyOrders(
            await ready.CountAsync(cancellationToken),
            next is null
                ? null
                : new NextOrder(
                    next.Id,
                    next.TcgplayerOrderId,
                    next.CustomerName,
                    type,
                    next.OrderedAt,
                    next.CardCount,
                    [.. next.Sets.Distinct().Order()]
                )
        );
    }

    private async Task<OrdersNeedingAttention> GetNeedingAttentionAsync(
        CancellationToken cancellationToken
    )
    {
        var flagged = Orders.Where(order => order.Status == OrderStatus.NeedsAttention);
        return new OrdersNeedingAttention(
            await flagged.CountAsync(cancellationToken),
            await flagged
                .OldestFirst()
                .Select(order => new
                {
                    order.TcgplayerOrderId,
                    order.CustomerName,
                    Line = order
                        .OrderLines.Where(line => line.PickOutcome != PickOutcome.Picked)
                        // A reported issue says more than a product nobody looked at.
                        .OrderBy(line => line.PickOutcome == null)
                        .ThenBy(line => line.Id)
                        .Select(line => new
                        {
                            line.ProductName,
                            IssueType = line.CurrentPickingIssue == null
                                ? (PickingIssueType?)null
                                : line.CurrentPickingIssue.IssueType,
                        })
                        .FirstOrDefault(),
                })
                .Select(order => new FlaggedOrder(
                    order.TcgplayerOrderId,
                    order.CustomerName,
                    order.Line!.ProductName,
                    order.Line!.IssueType
                ))
                .FirstOrDefaultAsync(cancellationToken)
        );
    }

    private async Task<OrdersBeingPicked> GetBeingPickedAsync(CancellationToken cancellationToken)
    {
        var claimed = Orders.Where(order => order.ClaimedByEmployeeId != null);
        return new OrdersBeingPicked(
            await claimed.CountAsync(cancellationToken),
            await claimed
                .OldestFirst()
                .Take(NamedPickers)
                .Select(order => new OrderBeingPicked(
                    order.ClaimedByEmployeeId!.Value,
                    order.ClaimedByEmployee!.DisplayName,
                    order.TcgplayerOrderId,
                    order.CustomerName
                ))
                .ToListAsync(cancellationToken)
        );
    }

    /// <summary>
    /// Keyed on <see cref="Order.ClaimedByEmployeeId"/> alone, never on a set of statuses: an
    /// order keeps its claim when an issue is reported or when it is fully picked, so it may be
    /// in Needs Attention or Picked while still held (016-mobile-picking FR-026).
    ///
    /// One claim per employee is enforced server-side (013-order-claiming), so at most one row
    /// can match; <c>SingleOrDefault</c> rather than <c>FirstOrDefault</c> so a violation of
    /// that rule surfaces instead of being silently hidden by picking an arbitrary order.
    /// </summary>
    private Task<HeldOrder?> GetActiveClaimAsync(
        int employeeId,
        CancellationToken cancellationToken
    ) =>
        Orders
            .Where(order => order.ClaimedByEmployeeId == employeeId)
            .Select(order => new HeldOrder(
                order.Id,
                order.TcgplayerOrderId,
                order.CustomerName,
                order.FulfillmentType,
                order.OrderLines.Sum(line => line.Quantity),
                order
                    .OrderLines.Where(line => line.PickOutcome == PickOutcome.Picked)
                    .Sum(line => line.Quantity)
            ))
            .SingleOrDefaultAsync(cancellationToken);
}
