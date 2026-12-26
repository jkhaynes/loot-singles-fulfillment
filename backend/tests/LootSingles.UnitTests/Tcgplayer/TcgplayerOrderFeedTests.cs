using System.Net;
using System.Text.Json.Nodes;
using LootSingles.Application.Import;
using LootSingles.Domain.Orders;
using LootSingles.Infrastructure.Tcgplayer;
using LootSingles.Infrastructure.Tcgplayer.Synthetic;
using LootSingles.UnitTests.CardCatalog;

namespace LootSingles.UnitTests.Tcgplayer;

/// <summary>
/// T029: the feed composes the typed client and the translator. It is tested over a real
/// <see cref="TcgplayerApiClient"/> on a stubbed HTTP handler and the synthetic fixtures (the
/// client has no interface; adding one only to mock it would be speculative, constitution XIII).
/// </summary>
public sealed class TcgplayerOrderFeedTests
{
    private const string BaseAddress = "https://api.tcgplayer.com/v1.39.0/";
    private const string StoreKey = "SYNCONFIGURED";

    private static readonly ImportSettings StartingSettings = new()
    {
        ReadyToShip = true,
        Processing = false,
        Received = true,
    };

    // ---- Not configured ----

    [Fact]
    public async Task Without_credentials_every_call_throws_NotConfigured_before_any_request()
    {
        var harness = new Harness(configured: false);

        var listing = await Assert.ThrowsAsync<TcgplayerFeedException>(() =>
            harness.Feed.GetOpenOrderNumbersAsync(StartingSettings, CancellationToken.None)
        );
        var fetching = await Assert.ThrowsAsync<TcgplayerFeedException>(() =>
            harness.Feed.GetOrdersAsync(["SYN-0001-A1"], CancellationToken.None)
        );

        Assert.Equal(TcgplayerFeedFailure.NotConfigured, listing.Failure);
        Assert.Equal(TcgplayerFeedFailure.NotConfigured, fetching.Failure);
        Assert.Empty(harness.Requests);
    }

    // ---- Listing ----

    [Fact]
    public async Task Open_order_numbers_come_from_the_manifest_a_paged_search_and_the_details()
    {
        var harness = new Harness();

        var numbers = await harness.Feed.GetOpenOrderNumbersAsync(
            StartingSettings,
            CancellationToken.None
        );

        // The search sends all three filters (FR-004); each result's details are then read only for
        // its delivery type. Search order is kept, and no items are read.
        Assert.Equal(Enumerable.Range(1, 10).Select(OrderNumber), numbers);
        Assert.Equal(
            ["manifest", "search", "search", "details", "details"],
            harness.Requests.Select(request => Classify(request.RequestUri!.AbsolutePath))
        );
        Assert.StartsWith(
            "?orderStatusIds=2&pickupStatusIds=1&orderTypeIds=1&",
            harness.Requests[1].RequestUri!.Query
        );
    }

    [Fact]
    public async Task An_order_whose_delivery_type_is_unknown_is_listed_then_rejected_alone()
    {
        var harness = new Harness();
        harness.Override(
            "details",
            request => Json(DetailsWithDeliveryType(request, OrderNumber(2), null))
        );

        var numbers = await harness.Feed.GetOpenOrderNumbersAsync(
            StartingSettings,
            CancellationToken.None
        );
        var numbersWithShippingOff = await harness.Feed.GetOpenOrderNumbersAsync(
            new ImportSettings
            {
                ReadyToShip = false,
                Processing = false,
                Received = true,
            },
            CancellationToken.None
        );
        var orders = await harness.Feed.GetOrdersAsync(
            [OrderNumber(1), OrderNumber(2)],
            CancellationToken.None
        );

        // Neither skipped silently nor imported on a guess.
        Assert.Contains(OrderNumber(2), numbers);
        Assert.Contains(OrderNumber(2), numbersWithShippingOff);
        Assert.NotNull(orders[0].FulfillmentType);
        // The validator rejects an order with no type.
        Assert.Null(orders[1].FulfillmentType);
    }

    [Fact]
    public async Task A_listed_order_with_no_details_stays_listed_so_fetching_it_rejects_it()
    {
        var harness = new Harness();
        harness.Override("details", request => Json(DetailsWithout(request, OrderNumber(2))));

        var numbers = await harness.Feed.GetOpenOrderNumbersAsync(
            StartingSettings,
            CancellationToken.None
        );

        Assert.Contains(OrderNumber(2), numbers);
    }

