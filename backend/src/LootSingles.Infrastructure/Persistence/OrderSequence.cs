using LootSingles.Domain.Orders;

namespace LootSingles.Infrastructure.Persistence;

internal static class OrderSequence
{
    /// <summary>
    /// The order list (023): the longest-waiting customer first, and picked and packed orders last.
    /// Orders with no known order time come before the rest, by import time. The order number
    /// breaks ties, so the sequence is always the same.
    /// </summary>
    public static IOrderedQueryable<Order> OldestFirstFinishedLast(this IQueryable<Order> orders) =>
        orders
            .OrderBy(order =>
                order.Status == OrderStatus.Picked || order.Status == OrderStatus.Packed
            )
            .ThenBy(order => order.OrderedAt != null)
            .ThenBy(order => order.OrderedAt ?? order.ImportedAt)
            .ThenBy(order => order.TcgplayerOrderId);
}
