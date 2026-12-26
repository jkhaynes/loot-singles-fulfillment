using LootSingles.Domain.Orders;

namespace LootSingles.Application.Import;

/// <summary>
/// Which TCGplayer orders the store imports (023). The store has one saved set of choices. A
/// manager changes it, and it applies from the next import.
/// </summary>
public sealed class ImportSettings
{
    /// <summary>The key of the only row. The migration creates it.</summary>
    public const int OnlyId = 1;

    public int Id { get; init; } = OnlyId;

    /// <summary>Shipping orders in TCGplayer's Ready To Ship.</summary>
    public required bool ReadyToShip { get; init; }

    /// <summary>Shipping orders in TCGplayer's Processing.</summary>
    public required bool Processing { get; init; }

    /// <summary>In-store pickups in TCGplayer's Received.</summary>
    public required bool Received { get; init; }

    public bool HasAnyChosen => ReadyToShip || Processing || Received;

    /// <summary>The types that come in under these choices.</summary>
    public IReadOnlyList<FulfillmentType> ImportedTypes =>
        [
            .. Received ? [FulfillmentType.InStorePickup] : Array.Empty<FulfillmentType>(),
            .. ReadyToShip || Processing
                ? [FulfillmentType.Shipping]
                : Array.Empty<FulfillmentType>(),
        ];
}
