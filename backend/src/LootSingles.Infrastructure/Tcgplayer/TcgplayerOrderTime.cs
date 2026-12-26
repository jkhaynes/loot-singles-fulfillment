using System.Globalization;
using System.Text.Json;

namespace LootSingles.Infrastructure.Tcgplayer;

/// <summary>
/// The one place TCGplayer's <c>orderedOn</c> becomes the time the customer ordered (023).
/// </summary>
/// <remarks>
/// <b>Assumption, for a person to check before release:</b> TCGplayer's documentation doesn't say
/// which time zone the date uses. A date that states no offset is read as UTC. Compare one order's
/// time in this app with the seller portal: if it is off by whole hours, the date is in another
/// zone, and only this method needs to change.
/// </remarks>
public static class TcgplayerOrderTime
{
    /// <returns>The time in UTC, or null when the date is missing or unusable.</returns>
    public static DateTimeOffset? Read(JsonElement? orderedOn) =>
        orderedOn is { ValueKind: JsonValueKind.String } date
        && DateTimeOffset.TryParse(
            date.GetString(),
            CultureInfo.InvariantCulture,
            DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal,
            out var time
        )
        // 0001-01-01 is how .NET services write "no date".
        && time.Year > 1
            ? time
            : null;
}