    // A type that is off keeps its filter, and a valid status in it: TCGplayer would otherwise
    // return every past order of that type.
    [Theory]
    [InlineData(true, false, true, "orderStatusIds=2&pickupStatusIds=1&")]
    [InlineData(true, true, true, "orderStatusIds=1,2&pickupStatusIds=1&")]
    [InlineData(false, true, false, "orderStatusIds=1&pickupStatusIds=1&")]
    [InlineData(false, false, true, "orderStatusIds=2&pickupStatusIds=1&")]
    public async Task The_settings_choose_the_status_filters_and_none_is_ever_empty(
        bool readyToShip,
        bool processing,
        bool received,
        string filters
    )
    {
        var harness = new Harness(orderTypes: ["Normal", "Direct"]);

        await harness.Feed.GetOpenOrderNumbersAsync(
            new ImportSettings
            {
                ReadyToShip = readyToShip,
                Processing = processing,
                Received = received,
            },
            CancellationToken.None
        );

        Assert.StartsWith($"?{filters}orderTypeIds=1,2&", harness.Requests[1].RequestUri!.Query);
    }

    [Fact]
    public async Task A_configured_name_missing_from_the_manifest_fails_the_listing_before_any_search()
    {
        var harness = new Harness(orderTypes: ["Wholesale"]);

        var failure = await Assert.ThrowsAsync<TcgplayerFeedException>(() =>
            harness.Feed.GetOpenOrderNumbersAsync(StartingSettings, CancellationToken.None)
        );

        Assert.Equal(TcgplayerFeedFailure.ResponseInvalid, failure.Failure);
        Assert.Contains("Wholesale", failure.Message);
        Assert.Equal(
            ["manifest"],
            harness.Requests.Select(request => Classify(request.RequestUri!.AbsolutePath))
        );
    }

    // ---- Fetching ----

    [Fact]
    public async Task Orders_are_fetched_details_first_then_items_per_order_then_batched_catalog()
    {
        var harness = new Harness();

        var orders = await harness.Feed.GetOrdersAsync(
            [OrderNumber(1), OrderNumber(2)],
            CancellationToken.None
        );

        Assert.Equal([OrderNumber(1), OrderNumber(2)], orders.Select(o => o.SourceOrderIdentifier));
        Assert.All(orders, order => Assert.Null(order.RejectedBySource));
        Assert.Equal([1, 2], orders.Select(o => o.Lines.Count));
        Assert.Equal(
            // The manifest names the in-store pickup delivery type; an import has read it already.
            ["manifest", "details", "items", "items", "skus", "products"],
            harness.Requests.Select(request => Classify(request.RequestUri!.AbsolutePath))
        );
        Assert.Equal(2, orders[1].Lines[1].Quantity);
        Assert.Equal("#001/100", orders[0].Lines[0].CollectorNumber);
    }

    [Fact]
    public async Task Details_requests_batch_at_PageSize_and_the_catalog_is_looked_up_once_for_all_orders()
    {
        var harness = new Harness(pageSize: 2);
        var wanted = new[] { 1, 2, 3 }.Select(OrderNumber).ToList();

        var orders = await harness.Feed.GetOrdersAsync(wanted, CancellationToken.None);

        Assert.Equal(wanted, orders.Select(o => o.SourceOrderIdentifier));
        var kinds = harness.Requests.Select(r => Classify(r.RequestUri!.AbsolutePath)).ToList();
        Assert.Equal(2, kinds.Count(kind => kind == "details"));
        Assert.Equal(1, kinds.Count(kind => kind == "skus"));
        Assert.Equal(1, kinds.Count(kind => kind == "products"));
    }

    [Fact]
    public async Task Results_follow_the_order_of_the_numbers_asked_for()
    {
        var harness = new Harness();
        var wanted = new[] { 3, 1, 2 }.Select(OrderNumber).ToList();

        var orders = await harness.Feed.GetOrdersAsync(wanted, CancellationToken.None);

        Assert.Equal(wanted, orders.Select(o => o.SourceOrderIdentifier));
    }

