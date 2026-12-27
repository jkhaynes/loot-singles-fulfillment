using LootSingles.Domain.Orders;

namespace LootSingles.Application.Dashboard;

/// <summary>What Home shows (023), and the counts in the navigation.</summary>
/// <param name="HasOrders">Whether the store has any order at all, whatever its status.</param>
/// <param name="ReadyToPick">One entry for every type, also when it has nothing ready.</param>
/// <param name="ActiveClaim">
/// The order the signed-in employee already holds, or null. Never another employee's.
/// </param>
public sealed record DashboardData(
    bool HasOrders,
    IReadOnlyDictionary<FulfillmentType, ReadyOrders> ReadyToPick,
    OrdersNeedingAttention NeedsAttention,
    OrdersBeingPicked BeingPicked,
    int WaitingToBePacked,
    HeldOrder? ActiveClaim
)
{
    /// <summary>The types the store's import settings bring in.</summary>
    public IReadOnlyList<FulfillmentType> ImportedTypes { get; init; } = [];
}

public sealed record ReadyOrders(int Count, NextOrder? Next);

public sealed record NextOrder(
    int OrderId,
    string TcgplayerOrderId,
    string? CustomerName,
    FulfillmentType FulfillmentType,
    DateTimeOffset? OrderedAt,
    int CardCount,
    IReadOnlyList<string> Sets
);

public sealed record OrdersNeedingAttention(int Count, FlaggedOrder? First);

/// <summary>An order that needs attention, and the first product that is why.</summary>
/// <param name="IssueType">Null when nobody looked at the product.</param>
public sealed record FlaggedOrder(
    string TcgplayerOrderId,
    string? CustomerName,
    string? ProductName,
    PickingIssueType? IssueType
);

/// <param name="First">The first few, for a glance. <see cref="Count"/> counts them all.</param>
public sealed record OrdersBeingPicked(int Count, IReadOnlyList<OrderBeingPicked> First);

public sealed record OrderBeingPicked(
    int EmployeeId,
    string EmployeeName,
    string TcgplayerOrderId,
    string? CustomerName
);

public sealed record HeldOrder(
    int OrderId,
    string TcgplayerOrderId,
    string? CustomerName,
    FulfillmentType FulfillmentType,
    int CardCount,
    int PulledCount
);
