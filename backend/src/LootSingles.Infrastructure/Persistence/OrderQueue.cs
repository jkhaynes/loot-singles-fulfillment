using LootSingles.Domain.Orders;

namespace LootSingles.Infrastructure.Persistence;

/// <summary>Which orders wait to be picked, and in what order (023).</summary>
internal static class OrderQueue
{
    public static IQueryable<Order> ReadyToPick(
        this IQueryable<Order> orders,
        FulfillmentType type
    ) =>
        orders.Where(order =>
            order.Status == OrderStatus.Ready
            && order.ClaimedByEmployeeId == null
            && order.FulfillmentType == type
        );

    /// <summary>
    /// The longest-waiting customer first. Orders with no known order time come before the rest,
    /// by import time. The order number breaks ties, so the sequence is always the same.
    /// </summary>
    public static IOrderedQueryable<Order> OldestFirst(this IQueryable<Order> orders) =>
        orders.OrderBy(order => order.OrderedAt != null).ThenByAge();

    /// <summary>The order list: oldest first, with picked and packed orders at the end.</summary>
    public static IOrderedQueryable<Order> OldestFirstFinishedLast(this IQueryable<Order> orders) =>
        orders
            .OrderBy(order =>
                order.Status == OrderStatus.Picked || order.Status == OrderStatus.Packed
            )
            .ThenBy(order => order.OrderedAt != null)
            .ThenByAge();

    private static IOrderedQueryable<Order> ThenByAge(this IOrderedQueryable<Order> orders) =>
        orders
            .ThenBy(order => order.OrderedAt ?? order.ImportedAt)
            .ThenBy(order => order.TcgplayerOrderId);
}
