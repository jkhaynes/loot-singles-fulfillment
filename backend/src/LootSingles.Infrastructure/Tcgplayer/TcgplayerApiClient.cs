using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using LootSingles.Application.Import;
using LootSingles.Domain.Orders;

namespace LootSingles.Infrastructure.Tcgplayer;

/// <summary>
/// The typed client for TCGplayer calls #2–#8 in contracts/tcgplayer-upstream.md: store key,
/// manifest, order search, order details, order items, SKUs and products. Every request is a GET
/// on a path relative to the versioned gateway address that <c>AddTcgplayer</c> sets, so the
/// User-Agent, the gateway key and priority, and the per-attempt timeout always apply (feature
/// 022, contracts/gateway-calls.md). It fetches and pages only; the translator turns what it
/// returns into candidates.
///
/// HTTP outcomes become a <see cref="TcgplayerFeedException"/> (research.md §10). No request or
/// response body is ever logged or put into an exception message.
/// </summary>
public sealed class TcgplayerApiClient
{
    /// <summary>Catalog lookups batch at most this many ids per request (research.md §6).</summary>
    public const int CatalogBatchSize = 50;

    private readonly HttpClient _http;
    private readonly TcgplayerOptions _options;
    private readonly TcgplayerStoreKeyCache _storeKeyCache;

    public TcgplayerApiClient(
        HttpClient http,
        TcgplayerOptions options,
        TcgplayerStoreKeyCache storeKeyCache
    )
    {
        ArgumentNullException.ThrowIfNull(http);
        ArgumentNullException.ThrowIfNull(options);
        ArgumentNullException.ThrowIfNull(storeKeyCache);
        // Paging asks for PageSize at a time; a limit below one could never make progress.
        ArgumentOutOfRangeException.ThrowIfLessThan(options.PageSize, 1, "Tcgplayer:PageSize");

        _http = http;
        _options = options;
        _storeKeyCache = storeKeyCache;
    }

    // The manifest's names for what this application treats specially. Constants, not
    // configuration: which statuses to import is chosen in the application (023).
    private const string ReadyToShipStatus = "Ready To Ship";
    private const string ProcessingStatus = "Processing";
    private const string ReceivedPickupStatus = "Received";
    private const string InStorePickupDeliveryType = "InStorePickup";

    private static readonly (string Name, CloseReason Reason)[] ClosingOrderStatuses =
    [
        ("Shipped", CloseReason.Finished),
        ("Delivered", CloseReason.Finished),
        ("Cancelled", CloseReason.Cancelled),
    ];

    private static readonly (string Name, CloseReason Reason)[] ClosingPickupStatuses =
    [
        ("Ready for Pickup", CloseReason.Finished),
        ("Picked Up", CloseReason.Finished),
        ("Cancelled", CloseReason.Cancelled),
    ];

    /// <summary>
    /// <c>Tcgplayer:StoreKey</c> when configured; otherwise call #2, made once per process.
    /// </summary>
    public Task<string> GetStoreKeyAsync(CancellationToken cancellationToken) =>
        _options.StoreKey is { } configured
            ? Task.FromResult(configured)
            : _storeKeyCache.GetAsync(ResolveStoreKeyAsync, cancellationToken);

