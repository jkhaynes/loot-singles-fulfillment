using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using LootSingles.Domain.Employees;
using LootSingles.Domain.Orders;
using LootSingles.Infrastructure.Persistence;
using LootSingles.Infrastructure.Tcgplayer.Synthetic;
using LootSingles.IntegrationTests.Auth;
using LootSingles.IntegrationTests.Import;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace LootSingles.IntegrationTests.ImportUi;

/// <summary>
/// 023, "Updating from TCGplayer": one press takes off the orders finished or cancelled there, then
/// brings in new ones. Over the real API, SQL Server and the synthetic TCGplayer source.
/// </summary>
public sealed partial class UpdateOrdersTests
{
    // The fixture manifest's ids.
    private const int Shipped = 3;
    private const int Delivered = 4;
    private const int Cancelled = 5;
    private const int Received = 1;
    private const int ReadyForPickup = 3;
    private const int PickedUp = 4;

    [Fact]
    public async Task Each_shipping_status_closes_an_order_or_leaves_it()
    {
        await using var store = await Store.OpenAsync();
        int[] orders = [1, 2, 3, 4, 5, 8, 9, 10];
        await store.SeedAsync(orders);
        store.SetStatus(1, Shipped);
        store.SetStatus(2, Delivered);
        store.SetStatus(3, Cancelled);
        store.SetStatus(4, 1); // Processing
        store.SetStatus(5, 0); // Unknown
        store.SetStatus(8, 99); // Not in the manifest
        store.SetStatus(9, null);

        var result = await store.UpdateAsync();

        Assert.Equal(
            [(Number(1), "finished"), (Number(2), "finished"), (Number(3), "cancelled")],
            Closed(result)
        );
        Assert.Equal([4, 5, 8, 9, 10], await store.ListedAsync(orders));
    }

    [Fact]
    public async Task Each_pickup_status_closes_an_order_or_leaves_it_whatever_its_order_status()
    {
        await using var store = await Store.OpenAsync();
        int[] orders = [1, 2, 3, 4, 5, 8, 9];
        await store.SeedAsync(orders, FulfillmentType.InStorePickup);
        store.SetPickupStatus(1, ReadyForPickup);
        store.SetPickupStatus(2, PickedUp);
        store.SetPickupStatus(3, Cancelled);
        store.SetPickupStatus(4, 2); // Pulling
        store.SetPickupStatus(5, 0); // Unknown
        store.SetPickupStatus(8, null);
        store.SetPickupStatus(9, Received, orderStatus: Shipped);

        var result = await store.UpdateAsync();

        Assert.Equal(
            [(Number(1), "finished"), (Number(2), "finished"), (Number(3), "cancelled")],
            Closed(result)
        );
        Assert.Equal([4, 5, 8, 9], await store.ListedAsync(orders));
    }

    [Fact]
    public async Task An_order_is_never_closed_for_being_unlisted_unknown_or_without_a_delivery_type()
    {
        await using var store = await Store.OpenAsync();
        await store.SeedAsync([1, 2]);
        await store.SeedAsync("NOT-ON-TCGPLAYER");
        store.Tcgplayer.OpenOrderNumbers = [];
        store.Tcgplayer.Edit(
            Number(2),
            row =>
            {
                row["orderStatusTypeId"] = Shipped;
                row["orderDeliveryTypeId"] = null;
            }
        );

        var result = await store.UpdateAsync();

        Assert.Equal("completed", result.GetProperty("status").GetString());
        Assert.Empty(Closed(result));
        Assert.Equal(3, (await store.OrdersAsync()).Count);
    }

    // TCGplayer answers 404 when it knows none of the orders asked for.
    [Fact]
    public async Task Orders_TCGplayer_answers_404_for_are_left_alone_and_the_rest_are_updated()
    {
        await using var store = await Store.OpenAsync();
        await store.SeedAsync([1, 2, 3, 4]);
        foreach (var index in new[] { 1, 2, 3, 4 })
            store.SetStatus(index, Shipped);
        store.Tcgplayer.OpenOrderNumbers = [];
        store.Tcgplayer.Override = request =>
            Task.FromResult(
                request.Route == "details" && request.Path.Contains(Number(1))
                    ? new HttpResponseMessage(HttpStatusCode.NotFound)
                    : null
            );

        var result = await store.UpdateAsync();

        Assert.Equal("completed", result.GetProperty("status").GetString());
        // Two at a time: the first two were not found.
        Assert.Equal([1, 2], await store.ListedAsync([1, 2, 3, 4]));
    }

