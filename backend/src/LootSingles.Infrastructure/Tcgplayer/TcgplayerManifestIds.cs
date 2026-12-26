using LootSingles.Domain.Orders;

namespace LootSingles.Infrastructure.Tcgplayer;

/// <summary>
/// The ids each import resolves by name from the order manifest (call #3): the statuses the store
/// can choose to import, the ones that close an order already here, the configured order types, and
/// the delivery type that marks an in-store pickup.
/// </summary>
/// <param name="ClosingOrderStatuses">What each closing order status means, for shipping.</param>
/// <param name="ClosingPickupStatuses">What each closing pickup status means, for pickups.</param>
public sealed record TcgplayerManifestIds(
    int ReadyToShip,
    int Processing,
    int Received,
    IReadOnlyDictionary<int, CloseReason> ClosingOrderStatuses,
    IReadOnlyDictionary<int, CloseReason> ClosingPickupStatuses,
    IReadOnlyList<int> OrderTypeIds,
    int InStorePickupDeliveryTypeId
);

/// <summary>
/// The filters of an order search. Each narrows only some orders and lets the rest through, so
/// all three are always sent and none may be empty (research.md §3).
/// </summary>
public sealed record TcgplayerSearchFilters(
    IReadOnlyList<int> OrderStatusIds,
    IReadOnlyList<int> PickupStatusIds,
    IReadOnlyList<int> OrderTypeIds
);
