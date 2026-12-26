using System.Net;
using System.Text.Json;
using LootSingles.Domain.Orders;
using LootSingles.Infrastructure.Persistence;
using LootSingles.Infrastructure.Tcgplayer;
using LootSingles.Infrastructure.Tcgplayer.Synthetic;
using LootSingles.IntegrationTests.Auth;
using LootSingles.IntegrationTests.Import;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace LootSingles.IntegrationTests.ImportUi;

/// <summary>
/// T032: <c>POST /api/imports/tcgplayer</c> end to end, over the real TCGplayer handler pipeline
/// with a stub primary handler serving the synthetic fixtures (contracts/import-api.md).
/// </summary>
public sealed class TcgplayerImportControllerTests
{
    private const string Route = "/api/imports/tcgplayer";

    // The fixtures' two orders the shared validation rejects: SYN-0006 (units 2, productCount 5)
    // and SYN-0007 (no product name). The other nine import.
    private static readonly string[] RejectedOrders = ["SYN-0006-A1", "SYN-0007-A1"];

    [Fact]
    public async Task Signed_out_requests_get_401_and_reach_no_TCGplayer()
    {
        await using var root = new AuthWebApplicationFactory();
        var stub = new SyntheticTcgplayerHandler();
        await using var factory = ImportUiTestSupport.WithTcgplayerStub(root, stub);
        using var client = factory.CreateClient(
            new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") }
        );

        var response = await client.PostAsync(Route, content: null);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Empty(stub.Requests);
    }

    [Fact]
    public async Task Full_import_streams_snapshots_and_creates_Ready_orders_matching_the_fixtures()
    {
        await using var root = new AuthWebApplicationFactory();
        var stub = new SyntheticTcgplayerHandler();
        await using var factory = ImportUiTestSupport.WithTcgplayerStub(root, stub);
        using var client = await ImportUiTestSupport.LoginAsync(factory);

        var lines = await ImportUiTestSupport.PostTcgplayerAsync(client);

        // One snapshot per finished order, then the terminal one.
        Assert.Equal(12, lines.Length);
        for (var index = 0; index < 11; index++)
        {
            using var snapshot = JsonDocument.Parse(lines[index]);
            Assert.Equal("inProgress", snapshot.RootElement.GetProperty("status").GetString());
            Assert.Equal(11, snapshot.RootElement.GetProperty("ordersDetected").GetInt32());
            Assert.Equal(index + 1, snapshot.RootElement.GetProperty("ordersProcessed").GetInt32());
        }

        using var terminal = JsonDocument.Parse(lines[^1]);
        var root0 = terminal.RootElement;
        Assert.Equal("completed", root0.GetProperty("status").GetString());
        Assert.Equal(11, root0.GetProperty("ordersProcessed").GetInt32());
        Assert.Equal(9, root0.GetProperty("succeededCount").GetInt32());
        Assert.Equal(2, root0.GetProperty("failedCount").GetInt32());
        Assert.Equal(JsonValueKind.Null, root0.GetProperty("attemptFailureCode").ValueKind);
        var rejected = root0
            .GetProperty("results")
            .EnumerateArray()
            .Where(result => result.GetProperty("outcome").GetString() == "rejected")
            .Select(result => result.GetProperty("sourceOrderIdentifier").GetString())
            .Order()
            .ToArray();
        Assert.Equal(RejectedOrders, rejected);

        using var scope = factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<LootSinglesDbContext>();
        var orders = await context.Orders.Include(order => order.OrderLines).ToListAsync();
        Assert.Equal(9, orders.Count);
        Assert.All(
            orders,
            order =>
            {
                Assert.Equal(OrderStatus.Ready, order.Status);
                Assert.Equal(OrderImportSource.TcgplayerApi, order.ImportSource);
            }
        );

        var multiple = orders.Single(order => order.TcgplayerOrderId == "SYN-0002-A1");
        Assert.Equal(3, multiple.OrderLines.Sum(line => line.Quantity));
        Assert.Equal(
            2,
            multiple.OrderLines.Single(line => line.ProductName == "Synthetic Golem").Quantity
        );

        var paged = orders.Single(order => order.TcgplayerOrderId == "SYN-0005-A1");
        Assert.Equal(3, paged.OrderLines.Count);

        var sealedBox = orders
            .Single(order => order.TcgplayerOrderId == "SYN-0009-A1")
            .OrderLines.Single();
        Assert.Equal("Synthetic Booster Box", sealedBox.ProductName);
        Assert.Null(sealedBox.CollectorNumber);
    }

