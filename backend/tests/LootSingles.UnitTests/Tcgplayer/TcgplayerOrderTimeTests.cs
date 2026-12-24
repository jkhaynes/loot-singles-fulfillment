using System.Text.Json;
using LootSingles.Infrastructure.Tcgplayer;

namespace LootSingles.UnitTests.Tcgplayer;

/// <summary>023: the one place TCGplayer's order date becomes the customer order time.</summary>
public sealed class TcgplayerOrderTimeTests
{
    [Theory]
    [InlineData("\"2026-10-05T14:30:00\"")]
    [InlineData("\"2026-10-05T14:30:00Z\"")]
    [InlineData("\"2026-10-05T10:30:00-04:00\"")]
    public void A_date_without_a_zone_is_read_as_UTC_and_a_stated_offset_is_honoured(string json)
    {
        var time = TcgplayerOrderTime.Read(JsonDocument.Parse(json).RootElement);

        Assert.Equal(new DateTimeOffset(2026, 10, 5, 14, 30, 0, TimeSpan.Zero), time);
        Assert.Equal(TimeSpan.Zero, time!.Value.Offset);
    }

    [Theory]
    [InlineData("null")]
    [InlineData("\"\"")]
    [InlineData("\"not a date\"")]
    [InlineData("\"0001-01-01T00:00:00\"")]
    [InlineData("20261005")]
    [InlineData("{}")]
    public void An_unusable_date_is_no_time(string json) =>
        Assert.Null(TcgplayerOrderTime.Read(JsonDocument.Parse(json).RootElement));

    [Fact]
    public void A_missing_date_is_no_time() => Assert.Null(TcgplayerOrderTime.Read(null));
}
