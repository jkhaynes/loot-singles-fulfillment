using LootSingles.Application.Import;
using LootSingles.Domain.Orders;

namespace LootSingles.Infrastructure.Tcgplayer;

/// <summary>
/// The Infrastructure implementation of <see cref="ITcgplayerOrderFeed"/>: composes
/// <see cref="TcgplayerApiClient"/> (what to ask TCGplayer) with <see cref="TcgplayerOrderTranslator"/>
/// (what the answer means). Call order follows contracts/tcgplayer-upstream.md: manifest,
/// search and the searched orders' details, to list the open orders; then, for the orders asked
/// for, details, each order's items, and the SKU and product lookups shared by all of them.
///
/// Open orders: the search sends the order status, pickup status and order type filters together.
/// No filter leaves out a whole type, so listing drops the orders of a type the store has turned
/// off by the delivery type in their details, before they are detected, counted or reported. It also
/// drops one whose own status says it is finished or cancelled, which would otherwise come back the
/// moment it was closed. An order whose delivery type can't be read stays listed and has
/// no type, so the import rejects it alone: never silently skipped, never imported on a guess.
///
/// Failure scope (research.md section 10): a data problem confined to one order (its items body is
/// unreadable or its items stall, or TCGplayer returned no details or delivery type for it) becomes
/// that order's
/// <see cref="OrderCandidate.RejectedBySource"/>, so its siblings still import. Anything that is
/// not about one order's data (unreachable, refused, not configured, or an unreadable search,
/// manifest, details or catalog response) propagates as the attempt-wide
/// <see cref="TcgplayerFeedException"/>.
/// </summary>
public sealed class TcgplayerOrderFeed(
    TcgplayerApiClient client,
    TcgplayerOptions options,
    TcgplayerCallCounter counter
) : ITcgplayerOrderFeed
{
    // One feed serves one import, so its manifest is read once.
    private TcgplayerManifestIds? _ids;

    public long CallCount => counter.Count;

    public int PageSize => options.PageSize;

    public async Task<IReadOnlyList<string>> GetOpenOrderNumbersAsync(
        ImportSettings settings,
        CancellationToken cancellationToken
    )
    {
        ArgumentNullException.ThrowIfNull(settings);
        ThrowIfNotConfigured();
        var ids = await GetIdsAsync(cancellationToken);
        var searched = await client.SearchOrderNumbersAsync(
            SearchFilters(settings, ids),
            cancellationToken
        );
        var detailsByNumber = await GetDetailsByNumberAsync(searched, cancellationToken);
        return searched
            .Where(number =>
                !detailsByNumber.TryGetValue(number, out var details)
                || (IsTypeImported(details, settings, ids) && ClosedBecause(details, ids) is null)
            )
            .ToList();
    }

    public async Task<IReadOnlyList<TcgplayerOrderState>> GetOrderStatesAsync(
        IReadOnlyList<string> orderNumbers,
        CancellationToken cancellationToken
    )
    {
        ArgumentNullException.ThrowIfNull(orderNumbers);
        ThrowIfNotConfigured();
        // Also with no orders to ask about: a missing name must stop the update before it starts.
        var ids = await GetIdsAsync(cancellationToken);
        var detailsByNumber = await GetDetailsByNumberAsync(orderNumbers, cancellationToken);
        return
        [
            .. detailsByNumber.Select(order => new TcgplayerOrderState(
                order.Key,
                TcgplayerOrderTranslator.FulfillmentTypeOf(
                    order.Value,
                    ids.InStorePickupDeliveryTypeId
                ),
                TcgplayerOrderTime.Read(order.Value.OrderedOn),
                order.Value.CustomerName,
                ClosedBecause(order.Value, ids)
            )),
        ];
    }

    // A pickup is judged by its pickup status and any other order by its order status. Without a
    // delivery type there is no telling which one counts.
    private static CloseReason? ClosedBecause(
        TcgplayerOrderDetails details,
        TcgplayerManifestIds ids
    )
    {
        if (details.OrderDeliveryTypeId is null)
            return null;

        var (status, reasons) =
            details.OrderDeliveryTypeId == ids.InStorePickupDeliveryTypeId
                ? (details.OrderPickupStatusTypeId, ids.ClosingPickupStatuses)
                : (details.OrderStatusTypeId, ids.ClosingOrderStatuses);
        return status is { } id && reasons.TryGetValue(id, out var reason) ? reason : null;
    }

    // Turning a type off never drops its filter: TCGplayer would then return every past order of
    // that type. The filter still names a status, and IsTypeImported leaves those orders out.
    private static TcgplayerSearchFilters SearchFilters(
        ImportSettings settings,
        TcgplayerManifestIds ids
    )
    {
        List<int> orderStatuses = [];
        if (settings.Processing)
            orderStatuses.Add(ids.Processing);
        if (settings.ReadyToShip || !settings.Processing)
            orderStatuses.Add(ids.ReadyToShip);

        return new(orderStatuses, [ids.Received], ids.OrderTypeIds);
    }

    // An order with no delivery type stays, for the import to reject it on its own.
    private static bool IsTypeImported(
        TcgplayerOrderDetails details,
        ImportSettings settings,
        TcgplayerManifestIds ids
    )
    {
        if (details.OrderDeliveryTypeId is null)
            return true;

        return details.OrderDeliveryTypeId == ids.InStorePickupDeliveryTypeId
            ? settings.Received
            : settings.ReadyToShip || settings.Processing;
    }

    public async Task<IReadOnlyList<OrderCandidate>> GetOrdersAsync(
        IReadOnlyList<string> orderNumbers,
        CancellationToken cancellationToken
    )
    {
        ArgumentNullException.ThrowIfNull(orderNumbers);
        ThrowIfNotConfigured();
        var wanted = orderNumbers.Distinct(StringComparer.Ordinal).ToList();
        if (wanted.Count == 0)
            return [];

        var ids = await GetIdsAsync(cancellationToken);
        var detailsByNumber = await GetDetailsByNumberAsync(wanted, cancellationToken);
        var loaded = new List<(TcgplayerOrderDetails Details, TcgplayerOrderItems Items)>();
        var rejections = new Dictionary<string, (FailureType, string)>(StringComparer.Ordinal);
        foreach (var number in wanted)
        {
            if (!detailsByNumber.TryGetValue(number, out var details))
            {
                rejections[number] = (
                    FailureType.TcgplayerResponseInvalid,
                    $"{number}: TCGplayer returned no details for this order"
                );
                continue;
            }

            // Returned below with no type, which the import rejects: its items aren't needed.
            if (details.OrderDeliveryTypeId is null)
                continue;

            try
            {
                loaded.Add((details, await client.GetOrderItemsAsync(number, cancellationToken)));
            }
            catch (TcgplayerFeedException exception)
                when (exception.Failure == TcgplayerFeedFailure.ResponseInvalid)
            {
                // Only this order's items are unusable; the message names no body (client contract).
                rejections[number] = (FailureType.TcgplayerResponseInvalid, exception.Message);
            }
        }

        // One pair of lookups for every order that has items; none when there is nothing to look up.
        var skuIds = loaded
            .SelectMany(order => order.Items.Items)
            .Select(item => item.SkuId)
            .OfType<int>()
            .Distinct()
            .ToList();
        var skus = await client.GetSkusAsync(skuIds, cancellationToken);
        var productIds = skus.Values.Select(sku => sku.ProductId).OfType<int>().Distinct().ToList();
        var products = await client.GetProductsAsync(productIds, cancellationToken);

        var translated = loaded.ToDictionary(
            order => order.Details.OrderNumber!,
            order =>
                TcgplayerOrderTranslator.Translate(
                    order.Details,
                    ids.InStorePickupDeliveryTypeId,
                    order.Items.Items,
                    order.Items.TotalItems,
                    skus,
                    products,
                    options
                ),
            StringComparer.Ordinal
        );

        return wanted
            .Select(number =>
                rejections.TryGetValue(number, out var rejection)
                    ? new OrderCandidate(number, [], RejectedBySource: rejection)
                    : translated.GetValueOrDefault(number) ?? new OrderCandidate(number, [])
            )
            .ToList();
    }

    private async Task<TcgplayerManifestIds> GetIdsAsync(CancellationToken cancellationToken) =>
        _ids ??= await client.GetManifestIdsAsync(cancellationToken);

    // The client batches this at PageSize. It returns what TCGplayer sent, so an order it left out
    // is simply absent here.
    private async Task<Dictionary<string, TcgplayerOrderDetails>> GetDetailsByNumberAsync(
        IReadOnlyList<string> orderNumbers,
        CancellationToken cancellationToken
    )
    {
        var detailsByNumber = new Dictionary<string, TcgplayerOrderDetails>(StringComparer.Ordinal);
        foreach (var row in await client.GetOrderDetailsAsync(orderNumbers, cancellationToken))
        {
            if (row?.OrderNumber is { } number)
                detailsByNumber.TryAdd(number, row);
        }

        return detailsByNumber;
    }

    // Before any request, so an unconfigured environment never calls the gateway.
    private void ThrowIfNotConfigured()
    {
        if (!options.IsConfigured)
        {
            throw new TcgplayerFeedException(
                TcgplayerFeedFailure.NotConfigured,
                "The TCGplayer gateway is not configured."
            );
        }
    }
}