    [Fact]
    public async Task An_order_that_fails_the_count_check_is_rejected_IncompleteOrder_by_the_translator()
    {
        var harness = new Harness();

        var orders = await harness.Feed.GetOrdersAsync(
            [OrderNumber(1), OrderNumber(6)],
            CancellationToken.None
        );

        Assert.Null(orders[0].RejectedBySource);
        Assert.Equal(FailureType.IncompleteOrder, orders[1].RejectedBySource!.Value.Type);
    }

    [Fact]
    public async Task No_orders_asked_for_means_no_requests()
    {
        var harness = new Harness();

        var orders = await harness.Feed.GetOrdersAsync([], CancellationToken.None);

        Assert.Empty(orders);
        Assert.Empty(harness.Requests);
    }

    // ---- Fulfillment type and customer order time (023) ----

    [Theory]
    [InlineData(InStorePickup, FulfillmentType.InStorePickup)]
    [InlineData(1, FulfillmentType.Shipping)]
    [InlineData(2, FulfillmentType.Shipping)]
    public async Task The_delivery_type_decides_the_fulfillment_type(
        int deliveryType,
        FulfillmentType expected
    )
    {
        var harness = new Harness();
        harness.Override(
            "details",
            request => Json(DetailsWithDeliveryType(request, OrderNumber(1), deliveryType))
        );

        var order = Assert.Single(
            await harness.Feed.GetOrdersAsync([OrderNumber(1)], CancellationToken.None)
        );

        Assert.Equal(expected, order.FulfillmentType);
    }

    [Fact]
    public async Task Listing_and_fetching_orders_read_the_manifest_once()
    {
        var harness = new Harness();

        await harness.Feed.GetOpenOrderNumbersAsync(StartingSettings, CancellationToken.None);
        await harness.Feed.GetOrdersAsync([OrderNumber(1)], CancellationToken.None);
        await harness.Feed.GetOrdersAsync([OrderNumber(2)], CancellationToken.None);

        Assert.Single(
            harness.Requests,
            request => Classify(request.RequestUri!.AbsolutePath) == "manifest"
        );
    }

    // ---- Per-order data problems ----

    [Fact]
    public async Task A_malformed_items_body_rejects_that_order_only_as_TcgplayerResponseInvalid()
    {
        var harness = new Harness();
        harness.Override(
            "items",
            request =>
                request.RequestUri!.AbsolutePath.Contains(OrderNumber(2))
                    ? Json("<html>Service page</html>")
                    : null
        );

        var orders = await harness.Feed.GetOrdersAsync(
            [OrderNumber(1), OrderNumber(2), OrderNumber(3)],
            CancellationToken.None
        );

        Assert.Equal(3, orders.Count);
        Assert.Null(orders[0].RejectedBySource);
        var (type, message) = orders[1].RejectedBySource!.Value;
        Assert.Equal(FailureType.TcgplayerResponseInvalid, type);
        Assert.Contains(OrderNumber(2), message);
        Assert.DoesNotContain("Service page", message);
        Assert.Empty(orders[1].Lines);
        Assert.Null(orders[2].RejectedBySource);
        Assert.Single(orders[2].Lines);
    }

    [Fact]
    public async Task A_rejected_order_contributes_nothing_to_the_catalog_lookups()
    {
        var harness = new Harness();
        harness.Override(
            "items",
            request =>
                request.RequestUri!.AbsolutePath.Contains(OrderNumber(2)) ? Json("not json") : null
        );

        await harness.Feed.GetOrdersAsync([OrderNumber(1), OrderNumber(2)], CancellationToken.None);

        // Only order 1's SKU (7000001) is looked up; order 2's SKUs are not.
        var skuRequest = Assert.Single(
            harness.Requests,
            request => Classify(request.RequestUri!.AbsolutePath) == "skus"
        );
        Assert.EndsWith("/skus/7000001", skuRequest.RequestUri!.AbsolutePath);
    }

    [Fact]
    public async Task An_order_missing_from_the_details_response_is_rejected_not_skipped()
    {
        var harness = new Harness();
        harness.Override("details", request => Json(DetailsWithout(request, OrderNumber(2))));

        var orders = await harness.Feed.GetOrdersAsync(
            [OrderNumber(1), OrderNumber(2)],
            CancellationToken.None
        );

        Assert.Null(orders[0].RejectedBySource);
        Assert.Equal(OrderNumber(2), orders[1].SourceOrderIdentifier);
        var (type, message) = orders[1].RejectedBySource!.Value;
        Assert.Equal(FailureType.TcgplayerResponseInvalid, type);
        Assert.Equal($"{OrderNumber(2)}: TCGplayer returned no details for this order", message);
        // No items request was wasted on the order with no details.
        Assert.Single(
            harness.Requests,
            request => Classify(request.RequestUri!.AbsolutePath) == "items"
        );
    }

