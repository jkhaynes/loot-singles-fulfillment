namespace LootSingles.Application.Import;

public sealed record ImportProgressUpdate(
    int OrdersDetected,
    int OrdersProcessed,
    int SucceededCount,
    int FailedCount,
    bool IsComplete,
    ImportAttempt ImportAttempt
)
{
    /// <summary>
    /// The orders already here that an update from TCGplayer closed. A PDF closes none.
    /// </summary>
    public IReadOnlyList<ClosedOrder> Closed { get; init; } = [];

    /// <summary>How many closed orders came back because they are open on TCGplayer again.</summary>
    public int ReopenedCount { get; init; }
}