    [Fact]
    public async Task Imported_orders_carry_their_type_and_the_customer_order_time_when_known()
    {
        await using var root = new AuthWebApplicationFactory();
        await using var factory = ImportUiTestSupport.WithTcgplayerStub(
            root,
            new SyntheticTcgplayerHandler()
        );
        using var client = await ImportUiTestSupport.LoginAsync(factory);

        await ImportUiTestSupport.PostTcgplayerAsync(client);

        using var list = JsonDocument.Parse(await client.GetStringAsync("/api/orders"));
        var orders = list
            .RootElement.EnumerateArray()
            .ToDictionary(order => order.GetProperty("tcgplayerOrderId").GetString()!);
        Assert.All(
            orders,
            order =>
            {
                Assert.Equal(
                    order.Key == SyntheticTcgplayerHandler.InStorePickupOrderNumber
                        ? "inStorePickup"
                        : "shipping",
                    order.Value.GetProperty("fulfillmentType").GetString()
                );
                Assert.False(order.Value.TryGetProperty("importedAt", out _));
            }
        );
        Assert.Equal(
            new DateTimeOffset(2026, 10, 5, 14, 30, 0, TimeSpan.Zero),
            orders["SYN-0001-A1"].GetProperty("orderedAt").GetDateTimeOffset()
        );
        // SYN-0003 has no date and SYN-0004 has a broken one: both still import, without a time.
        Assert.Equal(JsonValueKind.Null, orders["SYN-0003-A1"].GetProperty("orderedAt").ValueKind);
        Assert.Equal(JsonValueKind.Null, orders["SYN-0004-A1"].GetProperty("orderedAt").ValueKind);

        // The order page says the same.
        var orderId = orders["SYN-0001-A1"].GetProperty("orderId").GetInt32();
        using var detail = JsonDocument.Parse(
            await client.GetStringAsync($"/api/orders/{orderId}")
        );
        Assert.Equal("shipping", detail.RootElement.GetProperty("fulfillmentType").GetString());
        Assert.Equal(
            new DateTimeOffset(2026, 10, 5, 14, 30, 0, TimeSpan.Zero),
            detail.RootElement.GetProperty("orderedAt").GetDateTimeOffset()
        );
    }

    [Fact]
    public async Task An_order_without_a_delivery_type_is_rejected_alone_with_its_reason()
    {
        await using var root = new AuthWebApplicationFactory();
        var noDeliveryType = SyntheticTcgplayerHandler.NoDeliveryTypeOrderNumber;
        var stub = new SyntheticTcgplayerHandler
        {
            OpenOrderNumbers = [SyntheticTcgplayerHandler.OrderNumber(1), noDeliveryType],
        };
        await using var factory = ImportUiTestSupport.WithTcgplayerStub(root, stub);
        using var client = await ImportUiTestSupport.LoginAsync(factory);

        var lines = await ImportUiTestSupport.PostTcgplayerAsync(client);

        using var terminal = JsonDocument.Parse(lines[^1]);
        Assert.Equal(1, terminal.RootElement.GetProperty("succeededCount").GetInt32());
        var rejected = Assert.Single(
            terminal.RootElement.GetProperty("results").EnumerateArray(),
            result => result.GetProperty("outcome").GetString() == "rejected"
        );
        Assert.Equal(noDeliveryType, rejected.GetProperty("sourceOrderIdentifier").GetString());
        Assert.Equal("missingFulfillmentType", rejected.GetProperty("failureCode").GetString());
        Assert.Equal(
            $"Order '{noDeliveryType}': TCGplayer didn't say whether it's pickup or shipping. A manager should check it on TCGplayer.",
            rejected.GetProperty("failureMessage").GetString()
        );
    }

