using Microsoft.Extensions.Configuration;

namespace LootSingles.Infrastructure.Tcgplayer;

/// <summary>
/// Settings for the TCGplayer API import (feature 020, contracts/configuration.md; amended by
/// feature 022). Bound by hand and validated at startup, like <c>LockoutOptions</c>. The gateway key
/// only ever comes from user secrets or deployment configuration, never from a checked-in
/// appsettings file. Settings retired by feature 022 (the TCGplayer keys and access token,
/// <c>CallsPerMinute</c> and <c>BaseUrl</c>) are never read, so a leftover one changes nothing.
/// </summary>
public sealed class TcgplayerOptions
{
    public const string SectionName = "Tcgplayer";

    public string? StoreKey { get; init; }

    /// <summary>
    /// Address of Loot's TCGplayer gateway (feature 022, contracts/configuration.md). Absolute and
    /// https, or null when not set.
    /// </summary>
    public Uri? GatewayUrl { get; init; }

    /// <summary>The key that identifies this app to the gateway. A secret; never logged.</summary>
    public string? GatewayKey { get; init; }

    /// <summary>Order status names that make a shipped order open (FR-004).</summary>
    public IReadOnlyList<string> OpenOrderStatuses { get; init; } = ["Processing", "Ready To Ship"];

    /// <summary>Pickup status names that make an in-store pickup order open (FR-004).</summary>
    public IReadOnlyList<string> OpenPickupStatuses { get; init; } = ["Received"];

    /// <summary>Order type names that can be open (FR-004); Direct orders are not.</summary>
    public IReadOnlyList<string> OrderTypes { get; init; } = ["Normal"];
    public int PageSize { get; init; } = 50;
    public string CollectorNumberField { get; init; } = "Number";
    public string RarityField { get; init; } = "Rarity";
    public string ApiVersion { get; init; } = "v1.39.0";

    /// <summary>
    /// True only when the gateway address and key are both present. When false the app still starts
    /// and PDF import keeps working; "Get new orders" reports not configured without calling out.
    /// </summary>
    public bool IsConfigured => GatewayUrl is not null && !string.IsNullOrWhiteSpace(GatewayKey);

    /// <summary>Binds the <c>Tcgplayer</c> section and throws if a value is invalid.</summary>
    public static TcgplayerOptions FromConfiguration(IConfiguration configuration)
    {
        var section = configuration.GetSection(SectionName);
        var defaults = new TcgplayerOptions();

        var options = new TcgplayerOptions
        {
            StoreKey = NullIfBlank(section[nameof(StoreKey)]),
            GatewayUrl = ReadGatewayUrl(section[nameof(GatewayUrl)]),
            GatewayKey = NullIfBlank(section[nameof(GatewayKey)]),
            OpenOrderStatuses = ReadNames(
                section,
                nameof(OpenOrderStatuses),
                defaults.OpenOrderStatuses
            ),
            OpenPickupStatuses = ReadNames(
                section,
                nameof(OpenPickupStatuses),
                defaults.OpenPickupStatuses
            ),
            OrderTypes = ReadNames(section, nameof(OrderTypes), defaults.OrderTypes),
            PageSize = ReadInt(section, nameof(PageSize), defaults.PageSize),
            CollectorNumberField =
                NullIfBlank(section[nameof(CollectorNumberField)]) ?? defaults.CollectorNumberField,
            RarityField = NullIfBlank(section[nameof(RarityField)]) ?? defaults.RarityField,
            ApiVersion = NullIfBlank(section[nameof(ApiVersion)]) ?? defaults.ApiVersion,
        };

        // Paging asks for PageSize at a time; below one it could never make progress.
        if (options.PageSize < 1)
        {
            throw new InvalidOperationException("Tcgplayer:PageSize must be at least 1.");
        }

        return options;
    }

    // A list key that is absent takes its default. One that is present must name something: an
    // empty filter could mean "every order", which is never what an import wants.
    private static IReadOnlyList<string> ReadNames(
        IConfigurationSection section,
        string key,
        IReadOnlyList<string> fallback
    )
    {
        var list = section.GetSection(key);
        var entries = list.GetChildren().ToList();
        if (entries.Count == 0)
        {
            // A single value (Tcgplayer__OpenOrderStatuses=... without __0) is not a list. Taking
            // the defaults here would hide that the setting had no effect.
            return string.IsNullOrWhiteSpace(list.Value)
                ? fallback
                : throw new InvalidOperationException(
                    $"Tcgplayer:{key} is a list. Set each name as its own entry, for example "
                        + $"Tcgplayer__{key}__0 (or Tcgplayer:{key}:0 in a JSON file)."
                );
        }

        var names = entries
            .Select(child => child.Value)
            .Where(value => !string.IsNullOrWhiteSpace(value))
            .Select(value => value!)
            .ToList();
        return names.Count > 0
            ? names
            : throw new InvalidOperationException($"Tcgplayer:{key} must name at least one value.");
    }

    private static Uri? ReadGatewayUrl(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            return null;
        }

        return Uri.TryCreate(raw, UriKind.Absolute, out var url) && url.Scheme == Uri.UriSchemeHttps
            ? url
            : throw new InvalidOperationException(
                "Tcgplayer:GatewayUrl must be an absolute https URL."
            );
    }

    private static string? NullIfBlank(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value;

    private static int ReadInt(IConfigurationSection section, string key, int fallback)
    {
        var raw = section[key];
        if (string.IsNullOrWhiteSpace(raw))
        {
            return fallback;
        }

        return int.TryParse(raw, out var parsed)
            ? parsed
            : throw new InvalidOperationException($"Tcgplayer:{key} must be a whole number.");
    }
}
