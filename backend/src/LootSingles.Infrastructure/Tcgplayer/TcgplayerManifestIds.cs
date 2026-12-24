namespace LootSingles.Infrastructure.Tcgplayer;

/// <summary>
/// The ids each import resolves by name from the order manifest (call #3): the statuses the store
/// can choose to import, the configured order types, and the delivery type that marks an in-store
/// pickup.
/// </summary>
public sealed record TcgplayerManifestIds(
    int ReadyToShip,
    int Processing,
    int Received,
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
