using LootSingles.Domain.Orders;

namespace LootSingles.Application.Orders;

/// <summary>Somebody picking one of the orders about to be deleted.</summary>
public sealed record OrderPicker(int EmployeeId, string DisplayName);

/// <summary>
/// What a manager is told before deleting orders (023). <see cref="AsOf"/> is the server's time and
/// goes back with the delete request: an order claimed after it is kept.
/// </summary>
public sealed record OrderDeletionCheck(
    DateTimeOffset AsOf,
    /// <summary>How many of the orders still exist, for each type.</summary>
    IReadOnlyDictionary<FulfillmentType, int> OrderCounts,
    bool IsEveryOrder,
    int ClaimedCount,
    IReadOnlyList<OrderPicker> Pickers,
    int WithUnresolvedIssueCount,
    /// <summary>Partly picked, with nobody picking now.</summary>
    int StartedCount,
    /// <summary>Picked or packed.</summary>
    int FinishedCount
);

/// <summary>An order that was not deleted because somebody claimed it after the check.</summary>
public sealed record KeptOrder(
    int OrderId,
    string TcgplayerOrderId,
    string? CustomerName,
    string? ClaimedByEmployeeName
);

/// <summary>
/// <see cref="DeletedCount"/> is what this request deleted. An order in neither number was already
/// deleted by someone else, which is not an error.
/// </summary>
public sealed record OrderDeletion(int DeletedCount, IReadOnlyList<KeptOrder> Kept);