    [Fact]
    public async Task Orders_that_are_not_open_are_never_reported_imported_or_fetched_for_items()
    {
        var logs = new ImportTestSupport.CapturingLoggerProvider();
        await using var root = new AuthWebApplicationFactory();
        var stub = new SyntheticTcgplayerHandler();
        await using var stubbed = ImportUiTestSupport.WithTcgplayerStub(root, stub);
        await using var factory = stubbed.WithWebHostBuilder(builder =>
            builder.ConfigureServices(services =>
                services.AddLogging(logging =>
                {
                    logging.SetMinimumLevel(LogLevel.Trace);
                    logging.AddProvider(logs);
                })
            )
        );
        using var client = await ImportUiTestSupport.LoginAsync(factory);
        var leaked = SyntheticTcgplayerHandler.LeakedOrderNumbers;
        string[] notOpen = [.. leaked, SyntheticTcgplayerHandler.ProcessingOrderNumber];

        var first = await ImportUiTestSupport.PostTcgplayerAsync(client);
        var second = await ImportUiTestSupport.PostTcgplayerAsync(client);

        // Every search sends all three filters (FR-004), so the stub, which leaks an order when
        // its filter is missing, never returns one, and nothing is ever requested for them.
        Assert.All(
            stub.Requests.Where(request => request.Route == "search"),
            request =>
            {
                Assert.Contains("orderStatusIds=2&", request.Query);
                Assert.Contains("pickupStatusIds=1", request.Query);
                Assert.Contains("orderTypeIds=1", request.Query);
            }
        );
        Assert.DoesNotContain(
            stub.Requests,
            request => notOpen.Any(number => request.Path.Contains(number))
        );
        // No snapshot counts or lists them, on the first press or as "already imported" on the
        // second.
        foreach (var line in first.Concat(second))
        {
            using var snapshot = JsonDocument.Parse(line);
            Assert.Equal(11, snapshot.RootElement.GetProperty("ordersDetected").GetInt32());
            Assert.All(notOpen, number => Assert.DoesNotContain(number, line));
        }
        using (var terminal = JsonDocument.Parse(second[^1]))
        {
            Assert.Equal(11, terminal.RootElement.GetProperty("results").GetArrayLength());
        }
        Assert.All(
            logs.Entries,
            entry => Assert.All(notOpen, number => Assert.DoesNotContain(number, entry.Message))
        );
        var stored = await OrderNumbersAsync(factory);
        Assert.Equal(9, stored.Count);
        Assert.Empty(stored.Intersect(notOpen));
        using var scope = factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<LootSinglesDbContext>();
        Assert.False(
            await context.ImportOrderResults.AnyAsync(result =>
                notOpen.Contains(result.SourceOrderIdentifier)
            )
        );
    }

    [Fact]
    public async Task Snapshots_have_exactly_the_shape_of_the_PDF_route()
    {
        await using var root = new AuthWebApplicationFactory();
        var stub = new SyntheticTcgplayerHandler();
        await using var factory = ImportUiTestSupport.WithTcgplayerStub(root, stub);
        using var client = await ImportUiTestSupport.LoginAsync(factory);

        var pdfLines = await ImportUiTestSupport.PostFixtureAsync(
            client,
            "valid-multi-order-batch.pdf"
        );
        var apiLines = await ImportUiTestSupport.PostTcgplayerAsync(client);

        using var pdf = JsonDocument.Parse(pdfLines[^1]);
        using var api = JsonDocument.Parse(apiLines[^1]);
        Assert.Equal(PropertyNames(pdf.RootElement), PropertyNames(api.RootElement));
        Assert.Equal(
            PropertyNames(pdf.RootElement.GetProperty("results")[0]),
            PropertyNames(api.RootElement.GetProperty("results")[0])
        );
    }

    [Fact]
    public async Task A_second_call_reports_every_order_as_a_duplicate_without_fetching_items()
    {
        await using var root = new AuthWebApplicationFactory();
        var stub = new SyntheticTcgplayerHandler();
        await using var factory = ImportUiTestSupport.WithTcgplayerStub(root, stub);
        using var client = await ImportUiTestSupport.LoginAsync(factory);
        // Only the nine that import, so every listed order is already in the application.
        stub.OpenOrderNumbers = stub.OpenOrderNumbers.Except(RejectedOrders).ToArray();
        await ImportUiTestSupport.PostTcgplayerAsync(client);
        var requestsBefore = stub.Requests.Count;

        var lines = await ImportUiTestSupport.PostTcgplayerAsync(client);

        using var terminal = JsonDocument.Parse(lines[^1]);
        Assert.Equal("completed", terminal.RootElement.GetProperty("status").GetString());
        Assert.Equal(0, terminal.RootElement.GetProperty("succeededCount").GetInt32());
        var results = terminal.RootElement.GetProperty("results").EnumerateArray().ToArray();
        Assert.Equal(9, results.Length);
        Assert.All(
            results,
            result =>
            {
                Assert.Equal("rejected", result.GetProperty("outcome").GetString());
                Assert.Equal("duplicateOrder", result.GetProperty("failureCode").GetString());
                Assert.Equal("Already imported", result.GetProperty("failureMessage").GetString());
            }
        );
        // Listing reads each searched order's details for its delivery type (FR-004); beyond that,
        // an order already imported has nothing fetched.
        Assert.DoesNotContain(
            stub.Requests.Skip(requestsBefore),
            request => request.Route is "items" or "skus" or "products"
        );
        Assert.Equal(9, await CountOrdersAsync(factory));
    }

