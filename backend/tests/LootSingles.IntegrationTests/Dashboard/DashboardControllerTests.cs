using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using LootSingles.Api.Controllers;
using LootSingles.Domain.Employees;
using LootSingles.Domain.Orders;
using LootSingles.Infrastructure.Auth;
using LootSingles.IntegrationTests.Auth;

namespace LootSingles.IntegrationTests.Dashboard;

public class DashboardControllerTests
{
    [Fact]
    public async Task GetDashboard_NoSession_ReturnsUnauthorized()
    {
        await using var factory = new AuthWebApplicationFactory();
        await factory.EnsureDatabaseCreatedAsync();
        using var client = factory.CreateAuthenticatedClient();

        var response = await client.GetAsync("/api/dashboard");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task GetDashboard_NoOrders_SaysSo()
    {
        await using var factory = new AuthWebApplicationFactory();
        using var client = await LoginAsAsync(factory, EmployeeRole.Picker);

        var root = await GetAsync(client);

        Assert.False(root.GetProperty("hasOrders").GetBoolean());
        foreach (var type in new[] { "inStorePickup", "shipping" })
        {
            var ready = root.GetProperty("readyToPick").GetProperty(type);
            Assert.Equal(0, ready.GetProperty("count").GetInt32());
            Assert.Equal(JsonValueKind.Null, ready.GetProperty("next").ValueKind);
        }
        Assert.Equal(0, Count(root, "needsAttention"));
        Assert.Equal(0, Count(root, "beingPicked"));
        Assert.Equal(0, root.GetProperty("waitingToBePacked").GetInt32());
        Assert.Equal(JsonValueKind.Null, root.GetProperty("activeClaim").ValueKind);
    }

    // 023: each type has its own next order, sorted as the Orders list is.
    [Fact]
    public async Task GetDashboard_GivesTheOldestCustomerOrderOfEachTypeAsNext()
    {
        await using var factory = new AuthWebApplicationFactory();
        using var client = await LoginAsAsync(factory, EmployeeRole.Picker);
        var early = DateTimeOffset.Parse("2026-08-20T09:00:00Z");
        var pickup = NewOrder("PICKUP-EARLY", FulfillmentType.InStorePickup, early);
        pickup.OrderLines = [NewLine(2, "Jungle"), NewLine(3, "Base Set"), NewLine(1, "Jungle")];
        await SeedAsync(
            factory,
            NewOrder("PICKUP-LATE", FulfillmentType.InStorePickup, early.AddDays(1)),
            pickup,
            NewOrder("SHIP-LATE", FulfillmentType.Shipping, early.AddDays(2)),
            NewOrder("SHIP-NO-TIME", FulfillmentType.Shipping, null)
        );

        var root = await GetAsync(client);

        Assert.True(root.GetProperty("hasOrders").GetBoolean());
        var pickups = root.GetProperty("readyToPick").GetProperty("inStorePickup");
        Assert.Equal(2, pickups.GetProperty("count").GetInt32());
        var next = pickups.GetProperty("next");
        Assert.Equal(pickup.Id, next.GetProperty("orderId").GetInt32());
        Assert.Equal("PICKUP-EARLY", next.GetProperty("tcgplayerOrderId").GetString());
        Assert.Equal("inStorePickup", next.GetProperty("fulfillmentType").GetString());
        Assert.Equal(early, next.GetProperty("orderedAt").GetDateTimeOffset());
        Assert.Equal(6, next.GetProperty("cardCount").GetInt32());
        Assert.Equal(
            ["Base Set", "Jungle"],
            next.GetProperty("sets").EnumerateArray().Select(set => set.GetString()!)
        );
        Assert.Equal(
            "SHIP-NO-TIME",
            root.GetProperty("readyToPick")
                .GetProperty("shipping")
                .GetProperty("next")
                .GetProperty("tcgplayerOrderId")
                .GetString()
        );
    }

    // 026: Home says whose orders these are, and who is picking them.
    [Fact]
    public async Task GetDashboard_NamesTheCustomerOfEveryOrderItShows()
    {
        await using var factory = new AuthWebApplicationFactory();
        using var client = await LoginAsAsync(factory, EmployeeRole.Picker);
        var held = await SeedClaimableOrderAsync(factory, "HELD", 1, "Priya Ramanathan");
        await client.PostAsync($"/api/orders/{held.Id}/claim", null);
        await SeedClaimableOrderAsync(factory, "NEXT", 1, "Marcus Oyelaran");
        var flagged = NewOrder("FLAGGED", FulfillmentType.Shipping, null);
        flagged.Status = OrderStatus.NeedsAttention;
        flagged.CustomerName = "Yuki Tanabe";
        await SeedAsync(factory, flagged);

        var root = await GetAsync(client);

        var shipping = root.GetProperty("readyToPick").GetProperty("shipping");
        Assert.Equal("Marcus Oyelaran", CustomerName(shipping.GetProperty("next")));
        Assert.Equal(
            "Yuki Tanabe",
            CustomerName(root.GetProperty("needsAttention").GetProperty("first"))
        );
        Assert.Equal("Priya Ramanathan", CustomerName(root.GetProperty("activeClaim")));
        var picking = Assert.Single(
            root.GetProperty("beingPicked").GetProperty("first").EnumerateArray()
        );
        Assert.Equal("Priya Ramanathan", CustomerName(picking));
        var me = await client.GetFromJsonAsync<JsonElement>("/api/auth/me");
        Assert.Equal(
            me.GetProperty("employeeId").GetInt32(),
            picking.GetProperty("employeeId").GetInt32()
        );
    }

    private static string? CustomerName(JsonElement order) =>
        order.GetProperty("customerName").GetString();

    // 015-pick-completion T038: driven through the real picking endpoints, not seeded directly.
    [Fact]
    public async Task GetDashboard_NamesWhatNeedsAttentionAndWhoIsPicking()
    {
        await using var factory = new AuthWebApplicationFactory();
        using var client = await LoginAsAsync(factory, EmployeeRole.Picker);
        await SeedClaimableOrderAsync(factory, "READY-ORDER", 1);
        var inProgress = await SeedClaimableOrderAsync(factory, "IN-PROGRESS-ORDER", 2);
        var flagged = await SeedClaimableOrderAsync(factory, "FLAGGED-ORDER", 2);

        await client.PostAsync($"/api/orders/{flagged.Id}/claim", null);
        await client.PostAsJsonAsync(
            $"/api/orders/{flagged.Id}/lines/{flagged.OrderLines.First().Id}/report-issue",
            new { issueType = "cardNotFound" }
        );
        await client.PostAsync($"/api/orders/{flagged.Id}/release", null);
        await client.PostAsync($"/api/orders/{inProgress.Id}/claim", null);

        var root = await GetAsync(client);

        Assert.Equal(
            1,
            root.GetProperty("readyToPick").GetProperty("shipping").GetProperty("count").GetInt32()
        );
        Assert.Equal(1, Count(root, "needsAttention"));
        var first = root.GetProperty("needsAttention").GetProperty("first");
        Assert.Equal("FLAGGED-ORDER", first.GetProperty("tcgplayerOrderId").GetString());
        Assert.Equal("Pikachu", first.GetProperty("productName").GetString());
        Assert.Equal("cardNotFound", first.GetProperty("issueType").GetString());
        Assert.Equal(1, Count(root, "beingPicked"));
        var picking = Assert.Single(
            root.GetProperty("beingPicked").GetProperty("first").EnumerateArray()
        );
        Assert.Equal("Dashboard User", picking.GetProperty("employeeName").GetString());
        Assert.Equal("IN-PROGRESS-ORDER", picking.GetProperty("tcgplayerOrderId").GetString());
        Assert.Equal(0, root.GetProperty("waitingToBePacked").GetInt32());
    }

    [Fact]
    public async Task GetDashboard_NamesTheProductNobodyLookedAtInAFinishedOrder()
    {
        await using var factory = new AuthWebApplicationFactory();
        using var client = await LoginAsAsync(factory, EmployeeRole.Picker);
        var order = await SeedClaimableOrderAsync(factory, "SHORT-ORDER", 2);
        await client.PostAsync($"/api/orders/{order.Id}/claim", null);
        await client.PostAsync(
            $"/api/orders/{order.Id}/lines/{order.OrderLines.First().Id}/pick",
            null
        );
        await client.PostAsync($"/api/orders/{order.Id}/finish", null);

        var root = await GetAsync(client);

        Assert.Equal(1, Count(root, "needsAttention"));
        var first = root.GetProperty("needsAttention").GetProperty("first");
        Assert.Equal("Pikachu", first.GetProperty("productName").GetString());
        Assert.Equal(JsonValueKind.Null, first.GetProperty("issueType").ValueKind);
    }

    [Fact]
    public async Task GetDashboard_CountsAFullyConfirmedOrderAsWaitingToBePacked()
    {
        await using var factory = new AuthWebApplicationFactory();
        using var client = await LoginAsAsync(factory, EmployeeRole.Picker);
        var order = await SeedClaimableOrderAsync(factory, "PICKED-ORDER", 2);
        await client.PostAsync($"/api/orders/{order.Id}/claim", null);
        foreach (var line in order.OrderLines)
        {
            var pick = await client.PostAsync(
                $"/api/orders/{order.Id}/lines/{line.Id}/pick",
                content: null
            );
            Assert.Equal(HttpStatusCode.OK, pick.StatusCode);
        }

        var root = await GetAsync(client);

        Assert.Equal(1, root.GetProperty("waitingToBePacked").GetInt32());
    }

    // 023: Home says when a type has nothing ready because it isn't being imported.
    [Fact]
    public async Task GetDashboard_SaysWhichTypesAreImported()
    {
        await using var factory = new AuthWebApplicationFactory();
        using var client = await LoginAsAsync(factory, EmployeeRole.ManagerAdmin);
        string[] ImportedTypes(JsonElement root) =>
            [
                .. root.GetProperty("importedTypes")
                    .EnumerateArray()
                    .Select(type => type.GetString()!),
            ];

        Assert.Equal(["inStorePickup", "shipping"], ImportedTypes(await GetAsync(client)));

        (
            await client.PutAsJsonAsync(
                "/api/imports/settings",
                new
                {
                    readyToShip = false,
                    processing = true,
                    received = false,
                }
            )
        ).EnsureSuccessStatusCode();

        Assert.Equal(["shipping"], ImportedTypes(await GetAsync(client)));
    }

    private static async Task<JsonElement> GetAsync(HttpClient client)
    {
        var response = await client.GetAsync("/api/dashboard");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private static int Count(JsonElement root, string section) =>
        root.GetProperty(section).GetProperty("count").GetInt32();

    private static Order NewOrder(
        string tcgplayerOrderId,
        FulfillmentType type,
        DateTimeOffset? orderedAt
    ) =>
        new()
        {
            TcgplayerOrderId = tcgplayerOrderId,
            FulfillmentType = type,
            Status = OrderStatus.Ready,
            OrderedAt = orderedAt,
            ImportedAt = DateTimeOffset.Parse("2026-08-25T09:00:00Z"),
            OrderLines = [NewLine(1)],
        };

    private static Task SeedAsync(AuthWebApplicationFactory factory, params Order[] orders) =>
        factory.SeedAsync(context =>
        {
            context.Orders.AddRange(orders);
            return Task.CompletedTask;
        });

    private static async Task<Order> SeedClaimableOrderAsync(
        AuthWebApplicationFactory factory,
        string tcgplayerOrderId,
        int lineCount,
        string? customerName = null
    )
    {
        var order = new Order
        {
            TcgplayerOrderId = tcgplayerOrderId,
            CustomerName = customerName,
            FulfillmentType = FulfillmentType.Shipping,
            Status = OrderStatus.Ready,
            ImportedAt = DateTimeOffset.UtcNow,
            OrderLines = Enumerable.Range(1, lineCount).Select(_ => NewLine(1)).ToList(),
        };
        await factory.SeedAsync(context =>
        {
            context.Orders.Add(order);
            return Task.CompletedTask;
        });
        return order;
    }

    private static async Task<HttpClient> LoginAsAsync(
        AuthWebApplicationFactory factory,
        EmployeeRole role
    )
    {
        var hasher = new Pbkdf2PinHasher();
        var employee = new Employee
        {
            Username = "dashboarduser",
            NormalizedUsername = "DASHBOARDUSER",
            DisplayName = "Dashboard User",
            PinHash = hasher.Hash("1234"),
            Role = role,
            CreatedAt = DateTimeOffset.UtcNow,
        };
        await factory.SeedAsync(context =>
        {
            context.Employees.Add(employee);
            return Task.CompletedTask;
        });

        var client = factory.CreateAuthenticatedClient();
        var loginResponse = await client.PostAsJsonAsync(
            "/api/auth/login",
            new LoginRequest("dashboarduser", "1234")
        );
        Assert.Equal(HttpStatusCode.OK, loginResponse.StatusCode);
        return client;
    }

    private static OrderLine NewLine(int quantity, string set = "Base Set") =>
        new()
        {
            RawDescription = "Pikachu - Base Set - #58/102 - Common - Near Mint",
            ProductLine = "Pokemon",
            ProductName = "Pikachu",
            Set = set,
            CollectorNumber = "#58/102",
            Condition = "Near Mint",
            Quantity = quantity,
        };
}
