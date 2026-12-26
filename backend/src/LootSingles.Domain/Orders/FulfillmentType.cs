namespace LootSingles.Domain.Orders;

/// <summary>
/// How an order reaches its customer (023). Every order has one, and there is no "unknown". Not
/// TCGplayer's own "order type", which means Normal or Direct.
/// </summary>
/// <remarks>Stored as an integer. No value is 0, so an unset one can't pass for a real type.</remarks>
public enum FulfillmentType
{
    /// <summary>The customer collects it at the store.</summary>
    InStorePickup = 1,

    /// <summary>It is packed and shipped to the customer.</summary>
    Shipping = 2,
}
