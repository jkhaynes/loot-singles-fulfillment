namespace LootSingles.Infrastructure.Tcgplayer;

/// <summary>
/// The ids each import resolves from the order manifest (call #3) for the configured open order
/// statuses, open pickup statuses and order types, which the order search sends together as its
/// filters, plus the delivery type that marks an in-store pickup order. The search still returns
/// pickup orders in an open pickup status, and the feed skips them (FR-004, research.md §3).
/// </summary>
public sealed record TcgplayerOpenOrderIds(
    IReadOnlyList<int> OrderStatusIds,
    IReadOnlyList<int> PickupStatusIds,
    IReadOnlyList<int> OrderTypeIds,
    int InStorePickupDeliveryTypeId
);