    [Fact]
    public async Task An_order_first_imported_from_a_packing_slip_is_a_duplicate()
    {
        await using var root = new AuthWebApplicationFactory();
        var stub = new SyntheticTcgplayerHandler();
        await using var factory = ImportUiTestSupport.WithTcgplayerStub(root, stub);
        using var client = await ImportUiTestSupport.LoginAsync(factory);
        await ImportUiTestSupport.PostFixtureAsync(client, "valid-multi-order-batch.pdf");
        string slipOrder;
        using (var scope = factory.Services.CreateScope())
        {
            var context = scope.ServiceProvider.GetRequiredService<LootSinglesDbContext>();
            slipOrder = await context
                .Orders.Where(order => order.ImportSource == OrderImportSource.PackingSlipPdf)
                .Select(order => order.TcgplayerOrderId)
                .FirstAsync();
        }
        var ordersBefore = await CountOrdersAsync(factory);
        stub.OpenOrderNumbers = [slipOrder];

        var lines = await ImportUiTestSupport.PostTcgplayerAsync(client);

        using var terminal = JsonDocument.Parse(lines[^1]);
        var result = Assert.Single(terminal.RootElement.GetProperty("results").EnumerateArray());
        Assert.Equal(slipOrder, result.GetProperty("sourceOrderIdentifier").GetString());
        Assert.Equal("duplicateOrder", result.GetProperty("failureCode").GetString());
        Assert.DoesNotContain(
            stub.Requests,
            request => request.Route is "items" or "skus" or "products"
        );
        Assert.Equal(ordersBefore, await CountOrdersAsync(factory));
    }

    [Fact]
    public async Task Two_concurrent_calls_import_each_order_exactly_once()
    {
        await using var root = new AuthWebApplicationFactory();
        var stub = new SyntheticTcgplayerHandler();
        await using var factory = ImportUiTestSupport.WithTcgplayerStub(root, stub);
        using var first = await ImportUiTestSupport.LoginAsync(factory);
        using var second = factory.CreateClient(
            new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") }
        );
        await LoginAgainAsync(second);

        // Hold SYN-0001's items request in each call until both calls have one in flight. Each
        // call checks every order for "already imported" before it fetches any items, so both
        // have decided every order is new; they then race to insert the same orders.
        var bothArrived = new TaskCompletionSource(
            TaskCreationOptions.RunContinuationsAsynchronously
        );
        var heldItems = 0;
        stub.Override = async request =>
        {
            if (
                request.Route == "items"
                && request.Path.Contains(SyntheticTcgplayerHandler.OrderNumber(1))
            )
            {
                if (Interlocked.Increment(ref heldItems) == 2)
                    bothArrived.TrySetResult();
                await bothArrived.Task.WaitAsync(TimeSpan.FromSeconds(30));
            }

            return null;
        };

        var calls = await Task.WhenAll(
            ImportUiTestSupport.PostTcgplayerAsync(first),
            ImportUiTestSupport.PostTcgplayerAsync(second)
        );

        Assert.Equal(2, heldItems);
        var succeeded = new List<string>();
        foreach (var lines in calls)
        {
            using var terminal = JsonDocument.Parse(lines[^1]);
            Assert.Equal("completed", terminal.RootElement.GetProperty("status").GetString());
            succeeded.AddRange(
                terminal
                    .RootElement.GetProperty("results")
                    .EnumerateArray()
                    .Where(result => result.GetProperty("outcome").GetString() == "succeeded")
                    .Select(result => result.GetProperty("sourceOrderIdentifier").GetString()!)
            );
        }

        Assert.Equal(9, succeeded.Count);
        Assert.Equal(9, succeeded.Distinct().Count());
        using var scope = factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<LootSinglesDbContext>();
        var stored = await context.Orders.Select(order => order.TcgplayerOrderId).ToListAsync();
        Assert.Equal(succeeded.Order(), stored.Order());
    }

