namespace LootSingles.Infrastructure.Tcgplayer;

/// <summary>
/// Counts the requests this process sends to the TCGplayer gateway (feature 022, research R8), so
/// a run can report how many calls it made. A singleton shared by every request; thread-safe.
/// </summary>
public sealed class TcgplayerCallCounter
{
    private long _count;

    /// <summary>Requests sent to the gateway so far.</summary>
    public long Count => Interlocked.Read(ref _count);

    /// <summary>Records one request sent to the gateway.</summary>
    public void Increment() => Interlocked.Increment(ref _count);
}