    [Fact]
    public async Task Orders_are_checked_whatever_their_source_or_the_stores_choices()
    {
        await using var store = await Store.OpenAsync();
        await store.SeedAsync([1]);
        await store.SeedAsync(
            [14],
            FulfillmentType.InStorePickup,
            source: OrderImportSource.PackingSlipPdf
        );
        await store.ChooseAsync(readyToShip: false, processing: true, received: false);
        store.SetStatus(1, Shipped);
        store.SetPickupStatus(14, PickedUp);

        await store.UpdateAsync();

        Assert.Empty(await store.ListedAsync([1, 14]));
    }

    [Fact]
    public async Task A_status_name_the_manifest_lacks_stops_the_update_before_anything_changes()
    {
        await using var store = await Store.OpenAsync();
        await store.SeedAsync([1]);
        store.SetStatus(1, Shipped);
        store.Tcgplayer.Override = request =>
        {
            if (request.Route != "manifest")
                return Task.FromResult<HttpResponseMessage?>(null);
            var manifest = SyntheticTcgplayerHandler
                .ReadData("manifest.json")
                .Replace("Ready for Pickup", "Waiting at the Desk", StringComparison.Ordinal);
            return Task.FromResult<HttpResponseMessage?>(SyntheticTcgplayerHandler.Json(manifest));
        };

        var result = await store.UpdateAsync();

        Assert.Equal("failed", result.GetProperty("status").GetString());
        Assert.Contains(
            "Ready for Pickup",
            result.GetProperty("attemptFailureMessage").GetString()
        );
        Assert.Equal([1], await store.ListedAsync([1]));
        Assert.Single(await store.OrdersAsync());
    }

    [Fact]
    public async Task When_TCGplayer_fails_before_every_status_is_read_nothing_is_closed()
    {
        await using var store = await Store.OpenAsync();
        await store.SeedAsync([1, 2, 3, 4]);
        foreach (var index in new[] { 1, 2, 3, 4 })
            store.SetStatus(index, Shipped);
        // The first two are read, the rest are not.
        store.FailDetailsAfter(1);

        var result = await store.UpdateAsync();

        Assert.Equal("failed", result.GetProperty("status").GetString());
        Assert.Equal(
            "Couldn't reach TCGplayer. Nothing was changed. Try again in a few minutes, or upload a packing slip below.",
            result.GetProperty("attemptFailureMessage").GetString()
        );
        Assert.Empty(Closed(result));
        Assert.Equal([1, 2, 3, 4], await store.ListedAsync([1, 2, 3, 4]));
    }

    [Fact]
    public async Task When_TCGplayer_fails_later_the_closed_orders_stay_closed_and_are_reported()
    {
        await using var store = await Store.OpenAsync();
        await store.SeedAsync([1, 2]);
        store.SetStatus(1, Shipped);
        store.FailDetailsAfter(1);

        var result = await store.UpdateAsync();

        Assert.Equal("failed", result.GetProperty("status").GetString());
        Assert.Equal(
            "Couldn't reach TCGplayer. Changes made before that are kept. Try again in a few minutes, or upload a packing slip below.",
            result.GetProperty("attemptFailureMessage").GetString()
        );
        Assert.Equal([(Number(1), "finished")], Closed(result));
        Assert.Equal([2], await store.ListedAsync([1, 2]));
    }

    [Fact]
    public async Task Cancelling_later_keeps_the_closed_orders_closed()
    {
        await using var store = await Store.OpenAsync();
        await store.SeedAsync([1, 2]);
        store.SetStatus(1, Shipped);
        using var cancellation = new CancellationTokenSource();
        store.Tcgplayer.Override = async request =>
        {
            if (request.Route == "search")
            {
                await cancellation.CancelAsync();
                await Task.Delay(TimeSpan.FromMilliseconds(200), CancellationToken.None);
            }

            return null;
        };

        await Assert.ThrowsAnyAsync<OperationCanceledException>(async () =>
        {
            using var response = await store.Client.PostAsync(
                "/api/imports/tcgplayer",
                content: null,
                cancellation.Token
            );
        });

        Assert.Equal([2], await store.ListedAsync([1, 2]));
    }