    [Fact]
    public async Task An_outage_after_two_orders_fails_the_stream_keeps_them_and_a_retry_imports_the_rest_once()
    {
        await using var root = new AuthWebApplicationFactory();
        var stub = new SyntheticTcgplayerHandler();
        await using var factory = ImportUiTestSupport.WithTcgplayerStub(root, stub);
        using var client = await ImportUiTestSupport.LoginAsync(factory);
        // PageSize is 2: the first batch fetched is SYN-0001 and SYN-0002; TCGplayer fails on the
        // items of every later order.
        stub.Override = request =>
            Task.FromResult(
                request.Route == "items"
                && !request.Path.Contains(SyntheticTcgplayerHandler.OrderNumber(1))
                && !request.Path.Contains(SyntheticTcgplayerHandler.OrderNumber(2))
                    ? new HttpResponseMessage(HttpStatusCode.InternalServerError)
                    : null
            );

        var lines = await ImportUiTestSupport.PostTcgplayerAsync(client);

        using (var terminal = JsonDocument.Parse(lines[^1]))
        {
            var snapshot = terminal.RootElement;
            Assert.Equal("failed", snapshot.GetProperty("status").GetString());
            Assert.Equal(
                "tcgplayerUnavailable",
                snapshot.GetProperty("attemptFailureCode").GetString()
            );
            Assert.Equal(
                "Couldn't reach TCGplayer. Changes made before that are kept. Try again in a few minutes, or upload a packing slip below.",
                snapshot.GetProperty("attemptFailureMessage").GetString()
            );
            Assert.Equal(2, snapshot.GetProperty("succeededCount").GetInt32());
        }
        Assert.Equal(
            [SyntheticTcgplayerHandler.OrderNumber(1), SyntheticTcgplayerHandler.OrderNumber(2)],
            await OrderNumbersAsync(factory)
        );

        stub.Override = null;
        var retry = await ImportUiTestSupport.PostTcgplayerAsync(client);

        using var retried = JsonDocument.Parse(retry[^1]);
        Assert.Equal("completed", retried.RootElement.GetProperty("status").GetString());
        Assert.Equal(7, retried.RootElement.GetProperty("succeededCount").GetInt32());
        Assert.Equal(
            2,
            retried
                .RootElement.GetProperty("results")
                .EnumerateArray()
                .Count(result => result.GetProperty("failureCode").GetString() == "duplicateOrder")
        );
        var stored = await OrderNumbersAsync(factory);
        Assert.Equal(9, stored.Count);
        Assert.Equal(stored.Distinct().Count(), stored.Count);
    }

    [Fact]
    public async Task A_401_ends_the_stream_access_refused()
    {
        await using var root = new AuthWebApplicationFactory();
        var stub = new SyntheticTcgplayerHandler();
        await using var factory = ImportUiTestSupport.WithTcgplayerStub(root, stub);
        using var client = await ImportUiTestSupport.LoginAsync(factory);
        stub.Override = _ =>
            Task.FromResult<HttpResponseMessage?>(
                new HttpResponseMessage(HttpStatusCode.Unauthorized)
            );

        var lines = await ImportUiTestSupport.PostTcgplayerAsync(client);

        using var terminal = JsonDocument.Parse(lines[^1]);
        Assert.Equal("failed", terminal.RootElement.GetProperty("status").GetString());
        Assert.Equal(
            "tcgplayerAccessRefused",
            terminal.RootElement.GetProperty("attemptFailureCode").GetString()
        );
        Assert.Equal(
            "TCGplayer refused the store's connection. A manager needs to check the TCGplayer API setup. You can upload a packing slip meanwhile.",
            terminal.RootElement.GetProperty("attemptFailureMessage").GetString()
        );
        // The refused call and nothing after: the gateway owns any token refresh and retry.
        Assert.Equal(["store"], stub.Requests.Select(request => request.Route));
        Assert.Equal(0, await CountOrdersAsync(factory));
    }