    /// <summary>
    /// Call #3: resolves the statuses that can be imported or that close an order, the configured
    /// order types and the in-store pickup delivery type to ids, matching each name exactly. Any name the manifest
    /// lacks is <see cref="TcgplayerFeedFailure.ResponseInvalid"/>, naming every missing one; the
    /// import never falls back to searching every order.
    /// </summary>
    public async Task<TcgplayerManifestIds> GetManifestIdsAsync(CancellationToken cancellationToken)
    {
        var storeKey = await StorePathAsync(cancellationToken).ConfigureAwait(false);
        var response = await GetAsync<TcgplayerOrderManifest>(
                $"{storeKey}/orders/manifest",
                "The order manifest",
                notFoundMeansEmpty: false,
                cancellationToken
            )
            .ConfigureAwait(false);
        var manifest = response.Results is [{ } row, ..]
            ? row
            : throw Invalid("The order manifest is empty.");

        var missing = new List<string>();
        var ids = new TcgplayerManifestIds(
            Resolve(manifest.OrderStatusTypes, ReadyToShipStatus, "order status", missing),
            Resolve(manifest.OrderStatusTypes, ProcessingStatus, "order status", missing),
            Resolve(
                manifest.OrderPickupStatusTypes,
                ReceivedPickupStatus,
                "pickup status",
                missing
            ),
            ResolveClosing(
                manifest.OrderStatusTypes,
                ClosingOrderStatuses,
                "order status",
                missing
            ),
            ResolveClosing(
                manifest.OrderPickupStatusTypes,
                ClosingPickupStatuses,
                "pickup status",
                missing
            ),
            _options
                .OrderTypes.Select(name =>
                    Resolve(
                        manifest.OrderTypes,
                        name,
                        "order type",
                        missing,
                        $" (check Tcgplayer:{nameof(TcgplayerOptions.OrderTypes)})"
                    )
                )
                .Distinct()
                .ToList(),
            Resolve(
                manifest.OrderDeliveryTypes,
                InStorePickupDeliveryType,
                "delivery type",
                missing
            )
        );

        return missing.Count == 0
            ? ids
            : throw Invalid("The order manifest has no " + string.Join("; no ", missing) + ".");
    }

    // The name's id. A name the list lacks is added to missing, and the 0 returned is never used.
    private static int Resolve(
        IReadOnlyList<TcgplayerManifestType>? types,
        string name,
        string what,
        List<string> missing,
        string hint = ""
    )
    {
        if (FindId(types, name) is { } id)
            return id;

        missing.Add($"{what} named '{name}'{hint}");
        return 0;
    }

    private static Dictionary<int, CloseReason> ResolveClosing(
        IReadOnlyList<TcgplayerManifestType>? types,
        IEnumerable<(string Name, CloseReason Reason)> statuses,
        string what,
        List<string> missing
    )
    {
        var reasons = new Dictionary<int, CloseReason>();
        foreach (var (name, reason) in statuses)
            reasons[Resolve(types, name, what, missing)] = reason;
        return reasons;
    }

    private static int? FindId(IReadOnlyList<TcgplayerManifestType>? types, string name) =>
        types
            ?.FirstOrDefault(type =>
                type is { Id: not null } && string.Equals(type.Name, name, StringComparison.Ordinal)
            )
            ?.Id;

    /// <summary>
    /// Call #4, paged: the searched order numbers, each once, in the order first seen. The order
    /// status, pickup status and order type filters are always sent together: each is partial
    /// (it narrows only some orders and returns the rest unfiltered), and only all three keep
    /// out every order that is not open. The feed skips orders of a type the store has turned off
    /// (research.md §3).
    /// </summary>
    public async Task<IReadOnlyList<string>> SearchOrderNumbersAsync(
        TcgplayerSearchFilters filters,
        CancellationToken cancellationToken
    )
    {
        ArgumentNullException.ThrowIfNull(filters);
        // An empty filter could mean "every order"; that is never what an import wants.
        if (
            filters.OrderStatusIds.Count == 0
            || filters.PickupStatusIds.Count == 0
            || filters.OrderTypeIds.Count == 0
        )
        {
            throw new ArgumentException(
                "Each search filter needs at least one id.",
                nameof(filters)
            );
        }

        var storeKey = await StorePathAsync(cancellationToken).ConfigureAwait(false);
        var query =
            $"orderStatusIds={IdList(filters.OrderStatusIds)}"
            + $"&pickupStatusIds={IdList(filters.PickupStatusIds)}"
            + $"&orderTypeIds={IdList(filters.OrderTypeIds)}";
        var (numbers, _) = await GetAllPagesAsync<string?>(
                offset => $"{storeKey}/orders?{query}&{Page(offset)}",
                "The order search",
                cancellationToken
            )
            .ConfigureAwait(false);

        return numbers.Any(string.IsNullOrWhiteSpace)
            ? throw Invalid("The order search returned a blank order number.")
            // Offset paging can return a number twice if orders move between page requests.
            : numbers.Select(number => number!).Distinct(StringComparer.Ordinal).ToList();
    }