    // ---- Attempt-wide failures propagate ----

    [Fact]
    public async Task An_unavailable_items_call_fails_the_whole_attempt()
    {
        var harness = new Harness();
        harness.Override(
            "items",
            request =>
                request.RequestUri!.AbsolutePath.Contains(OrderNumber(2))
                    ? new HttpResponseMessage(HttpStatusCode.ServiceUnavailable)
                    : null
        );

        var failure = await Assert.ThrowsAsync<TcgplayerFeedException>(() =>
            harness.Feed.GetOrdersAsync([OrderNumber(1), OrderNumber(2)], CancellationToken.None)
        );

        Assert.Equal(TcgplayerFeedFailure.Unavailable, failure.Failure);
    }

    [Fact]
    public async Task A_refused_items_call_fails_the_whole_attempt()
    {
        var harness = new Harness();
        harness.Override("items", _ => new HttpResponseMessage(HttpStatusCode.Forbidden));

        var failure = await Assert.ThrowsAsync<TcgplayerFeedException>(() =>
            harness.Feed.GetOrdersAsync([OrderNumber(1)], CancellationToken.None)
        );

        Assert.Equal(TcgplayerFeedFailure.AccessRefused, failure.Failure);
    }

    [Fact]
    public async Task A_malformed_details_body_fails_the_whole_attempt()
    {
        var harness = new Harness();
        harness.Override("details", _ => Json("not json"));

        var failure = await Assert.ThrowsAsync<TcgplayerFeedException>(() =>
            harness.Feed.GetOrdersAsync([OrderNumber(1)], CancellationToken.None)
        );

        Assert.Equal(TcgplayerFeedFailure.ResponseInvalid, failure.Failure);
    }

    [Fact]
    public async Task A_malformed_search_body_fails_the_listing()
    {
        var harness = new Harness();
        harness.Override("search", _ => Json("not json"));

        var failure = await Assert.ThrowsAsync<TcgplayerFeedException>(() =>
            harness.Feed.GetOpenOrderNumbersAsync(StartingSettings, CancellationToken.None)
        );

        Assert.Equal(TcgplayerFeedFailure.ResponseInvalid, failure.Failure);
    }

    [Fact]
    public async Task An_unavailable_catalog_fails_the_whole_attempt()
    {
        var harness = new Harness();
        harness.Override("skus", _ => new HttpResponseMessage(HttpStatusCode.BadGateway));

        var failure = await Assert.ThrowsAsync<TcgplayerFeedException>(() =>
            harness.Feed.GetOrdersAsync([OrderNumber(1)], CancellationToken.None)
        );

        Assert.Equal(TcgplayerFeedFailure.Unavailable, failure.Failure);
    }

    // ---- Call count ----

    [Fact]
    public void CallCount_reports_the_rate_limiters_total()
    {
        var harness = new Harness();

        Assert.Equal(harness.Limiter.CallCount, harness.Feed.CallCount);
    }

    // ---- Harness ----

    private static string OrderNumber(int index) => $"SYN-{index:0000}-A1";

    private static string Fixture(string name) => SyntheticTcgplayerHandler.ReadData(name);

    private static HttpResponseMessage Json(string body) =>
        new(HttpStatusCode.OK) { Content = new StringContent(body) };

    private static string Classify(string path)
    {
        if (path.Contains("/catalog/skus/", StringComparison.Ordinal))
            return "skus";
        if (path.Contains("/catalog/products/", StringComparison.Ordinal))
            return "products";
        var segments = path[$"/v1.39.0/stores/{StoreKey}/".Length..].Split('/');
        return segments switch
        {
            ["orders"] => "search",
            ["orders", "manifest"] => "manifest",
            ["orders", _] => "details",
            ["orders", _, "items"] => "items",
            _ => throw new InvalidOperationException($"No synthetic route for {path}"),
        };
    }

    private static string[] NumbersIn(HttpRequestMessage request) =>
        request.RequestUri!.AbsolutePath.Split('/')[^1].Split(',');