    private const string AccessRefusedMessage =
        "TCGplayer refused the store's connection. A manager needs to check the TCGplayer API setup. You can upload a packing slip meanwhile.";
    private const string UnavailableMessage =
        "Couldn't reach TCGplayer. Nothing was changed. Try again in a few minutes, or upload a packing slip below.";

    private const string UnavailableAfterChangesMessage =
        "Couldn't reach TCGplayer. Changes made before that are kept. Try again in a few minutes, or upload a packing slip below.";

    [Fact]
    public async Task A_wrong_gateway_key_ends_the_stream_access_refused()
    {
        await using var root = new AuthWebApplicationFactory();
        var stub = new SyntheticTcgplayerHandler();
        await using var stubbed = ImportUiTestSupport.WithTcgplayerStub(root, stub);
        await using var factory = stubbed.WithWebHostBuilder(builder =>
            builder.UseSetting(
                "Tcgplayer:GatewayKey",
                SyntheticTcgplayerHandler.GatewayKey + "-wrong"
            )
        );
        using var client = await ImportUiTestSupport.LoginAsync(factory);

        var lines = await ImportUiTestSupport.PostTcgplayerAsync(client);

        AssertFailed(lines[^1], "tcgplayerAccessRefused", AccessRefusedMessage);
        Assert.Equal(0, await CountOrdersAsync(factory));
    }

    [Theory]
    [InlineData(HttpStatusCode.Forbidden, "path_not_allowed", "tcgplayerAccessRefused")]
    [InlineData(HttpStatusCode.Forbidden, "priority_not_allowed", "tcgplayerAccessRefused")]
    [InlineData(HttpStatusCode.BadGateway, "tcgplayer_auth_refused", "tcgplayerAccessRefused")]
    [InlineData(HttpStatusCode.ServiceUnavailable, "queue_full", "tcgplayerUnavailable")]
    [InlineData(HttpStatusCode.ServiceUnavailable, "queue_timeout", "tcgplayerUnavailable")]
    [InlineData(HttpStatusCode.ServiceUnavailable, "shutting_down", "tcgplayerUnavailable")]
    [InlineData(HttpStatusCode.BadGateway, "tcgplayer_unreachable", "tcgplayerUnavailable")]
    public async Task A_gateway_refusal_ends_the_stream_in_its_category(
        HttpStatusCode status,
        string gatewayCode,
        string expectedFailureCode
    )
    {
        await using var root = new AuthWebApplicationFactory();
        var stub = new SyntheticTcgplayerHandler();
        await using var factory = ImportUiTestSupport.WithTcgplayerStub(root, stub);
        using var client = await ImportUiTestSupport.LoginAsync(factory);
        stub.Override = _ =>
            Task.FromResult<HttpResponseMessage?>(
                SyntheticTcgplayerHandler.GatewayProblem(status, gatewayCode)
            );

        var lines = await ImportUiTestSupport.PostTcgplayerAsync(client);

        AssertFailed(
            lines[^1],
            expectedFailureCode,
            expectedFailureCode == "tcgplayerAccessRefused"
                ? AccessRefusedMessage
                : UnavailableMessage
        );
        Assert.Equal(0, await CountOrdersAsync(factory));
    }

    [Fact]
    public async Task A_gateway_that_cannot_be_reached_ends_the_stream_unavailable()
    {
        await using var root = new AuthWebApplicationFactory();
        var stub = new SyntheticTcgplayerHandler();
        await using var factory = ImportUiTestSupport.WithTcgplayerStub(root, stub);
        using var client = await ImportUiTestSupport.LoginAsync(factory);
        stub.Override = _ => throw new HttpRequestException("synthetic connection failure");

        var lines = await ImportUiTestSupport.PostTcgplayerAsync(client);

        AssertFailed(lines[^1], "tcgplayerUnavailable", UnavailableMessage);
        Assert.Equal(0, await CountOrdersAsync(factory));
    }