    /// <summary>
    /// Call #5, in batches of <c>PageSize</c>. Binds only the order number, delivery type, statuses,
    /// order date, <c>productCount</c> and the customer's name; no other customer, shipping or value
    /// field is read. An
    /// order TCGplayer doesn't know is simply not in the result, also when a whole batch is
    /// answered 404.
    /// </summary>
    public async Task<IReadOnlyList<TcgplayerOrderDetails>> GetOrderDetailsAsync(
        IReadOnlyList<string> orderNumbers,
        CancellationToken cancellationToken
    )
    {
        ArgumentNullException.ThrowIfNull(orderNumbers);
        var details = new List<TcgplayerOrderDetails>();
        if (orderNumbers.Count == 0)
        {
            return details;
        }

        var storeKey = await StorePathAsync(cancellationToken).ConfigureAwait(false);
        foreach (var batch in orderNumbers.Chunk(_options.PageSize))
        {
            var response = await GetAsync<TcgplayerOrderDetails>(
                    $"{storeKey}/orders/{string.Join(',', batch.Select(Uri.EscapeDataString))}",
                    "The order details",
                    notFoundMeansEmpty: true,
                    cancellationToken
                )
                .ConfigureAwait(false);
            details.AddRange(
                response.Results ?? throw Invalid("The order details response has no results.")
            );
        }

        return details;
    }

