using LootSingles.Domain.Orders;

namespace LootSingles.Application.Orders;

public sealed record OrderListItem(
    int OrderId,
    string TcgplayerOrderId,
    string? CustomerName,
    OrderStatus Status,
    FulfillmentType FulfillmentType,
    int CardCount,
    DateTimeOffset? OrderedAt,
    int? ClaimedByEmployeeId = null,
    string? ClaimedByEmployeeName = null
);