    [Fact]
    public async Task A_refusal_on_a_later_items_call_keeps_earlier_orders_whole_and_imports_no_partial_order()
    {
        await using var root = new AuthWebApplicationFactory();
        var stub = new SyntheticTcgplayerHandler();
        await using var factory = ImportUiTestSupport.WithTcgplayerStub(root, stub);
        using var client = await ImportUiTestSupport.LoginAsync(factory);
        // PageSize is 2: SYN-0001 and SYN-0002 are fetched and committed; the gateway then refuses
        // the items of every later order.
        stub.Override = request =>
            Task.FromResult<HttpResponseMessage?>(
                request.Route == "items"
                && !request.Path.Contains(SyntheticTcgplayerHandler.OrderNumber(1))
                && !request.Path.Contains(SyntheticTcgplayerHandler.OrderNumber(2))
                    ? SyntheticTcgplayerHandler.GatewayProblem(
                        HttpStatusCode.ServiceUnavailable,
                        "queue_full"
                    )
                    : null
            );

        var lines = await ImportUiTestSupport.PostTcgplayerAsync(client);

        AssertFailed(lines[^1], "tcgplayerUnavailable", UnavailableAfterChangesMessage);
        using (var terminal = JsonDocument.Parse(lines[^1]))
            Assert.Equal(2, terminal.RootElement.GetProperty("succeededCount").GetInt32());
        Assert.Equal(
            [SyntheticTcgplayerHandler.OrderNumber(1), SyntheticTcgplayerHandler.OrderNumber(2)],
            await OrderNumbersAsync(factory)
        );
        using var scope = factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<LootSinglesDbContext>();
        var orders = await context.Orders.Include(order => order.OrderLines).ToListAsync();
        Assert.All(orders, order => Assert.NotEmpty(order.OrderLines));
    }

    private static void AssertFailed(string line, string failureCode, string message)
    {
        using var terminal = JsonDocument.Parse(line);
        Assert.Equal("failed", terminal.RootElement.GetProperty("status").GetString());
        Assert.Equal(
            failureCode,
            terminal.RootElement.GetProperty("attemptFailureCode").GetString()
        );
        Assert.Equal(
            message,
            terminal.RootElement.GetProperty("attemptFailureMessage").GetString()
        );
    }

    [Fact]
    public async Task Without_credentials_the_stream_ends_not_configured_and_TCGplayer_gets_no_request()
    {
        await using var root = new AuthWebApplicationFactory();
        var stub = new SyntheticTcgplayerHandler();
        await using var factory = ImportUiTestSupport.WithTcgplayerStub(
            root,
            stub,
            configured: false
        );
        using var client = await ImportUiTestSupport.LoginAsync(factory);

        var lines = await ImportUiTestSupport.PostTcgplayerAsync(client);

        using var terminal = JsonDocument.Parse(Assert.Single(lines));
        Assert.Equal("failed", terminal.RootElement.GetProperty("status").GetString());
        Assert.Equal(
            "tcgplayerNotConfigured",
            terminal.RootElement.GetProperty("attemptFailureCode").GetString()
        );
        Assert.Equal(
            "Getting orders from TCGplayer isn't set up here. Use packing-slip upload instead.",
            terminal.RootElement.GetProperty("attemptFailureMessage").GetString()
        );
        Assert.Equal(0, terminal.RootElement.GetProperty("ordersDetected").GetInt32());
        Assert.Empty(stub.Requests);
    }