    // The fixture manifest's id for the InStorePickup delivery type.
    private const int InStorePickup = 4;

    private static string DetailsWithDeliveryType(
        HttpRequestMessage request,
        string number,
        int? deliveryType
    )
    {
        var details = JsonNode.Parse(Harness.DetailsFor(NumbersIn(request)))!;
        foreach (var row in details["results"]!.AsArray())
        {
            if ((string)row!["orderNumber"]! == number)
                row["orderDeliveryTypeId"] = deliveryType;
        }

        return details.ToJsonString();
    }

    private static string DetailsWithout(HttpRequestMessage request, string omitted) =>
        Harness.DetailsFor(NumbersIn(request).Where(number => number != omitted).ToArray());

    private static int QueryInt(HttpRequestMessage request, string name) =>
        int.Parse(
            request
                .RequestUri!.Query.TrimStart('?')
                .Split('&')
                .Select(pair => pair.Split('='))
                .Single(pair => pair[0] == name)[1]
        );

    private sealed class Harness
    {
        private readonly Dictionary<
            string,
            Func<HttpRequestMessage, HttpResponseMessage?>
        > _overrides = [];
        private readonly StubHttpMessageHandler _handler;

        public Harness(
            bool configured = true,
            int pageSize = 5,
            IReadOnlyList<string>? orderTypes = null
        )
        {
            var defaults = new TcgplayerOptions();
            var options = new TcgplayerOptions
            {
                StoreKey = StoreKey,
                PageSize = pageSize,
                OrderTypes = orderTypes ?? defaults.OrderTypes,
                PublicKey = configured ? "synthetic-public-id" : null,
                PrivateKey = configured ? "synthetic-private-id" : null,
                AccessToken = configured ? "synthetic-store-access" : null,
            };
            _handler = StubHttpMessageHandler.RespondingPerRequest(Respond);
            Limiter = new TcgplayerRateLimiter(120, TimeProvider.System);
            var client = new TcgplayerApiClient(
                new HttpClient(_handler, disposeHandler: false)
                {
                    BaseAddress = new Uri(BaseAddress),
                },
                options,
                new TcgplayerStoreKeyCache()
            );
            Feed = new TcgplayerOrderFeed(client, options, Limiter);
        }

        public TcgplayerOrderFeed Feed { get; }

        public TcgplayerRateLimiter Limiter { get; }

        public List<HttpRequestMessage> Requests => _handler.Requests;

        /// <summary>A null return from the override falls through to the fixture.</summary>
        public void Override(
            string route,
            Func<HttpRequestMessage, HttpResponseMessage?> respond
        ) => _overrides[route] = respond;

        private HttpResponseMessage Respond(HttpRequestMessage request)
        {
            var path = request.RequestUri!.AbsolutePath;
            var route = Classify(path);
            if (_overrides.TryGetValue(route, out var respond) && respond(request) is { } custom)
                return custom;

            return Json(
                route switch
                {
                    "manifest" => Fixture("manifest.json"),
                    "search" => Fixture(
                        QueryInt(request, "offset") == 0 ? "search-page1.json" : "search-page2.json"
                    ),
                    "details" => DetailsFor(path.Split('/')[^1].Split(',')),
                    "items" => ItemsFor(path.Split('/')[^2]),
                    "skus" => Fixture("skus.json"),
                    _ => Fixture("products.json"),
                }
            );
        }

        public static string DetailsFor(string[] numbers)
        {
            var all = JsonNode.Parse(Fixture("order-details.json"))!;
            all["results"] = new JsonArray(
                all["results"]!
                    .AsArray()
                    .Where(row => numbers.Contains((string)row!["orderNumber"]!))
                    .Select(row => row!.DeepClone())
                    .ToArray()
            );
            return all.ToJsonString();
        }

        private static string ItemsFor(string orderNumber) =>
            Fixture(
                orderNumber switch
                {
                    "SYN-0001-A1" => "items-normal.json",
                    "SYN-0002-A1" => "items-quantity-greater-than-one.json",
                    "SYN-0003-A1" => "items-foil.json",
                    "SYN-0004-A1" => "items-non-english.json",
                    "SYN-0006-A1" => "items-count-mismatch.json",
                    _ => throw new InvalidOperationException(
                        $"No synthetic items for {orderNumber}"
                    ),
                }
            );
    }
}
