namespace LootSingles.Domain.Orders;

/// <summary>Why an update from TCGplayer took an order off the working lists (023).</summary>
public enum CloseReason
{
    /// <summary>Shipped, delivered, ready for pickup or picked up on TCGplayer.</summary>
    Finished = 1,

    /// <summary>Cancelled on TCGplayer.</summary>
    Cancelled = 2,
}