    [Fact]
    public async Task What_was_closed_is_sent_before_the_new_orders_so_a_cancel_can_still_show_it()
    {
        await using var store = await Store.OpenAsync();
        await store.SeedAsync([1]);
        store.SetStatus(1, Shipped);

        var lines = await ImportUiTestSupport.PostTcgplayerAsync(store.Client);

        using var first = JsonDocument.Parse(lines[0]);
        Assert.Equal(0, first.RootElement.GetProperty("ordersProcessed").GetInt32());
        Assert.Equal([(Number(1), "finished")], Closed(first.RootElement));
    }

    [Fact]
    public async Task A_closed_order_keeps_its_reason_time_and_history_and_leaves_every_list_and_count()
    {
        await using var store = await Store.OpenAsync();
        await store.SeedAsync([1], status: OrderStatus.Picked);
        await store.SeedAsync([2]);
        store.SetStatus(1, Shipped);
        store.SetStatus(2, Cancelled);
        store.Tcgplayer.OpenOrderNumbers = [];
        var before = DateTimeOffset.UtcNow;

        await store.UpdateAsync();

        var picked = await store.RowAsync(1);
        Assert.Equal(CloseReason.Finished, picked.CloseReason);
        Assert.InRange(picked.ClosedAt!.Value, before, DateTimeOffset.UtcNow);
        Assert.Null(picked.DeletedAt);
        Assert.Equal(OrderStatus.Picked, picked.Status);
        Assert.Equal(PickOutcome.Picked, Assert.Single(picked.OrderLines).PickOutcome);
        Assert.Equal(CloseReason.Cancelled, (await store.RowAsync(2)).CloseReason);

        Assert.Empty(await store.OrdersAsync());
        var home = await store.GetAsync("/api/dashboard");
        Assert.False(home.GetProperty("hasOrders").GetBoolean());
        Assert.Equal(0, home.GetProperty("waitingToBePacked").GetInt32());
        Assert.Equal(0, (await store.GetAsync("/api/packing/awaiting")).GetArrayLength());

        var id = (await store.RowAsync(2)).Id;
        Assert.Equal(HttpStatusCode.NotFound, await store.PostAsync($"/api/orders/{id}/claim"));
        Assert.Equal(
            HttpStatusCode.NotFound,
            await store.PostAsync($"/api/orders/{picked.Id}/packed")
        );
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await store.Client.GetAsync($"/api/packing/orders/{Number(1)}")).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await store.Client.GetAsync($"/api/orders/{id}")).StatusCode
        );
    }

    [Fact]
    public async Task A_closed_order_is_never_imported_again()
    {
        await using var store = await Store.OpenAsync();
        await ImportUiTestSupport.PostFixtureAsync(store.Client, "valid-multi-order-batch.pdf");
        await store.WithContextAsync(context =>
            context.Orders.ExecuteUpdateAsync(set =>
                set.SetProperty(order => order.ClosedAt, DateTimeOffset.UtcNow)
                    .SetProperty(order => order.CloseReason, CloseReason.Finished)
            )
        );

        var lines = await ImportUiTestSupport.PostFixtureAsync(
            store.Client,
            "valid-multi-order-batch.pdf"
        );

        using var again = JsonDocument.Parse(lines[^1]);
        Assert.Equal(0, again.RootElement.GetProperty("succeededCount").GetInt32());
        Assert.All(
            again.RootElement.GetProperty("results").EnumerateArray(),
            result => Assert.Equal("duplicateOrder", result.GetProperty("failureCode").GetString())
        );
        Assert.Empty(await store.OrdersAsync());
    }

    [Fact]
    public async Task A_closed_order_that_is_open_again_comes_back_with_its_progress()
    {
        await using var store = await Store.OpenAsync();
        await store.SeedAsync([1, 2], status: OrderStatus.Picked);
        store.SetStatus(1, Shipped);
        store.SetStatus(2, Shipped);
        await store.UpdateAsync();
        Assert.Empty(await store.ListedAsync([1, 2]));
        store.SetStatus(1, 2); // Ready To Ship
        store.SetStatus(2, 1); // Processing, which this store doesn't import

        var result = await store.UpdateAsync();

        Assert.Equal(1, result.GetProperty("reopenedCount").GetInt32());
        Assert.Empty(Closed(result));
        Assert.Equal([1], await store.ListedAsync([1, 2]));
        var back = await store.RowAsync(1);
        Assert.Null(back.ClosedAt);
        Assert.Null(back.CloseReason);
        Assert.Equal(OrderStatus.Picked, back.Status);
        Assert.Equal(PickOutcome.Picked, Assert.Single(back.OrderLines).PickOutcome);
    }

    [Fact]
    public async Task A_closed_order_whose_details_cannot_be_read_stays_closed()
    {
        await using var store = await Store.OpenAsync();
        await store.SeedAsync([1, 2]);
        store.SetStatus(1, Shipped);
        store.SetStatus(2, Shipped);
        await store.UpdateAsync();
        store.SetStatus(1, 2); // Ready To Ship again, but its details are not found.
        store.Tcgplayer.Edit(
            Number(2),
            row =>
            {
                row["orderStatusTypeId"] = 2;
                row["orderDeliveryTypeId"] = null;
            }
        );
        store.Tcgplayer.OpenOrderNumbers = [Number(1), Number(2)];
        store.Tcgplayer.Override = request =>
            Task.FromResult(
                request.Route switch
                {
                    "search" => SyntheticTcgplayerHandler.Json(
                        $$"""{"success":true,"errors":[],"totalItems":2,"results":["{{Number(1)}}","{{Number(2)}}"]}"""
                    ),
                    "details" when request.Path.Contains(Number(1)) => new HttpResponseMessage(
                        HttpStatusCode.NotFound
                    ),
                    _ => null,
                }
            );

        var result = await store.UpdateAsync();

        Assert.Equal(0, result.GetProperty("reopenedCount").GetInt32());
        Assert.Empty(await store.ListedAsync([1, 2]));
    }

    // TCGplayer's search can still list an order whose own status says it is finished.
    [Fact]
    public async Task An_order_still_listed_after_it_was_shipped_is_neither_reopened_nor_imported()
    {
        await using var store = await Store.OpenAsync();
        await store.SeedAsync([1]);
        store.SetStatus(1, Shipped);
        store.SetStatus(2, Shipped);
        store.Tcgplayer.Override = request =>
            Task.FromResult(
                request.Route == "search"
                    ? SyntheticTcgplayerHandler.Json(
                        $$"""{"success":true,"errors":[],"totalItems":2,"results":["{{Number(1)}}","{{Number(2)}}"]}"""
                    )
                    : null
            );

        var result = await store.UpdateAsync();

        Assert.Equal(0, result.GetProperty("reopenedCount").GetInt32());
        Assert.Equal(0, result.GetProperty("ordersDetected").GetInt32());
        Assert.Empty(await store.OrdersAsync());
    }

    // A slip holds a customer's address, and a closed order is never packed.
    [Fact]
    public async Task Closing_an_order_deletes_its_packing_slip_even_while_someone_holds_it()
    {
        await using var store = await Store.OpenAsync();
        await store.SeedAsync(
            [1, 2, 3, 4],
            source: OrderImportSource.PackingSlipPdf,
            withSlip: true
        );
        store.SetStatus(1, Shipped);
        store.SetStatus(2, Cancelled);
        store.SetStatus(3, Shipped);
        var heldId = (await store.RowAsync(3)).Id;
        Assert.Equal(HttpStatusCode.OK, await store.PostAsync($"/api/orders/{heldId}/claim"));

        await store.UpdateAsync();

        Assert.Null((await store.RowAsync(1)).PackingSlip);
        Assert.Null((await store.RowAsync(2)).PackingSlip);
        Assert.Null((await store.RowAsync(3)).PackingSlip);
        Assert.NotNull((await store.RowAsync(4)).PackingSlip);
    }

    [Fact]
    public async Task The_update_sets_the_type_and_order_time_of_orders_already_here()
    {
        await using var store = await Store.OpenAsync();
        // Uploaded as shipping, with its slip, though TCGplayer says it is a pickup.
        await store.SeedAsync([14], source: OrderImportSource.PackingSlipPdf, withSlip: true);
        // TCGplayer has no usable date for this one: what is known here stays.
        var known = DateTimeOffset.Parse("2026-10-01T09:00:00Z");
        await store.SeedAsync([3], orderedAt: known);
        await store.SeedAsync([1], FulfillmentType.InStorePickup);

        await store.UpdateAsync();

        var pickup = await store.RowAsync(14);
        Assert.Equal(FulfillmentType.InStorePickup, pickup.FulfillmentType);
        Assert.Equal(DateTimeOffset.Parse("2026-10-08T09:30:00Z"), pickup.OrderedAt);
        // A slip exists only for packing, which a pickup never enters.
        Assert.Null(pickup.PackingSlip);
        Assert.Equal(known, (await store.RowAsync(3)).OrderedAt);
        Assert.Equal(FulfillmentType.Shipping, (await store.RowAsync(1)).FulfillmentType);
    }

    [Fact]
    public async Task A_closed_order_that_was_picked_is_reported_with_where_it_was_put()
    {
        await using var store = await Store.OpenAsync();
        // Put in the back as a shipping order, though TCGplayer now says it is a pickup.
        await store.SeedAsync([14], status: OrderStatus.Picked);
        await store.SeedAsync([1], status: OrderStatus.Packed);
        await store.SeedAsync([2]);
        store.SetPickupStatus(14, Cancelled);
        store.SetStatus(1, Cancelled);
        store.SetStatus(2, Cancelled);

        var result = await store.UpdateAsync();

        Assert.Equal(
            [
                (Number(1), true, "shipping"),
                (Number(2), false, "shipping"),
                (Number(14), true, "shipping"),
            ],
            result
                .GetProperty("closed")
                .EnumerateArray()
                .Select(order =>
                    (
                        order.GetProperty("tcgplayerOrderId").GetString()!,
                        order.GetProperty("wasPicked").GetBoolean(),
                        order.GetProperty("fulfillmentType").GetString()!
                    )
                )
                .Order()
        );
    }

    [Fact]
    public async Task A_closed_order_that_needed_attention_is_reported_as_such()
    {
        await using var store = await Store.OpenAsync();
        await store.SeedAsync([1], status: OrderStatus.NeedsAttention);
        await store.SeedAsync([2]);
        store.SetStatus(1, Cancelled);
        store.SetStatus(2, Cancelled);

        var result = await store.UpdateAsync();

        Assert.Equal(
            [(Number(1), true, false), (Number(2), false, false)],
            result
                .GetProperty("closed")
                .EnumerateArray()
                .Select(order =>
                    (
                        order.GetProperty("tcgplayerOrderId").GetString()!,
                        order.GetProperty("needsAttention").GetBoolean(),
                        order.GetProperty("wasPicked").GetBoolean()
                    )
                )
                .Order()
        );
    }

    [Fact]
    public async Task An_order_closed_while_someone_holds_it_stays_listed_and_is_reported_with_who()
    {
        await using var store = await Store.OpenAsync();
        await store.SeedAsync([1]);
        store.SetStatus(1, Cancelled);
        var id = (await store.RowAsync(1)).Id;
        Assert.Equal(HttpStatusCode.OK, await store.PostAsync($"/api/orders/{id}/claim"));

        var result = await store.UpdateAsync();

        var closed = Assert.Single(result.GetProperty("closed").EnumerateArray());
        Assert.Equal("Import User", closed.GetProperty("claimedByEmployeeName").GetString());
        Assert.Equal([1], await store.ListedAsync([1]));
        var desk = await store.GetAsync($"/api/packing/orders/{id}");
        Assert.False(desk.GetProperty("canPack").GetBoolean());
        Assert.Equal(
            "This order was cancelled on TCGplayer.",
            desk.GetProperty("blockedReason").GetString()
        );
        // It is reported once, not on every update.
        Assert.Empty(Closed(await store.UpdateAsync()));
    }

    [Fact]
    public async Task Existing_orders_are_read_many_at_a_time_and_nothing_else_is_asked_for()
    {
        await using var store = await Store.OpenAsync();
        await store.SeedAsync([1, 2, 3, 4, 5]);
        store.Tcgplayer.OpenOrderNumbers = [];

        await store.UpdateAsync();

        // Two at a time, then the search and nothing to import.
        Assert.Equal(
            ["store", "manifest", "details", "details", "details", "search"],
            store.Tcgplayer.Requests.Select(request => request.Route)
        );
    }

    [Fact]
    public async Task The_update_is_logged_as_counts_only()
    {
        var logs = new ImportTestSupport.CapturingLoggerProvider();
        await using var store = await Store.OpenAsync(logs);
        await store.SeedAsync([1, 2, 3, 4]);
        await store.SeedAsync("NOT-ON-TCGPLAYER");
        store.SetStatus(1, Shipped);
        store.SetStatus(2, Shipped);
        store.SetStatus(3, Cancelled);

        await store.UpdateAsync();

        var entry = Assert.Single(
            logs.Entries,
            entry => entry.Message.Contains("orders already here", StringComparison.Ordinal)
        );
        Assert.Equal(5, entry.GetState<int>("OrdersChecked"));
        Assert.Equal(1, entry.GetState<int>("OrdersNotFound"));
        Assert.Equal(2, entry.GetState<int>("OrdersFinished"));
        Assert.Equal(1, entry.GetState<int>("OrdersCancelled"));
        Assert.Equal(0, entry.GetState<int>("OrdersStillBeingPicked"));
        Assert.DoesNotContain("SYN-", entry.Message);
        Assert.All(
            logs.Entries,
            logged => Assert.DoesNotContain("test.customer@example.test", logged.Message)
        );
    }

    private static string Number(int index) => SyntheticTcgplayerHandler.OrderNumber(index);

    private static (string Number, string Reason)[] Closed(JsonElement snapshot) =>
        [
            .. snapshot
                .GetProperty("closed")
                .EnumerateArray()
                .Select(order =>
                    (
                        order.GetProperty("tcgplayerOrderId").GetString()!,
                        order.GetProperty("reason").GetString()!
                    )
                )
                .Order(),
        ];

    /// <summary>The app with someone signed in, its database, and a TCGplayer tests can change.</summary>
    private sealed class Store : IAsyncDisposable
    {
        private readonly AuthWebApplicationFactory _root = new();
        private readonly WebApplicationFactory<Program> _factory;

        public SyntheticTcgplayerHandler Tcgplayer { get; } = new();

        public HttpClient Client { get; private set; } = null!;

        private Store(ILoggerProvider? logs)
        {
            _factory = ImportUiTestSupport.WithTcgplayerStub(_root, Tcgplayer);
            if (logs is not null)
            {
                _factory = _factory.WithWebHostBuilder(builder =>
                    builder.ConfigureServices(services =>
                        services.AddLogging(logging => logging.AddProvider(logs))
                    )
                );
            }
        }

        public static async Task<Store> OpenAsync(ILoggerProvider? logs = null)
        {
            var store = new Store(logs);
            store.Client = await ImportUiTestSupport.LoginAsync(
                store._factory,
                EmployeeRole.ManagerAdmin
            );
            return store;
        }

        /// <summary>Signs in a picker, beside the manager who updates.</summary>
        public Task<HttpClient> LoginAsync(string username) =>
            ImportUiTestSupport.LoginAsync(_factory, EmployeeRole.Picker, username);

        public async ValueTask DisposeAsync()
        {
            Client.Dispose();
            await _factory.DisposeAsync();
            await _root.DisposeAsync();
        }

        public void SetStatus(int index, int? status) =>
            Tcgplayer.Edit(Number(index), row => row["orderStatusTypeId"] = status);

        public void SetPickupStatus(int index, int? status, int orderStatus = 1) =>
            Tcgplayer.Edit(
                Number(index),
                row =>
                {
                    row["orderDeliveryTypeId"] = 4; // InStorePickup
                    row["orderPickupStatusTypeId"] = status;
                    row["orderStatusTypeId"] = orderStatus;
                }
            );

        /// <summary>TCGplayer stops answering after this many requests for order details.</summary>
        public void FailDetailsAfter(int count)
        {
            var seen = 0;
            Tcgplayer.Override = request =>
                Task.FromResult(
                    request.Route == "details" && Interlocked.Increment(ref seen) > count
                        ? new HttpResponseMessage(HttpStatusCode.ServiceUnavailable)
                        : null
                );
        }

        public async Task SeedAsync(
            int[] indexes,
            FulfillmentType type = FulfillmentType.Shipping,
            OrderStatus status = OrderStatus.Ready,
            OrderImportSource source = OrderImportSource.TcgplayerApi,
            DateTimeOffset? orderedAt = null,
            bool withSlip = false,
            string? customerName = null
        )
        {
            foreach (var index in indexes)
            {
                await SeedAsync(
                    Number(index),
                    type,
                    status,
                    source,
                    orderedAt,
                    withSlip,
                    customerName
                );
            }
        }

        public Task SeedAsync(
            string number,
            FulfillmentType type = FulfillmentType.Shipping,
            OrderStatus status = OrderStatus.Ready,
            OrderImportSource source = OrderImportSource.TcgplayerApi,
            DateTimeOffset? orderedAt = null,
            bool withSlip = false,
            string? customerName = null
        ) =>
            WithContextAsync(async context =>
            {
                var isPicked = status is OrderStatus.Picked or OrderStatus.Packed;
                context.Orders.Add(
                    new Order
                    {
                        TcgplayerOrderId = number,
                        FulfillmentType = type,
                        Status = status,
                        CustomerName = customerName,
                        OrderedAt = orderedAt,
                        ImportedAt = DateTimeOffset.UtcNow,
                        ImportSource = source,
                        PackedAt = status == OrderStatus.Packed ? DateTimeOffset.UtcNow : null,
                        OrderLines =
                        [
                            new OrderLine
                            {
                                RawDescription = "Synthetic Card",
                                ProductLine = "Magic",
                                ProductName = "Synthetic Card",
                                Set = "Synthetic Set",
                                Condition = "Near Mint",
                                Quantity = 1,
                                PickOutcome = isPicked ? PickOutcome.Picked : null,
                            },
                        ],
                        PackingSlip = withSlip
                            ? new OrderPackingSlip
                            {
                                Content = [1, 2, 3],
                                StoredAt = DateTimeOffset.UtcNow,
                            }
                            : null,
                    }
                );
                await context.SaveChangesAsync();
            });

        /// <summary>Presses "Update orders" and returns the last snapshot.</summary>
        public async Task<JsonElement> UpdateAsync()
        {
            var lines = await ImportUiTestSupport.PostTcgplayerAsync(Client);
            using var last = JsonDocument.Parse(lines[^1]);
            return last.RootElement.Clone();
        }

        public async Task ChooseAsync(bool readyToShip, bool processing, bool received)
        {
            var response = await Client.PutAsJsonAsync(
                "/api/imports/settings",
                new
                {
                    readyToShip,
                    processing,
                    received,
                }
            );
            Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        }

        public async Task<JsonElement> GetAsync(string route)
        {
            using var body = JsonDocument.Parse(await Client.GetStringAsync(route));
            return body.RootElement.Clone();
        }

        public async Task<HttpStatusCode> PostAsync(string route) =>
            (await Client.PostAsync(route, content: null)).StatusCode;

        public async Task<IReadOnlyList<string>> OrdersAsync() =>
            [
                .. (await GetAsync("/api/orders"))
                    .EnumerateArray()
                    .Select(order => order.GetProperty("tcgplayerOrderId").GetString()!),
            ];

        /// <summary>Which of the given orders the order list still shows.</summary>
        public async Task<IReadOnlyList<int>> ListedAsync(int[] indexes)
        {
            var listed = await OrdersAsync();
            return [.. indexes.Where(index => listed.Contains(Number(index)))];
        }

        public async Task<Order> RowAsync(int index)
        {
            Order? row = null;
            await WithContextAsync(async context =>
                row = await context
                    .Orders.IgnoreQueryFilters()
                    .AsNoTracking()
                    .Include(order => order.OrderLines)
                    .Include(order => order.PackingSlip)
                    .SingleAsync(order => order.TcgplayerOrderId == Number(index))
            );
            return row!;
        }

        public async Task WithContextAsync(Func<LootSinglesDbContext, Task> action)
        {
            using var scope = _factory.Services.CreateScope();
            await action(scope.ServiceProvider.GetRequiredService<LootSinglesDbContext>());
        }
    }
}