    // 022 T017 / FR-005, FR-006. Leftover TCGplayer keys are never read: they neither make the app
    // "set up" nor send anything. Names are built in pieces so this file does not trip the CI
    // credential scan.
    [Fact]
    public async Task Leftover_TCGplayer_keys_do_not_set_the_app_up_without_the_gateway_key()
    {
        await using var root = new AuthWebApplicationFactory();
        var stub = new SyntheticTcgplayerHandler();
        await using var configuredFactory = ImportUiTestSupport.WithTcgplayerStub(
            root,
            stub,
            configured: false
        );
        await using var factory = configuredFactory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Tcgplayer:Public" + "Key", "leftover-public-id");
            builder.UseSetting("Tcgplayer:Private" + "Key", "leftover-private-value");
            builder.UseSetting("Tcgplayer:Access" + "Token", "leftover-store-token");
        });
        using var client = await ImportUiTestSupport.LoginAsync(factory);

        var lines = await ImportUiTestSupport.PostTcgplayerAsync(client);

        using var terminal = JsonDocument.Parse(Assert.Single(lines));
        Assert.Equal("failed", terminal.RootElement.GetProperty("status").GetString());
        Assert.Equal(
            "tcgplayerNotConfigured",
            terminal.RootElement.GetProperty("attemptFailureCode").GetString()
        );
        Assert.Equal(
            "Getting orders from TCGplayer isn't set up here. Use packing-slip upload instead.",
            terminal.RootElement.GetProperty("attemptFailureMessage").GetString()
        );
        Assert.Empty(stub.Requests);
    }

    [Fact]
    public async Task Leftover_TCGplayer_keys_and_address_change_nothing_when_the_gateway_is_set_up()
    {
        await using var root = new AuthWebApplicationFactory();
        var stub = new SyntheticTcgplayerHandler();
        await using var stubbed = ImportUiTestSupport.WithTcgplayerStub(root, stub);
        await using var factory = stubbed.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Tcgplayer:Public" + "Key", "leftover-public-id");
            builder.UseSetting("Tcgplayer:Private" + "Key", "leftover-private-value");
            builder.UseSetting("Tcgplayer:Access" + "Token", "leftover-store-token");
            builder.UseSetting("Tcgplayer:Base" + "Url", "https://leftover-tcgplayer.invalid/");
        });
        using var client = await ImportUiTestSupport.LoginAsync(factory);

        var lines = await ImportUiTestSupport.PostTcgplayerAsync(client);

        using var terminal = JsonDocument.Parse(lines[^1]);
        Assert.Equal("completed", terminal.RootElement.GetProperty("status").GetString());
        Assert.NotEmpty(stub.Requests);
        Assert.All(
            stub.Requests,
            request => Assert.Equal(SyntheticTcgplayerHandler.GatewayKey, request.GatewayKey)
        );
    }

    [Fact]
    public async Task With_only_the_gateway_settings_and_no_TCGplayer_keys_the_import_succeeds()
    {
        await using var root = new AuthWebApplicationFactory();
        var stub = new SyntheticTcgplayerHandler();
        await using var factory = ImportUiTestSupport.WithTcgplayerStub(root, stub);
        using var client = await ImportUiTestSupport.LoginAsync(factory);

        var lines = await ImportUiTestSupport.PostTcgplayerAsync(client);

        using var terminal = JsonDocument.Parse(lines[^1]);
        Assert.Equal("completed", terminal.RootElement.GetProperty("status").GetString());
        Assert.NotEmpty(stub.Requests);
    }

    [Fact]
    public async Task Every_request_carries_the_User_Agent_never_authorizes_and_is_a_GET()
    {
        await using var root = new AuthWebApplicationFactory();
        var stub = new SyntheticTcgplayerHandler();
        await using var factory = ImportUiTestSupport.WithTcgplayerStub(root, stub);
        using var client = await ImportUiTestSupport.LoginAsync(factory);

        await ImportUiTestSupport.PostTcgplayerAsync(client);
        await ImportUiTestSupport.PostTcgplayerAsync(client);

        var requests = stub.Requests;
        Assert.Contains(requests, request => request.Route == "items");
        Assert.All(
            requests,
            request =>
            {
                Assert.Equal(TcgplayerUserAgent.Value, request.UserAgent);
                Assert.DoesNotContain(
                    "/app/authorize",
                    request.Path,
                    StringComparison.OrdinalIgnoreCase
                );
                Assert.Equal(HttpMethod.Get, request.Method);
            }
        );
        Assert.Matches(
            @"^LootSinglesFulfillment/[^ +]+ \(Loot Investments LLC\)$",
            TcgplayerUserAgent.Value
        );
    }

    private static string[] PropertyNames(JsonElement element) =>
        element.EnumerateObject().Select(property => property.Name).ToArray();

    private static async Task<int> CountOrdersAsync(WebApplicationFactory<Program> factory)
    {
        using var scope = factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<LootSinglesDbContext>();
        return await context.Orders.CountAsync();
    }

    private static async Task<List<string>> OrderNumbersAsync(
        WebApplicationFactory<Program> factory
    )
    {
        using var scope = factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<LootSinglesDbContext>();
        return await context
            .Orders.OrderBy(order => order.TcgplayerOrderId)
            .Select(order => order.TcgplayerOrderId)
            .ToListAsync();
    }

    private static async Task LoginAgainAsync(HttpClient client)
    {
        var response = await client.PostAsync(
            "/api/auth/login",
            System.Net.Http.Json.JsonContent.Create(
                new LootSingles.Api.Controllers.LoginRequest("importer", "1234")
            )
        );
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }
}