    /// <summary>
    /// Call #6, paged: every item of one order and the <c>totalItems</c> (lines) it reported.
    /// </summary>
    public async Task<TcgplayerOrderItems> GetOrderItemsAsync(
        string orderNumber,
        CancellationToken cancellationToken
    )
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(orderNumber);
        var storeKey = await StorePathAsync(cancellationToken).ConfigureAwait(false);
        var escaped = Uri.EscapeDataString(orderNumber);
        var (items, totalItems) = await GetAllPagesAsync<TcgplayerOrderItem>(
                offset =>
                    $"{storeKey}/orders/{escaped}/items?includeItemDetails=true&{Page(offset)}",
                $"The items of order '{orderNumber}'",
                cancellationToken
            )
            .ConfigureAwait(false);
        return new TcgplayerOrderItems(items, totalItems);
    }

    /// <summary>
    /// Call #7, in batches of 50 distinct ids. A SKU absent from the results (listed in
    /// <c>errors</c>, or its batch answered 404) is simply not in the returned map.
    /// </summary>
    public Task<IReadOnlyDictionary<int, TcgplayerSku>> GetSkusAsync(
        IEnumerable<int> skuIds,
        CancellationToken cancellationToken
    ) =>
        GetCatalogAsync<TcgplayerSku>(
            skuIds,
            ids => $"catalog/skus/{ids}",
            sku => sku.SkuId,
            "The SKU lookup",
            cancellationToken
        );

    /// <summary>
    /// Call #8, in batches of 50 distinct ids, with extended fields (collector number, rarity).
    /// A product absent from the results is not found.
    /// </summary>
    public Task<IReadOnlyDictionary<int, TcgplayerProduct>> GetProductsAsync(
        IEnumerable<int> productIds,
        CancellationToken cancellationToken
    ) =>
        GetCatalogAsync<TcgplayerProduct>(
            productIds,
            ids => $"catalog/products/{ids}?getExtendedFields=true",
            product => product.ProductId,
            "The product lookup",
            cancellationToken
        );

    private async Task<string> ResolveStoreKeyAsync(CancellationToken cancellationToken)
    {
        var response = await GetAsync<TcgplayerStoreSelf>(
                "stores/self",
                "The store lookup",
                notFoundMeansEmpty: false,
                cancellationToken
            )
            .ConfigureAwait(false);
        return response.Results is [{ Key: { } key }, ..]
            ? key
            : throw Invalid("The store lookup returned no store key.");
    }

    private async Task<string> StorePathAsync(CancellationToken cancellationToken) =>
        "stores/"
        + Uri.EscapeDataString(await GetStoreKeyAsync(cancellationToken).ConfigureAwait(false));

    private static string IdList(IEnumerable<int> ids) =>
        string.Join(',', ids.Select(id => id.ToString(CultureInfo.InvariantCulture)));

    private string Page(int offset) =>
        string.Create(CultureInfo.InvariantCulture, $"offset={offset}&limit={_options.PageSize}");

    // research.md §4: advance by the number of results actually returned until totalItems, and
    // treat an empty page before then as a malformed response so the loop can never spin.
    private async Task<(List<T> Results, int TotalItems)> GetAllPagesAsync<T>(
        Func<int, string> pathAt,
        string what,
        CancellationToken cancellationToken
    )
    {
        var results = new List<T>();
        while (true)
        {
            var response = await GetAsync<T>(
                    pathAt(results.Count),
                    what,
                    notFoundMeansEmpty: false,
                    cancellationToken
                )
                .ConfigureAwait(false);
            if (response.TotalItems is not { } totalItems || totalItems < 0)
            {
                throw Invalid($"{what} response has no totalItems.");
            }

            var page = response.Results ?? throw Invalid($"{what} response has no results.");
            results.AddRange(page);
            if (results.Count >= totalItems)
            {
                return (results, totalItems);
            }

            if (page.Count == 0)
            {
                throw Invalid(
                    $"{what} stalled: an empty page at offset {results.Count} of {totalItems}."
                );
            }
        }
    }

    private async Task<IReadOnlyDictionary<int, T>> GetCatalogAsync<T>(
        IEnumerable<int> ids,
        Func<string, string> pathFor,
        Func<T, int?> idOf,
        string what,
        CancellationToken cancellationToken
    )
    {
        ArgumentNullException.ThrowIfNull(ids);
        var found = new Dictionary<int, T>();
        foreach (var batch in ids.Distinct().Chunk(CatalogBatchSize))
        {
            var joined = string.Join(
                ',',
                batch.Select(id => id.ToString(CultureInfo.InvariantCulture))
            );
            var response = await GetAsync<T>(
                    pathFor(joined),
                    what,
                    notFoundMeansEmpty: true,
                    cancellationToken
                )
                .ConfigureAwait(false);
            foreach (var row in response.Results ?? [])
            {
                // A row without an id identifies nothing, so it counts as not found.
                if (row is not null && idOf(row) is { } id)
                {
                    found.TryAdd(id, row);
                }
            }
        }

        return found;
    }

    private async Task<TcgplayerResponse<T>> GetAsync<T>(
        string relativePath,
        string what,
        bool notFoundMeansEmpty,
        CancellationToken cancellationToken
    )
    {
        try
        {
            using var response = await _http
                .GetAsync(relativePath, cancellationToken)
                .ConfigureAwait(false);

            if (notFoundMeansEmpty && response.StatusCode == HttpStatusCode.NotFound)
            {
                return new TcgplayerResponse<T> { Results = [] };
            }

            ThrowForStatus(
                response.StatusCode,
                what,
                await ReadGatewayRefusalAsync(response, cancellationToken).ConfigureAwait(false)
            );

            TcgplayerResponse<T>? body;
            try
            {
                // Web defaults: member names match case-insensitively (R28 relies on this).
                body = await response
                    .Content.ReadFromJsonAsync<TcgplayerResponse<T>>(
                        JsonSerializerOptions.Web,
                        cancellationToken
                    )
                    .ConfigureAwait(false);
            }
            catch (JsonException)
            {
                // The JsonException is not attached: its message can quote part of the body.
                throw Invalid($"{what} response could not be read.");
            }
            catch (NotSupportedException)
            {
                throw Invalid($"{what} response is not JSON.");
            }

            return body ?? throw Invalid($"{what} response was empty.");
        }
        catch (OperationCanceledException exception)
            when (!cancellationToken.IsCancellationRequested)
        {
            throw new TcgplayerFeedException(
                TcgplayerFeedFailure.Unavailable,
                $"{what} timed out.",
                exception
            );
        }
        catch (HttpRequestException exception)
        {
            throw new TcgplayerFeedException(
                TcgplayerFeedFailure.Unavailable,
                $"{what} could not reach TCGplayer.",
                exception
            );
        }
    }

    // contracts/gateway-calls.md, "Answers to feed failure": the gateway's own refusals.
    private static readonly Dictionary<
        string,
        (GatewayRefusal Refusal, TcgplayerFeedFailure Failure)
    > GatewayCodes = new(StringComparer.Ordinal)
    {
        ["unknown_app_key"] = (GatewayRefusal.UnknownAppKey, TcgplayerFeedFailure.AccessRefused),
        ["path_not_allowed"] = (GatewayRefusal.PathNotAllowed, TcgplayerFeedFailure.AccessRefused),
        ["priority_not_allowed"] = (
            GatewayRefusal.PriorityNotAllowed,
            TcgplayerFeedFailure.AccessRefused
        ),
        ["tcgplayer_auth_refused"] = (
            GatewayRefusal.TcgplayerAuthRefused,
            TcgplayerFeedFailure.AccessRefused
        ),
        ["queue_full"] = (GatewayRefusal.QueueFull, TcgplayerFeedFailure.Unavailable),
        ["queue_timeout"] = (GatewayRefusal.QueueTimeout, TcgplayerFeedFailure.Unavailable),
        ["shutting_down"] = (GatewayRefusal.ShuttingDown, TcgplayerFeedFailure.Unavailable),
        ["tcgplayer_unreachable"] = (
            GatewayRefusal.TcgplayerUnreachable,
            TcgplayerFeedFailure.Unavailable
        ),
    };

    private const int MaxProblemBodyBytes = 4096;

    // The cap bounds the parse, not the transfer: HttpClient has already buffered the body.
    // Only a non-success answer with Content-Type application/problem+json is looked at, at most
    // 4 KB of it, and only its top-level string member "code". Anything else (a larger body, a
    // read or parse error, a missing or unknown code) is no refusal, and the status decides.
    private static async Task<(
        GatewayRefusal Refusal,
        TcgplayerFeedFailure Failure
    )?> ReadGatewayRefusalAsync(HttpResponseMessage response, CancellationToken cancellationToken)
    {
        if (
            response.IsSuccessStatusCode
            || !string.Equals(
                response.Content.Headers.ContentType?.MediaType,
                "application/problem+json",
                StringComparison.OrdinalIgnoreCase
            )
        )
        {
            return null;
        }

        try
        {
            await using var stream = await response
                .Content.ReadAsStreamAsync(cancellationToken)
                .ConfigureAwait(false);
            var buffer = new byte[MaxProblemBodyBytes + 1];
            var length = 0;
            int read;
            while (
                length < buffer.Length
                && (
                    read = await stream
                        .ReadAsync(buffer.AsMemory(length), cancellationToken)
                        .ConfigureAwait(false)
                ) > 0
            )
            {
                length += read;
            }

            if (length > MaxProblemBodyBytes)
            {
                return null;
            }

            using var document = JsonDocument.Parse(buffer.AsMemory(0, length));
            return
                document.RootElement is { ValueKind: JsonValueKind.Object } root
                && root.TryGetProperty("code", out var code)
                && code.ValueKind == JsonValueKind.String
                && code.GetString() is { } wire
                && GatewayCodes.TryGetValue(wire, out var mapped)
                ? mapped
                : null;
        }
        catch (Exception exception)
            when (exception
                    is JsonException
                        or IOException
                        or HttpRequestException
                        or InvalidOperationException
                        or NotSupportedException
            )
        {
            return null;
        }
    }

    private static void ThrowForStatus(
        HttpStatusCode status,
        string what,
        (GatewayRefusal Refusal, TcgplayerFeedFailure Failure)? refusal
    )
    {
        var code = (int)status;
        if (code is >= 200 and < 300)
        {
            return;
        }

        var failure =
            refusal?.Failure
            ?? status switch
            {
                HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden =>
                    TcgplayerFeedFailure.AccessRefused,
                HttpStatusCode.TooManyRequests => TcgplayerFeedFailure.Unavailable,
                _ when code >= 500 => TcgplayerFeedFailure.Unavailable,
                _ => TcgplayerFeedFailure.ResponseInvalid,
            };
        throw new TcgplayerFeedException(
            failure,
            string.Create(CultureInfo.InvariantCulture, $"{what} was answered with HTTP {code}."),
            gatewayRefusal: refusal?.Refusal
        );
    }

    private static TcgplayerFeedException Invalid(string message) =>
        new(TcgplayerFeedFailure.ResponseInvalid, message);
}
