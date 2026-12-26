using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using LootSingles.Api.Controllers;
using LootSingles.Domain.Employees;
using LootSingles.Domain.Orders;
using LootSingles.Infrastructure.Auth;
using LootSingles.Infrastructure.Persistence;
using LootSingles.Infrastructure.Tcgplayer.Synthetic;
using LootSingles.IntegrationTests.Auth;
using LootSingles.IntegrationTests.ImportUi;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace LootSingles.IntegrationTests.Orders;

/// <summary>
/// 021 contracts/api.md: order deletion over HTTP, Manager/Admin only (FR-010, SC-006).
/// </summary>
public sealed class OrderDeletionEndpointTests
{
    [Fact]
    public async Task Check_then_delete_removes_the_orders_from_the_list()
    {
        await using var factory = new AuthWebApplicationFactory();
        var manager = await LoginAsync(factory, "delmanager1", EmployeeRole.ManagerAdmin);
        var free = await SeedOrderAsync(factory, "DEL-FREE");
        // 023: production used to refuse this one.
        var claimed = await SeedOrderAsync(factory, "DEL-CLAIMED", claimedBy: manager.Employee);
        await SeedOrderAsync(factory, "DEL-OTHER");
        int[] orderIds = [free.Id, claimed.Id];

        var checkResponse = await manager.Client.PostAsJsonAsync(
            "/api/orders/deletion-check",
            new { orderIds }
        );
        var check = await checkResponse.Content.ReadFromJsonAsync<JsonElement>();
        var response = await manager.Client.PostAsJsonAsync(
            "/api/orders/delete",
            new { orderIds, asOf = check.GetProperty("asOf").GetDateTimeOffset() }
        );

        Assert.Equal(HttpStatusCode.OK, checkResponse.StatusCode);
        Assert.Equal(2, check.GetProperty("orderCounts").GetProperty("shipping").GetInt32());
        Assert.Equal(0, check.GetProperty("orderCounts").GetProperty("inStorePickup").GetInt32());
        Assert.False(check.GetProperty("isEveryOrder").GetBoolean());
        Assert.Equal(1, check.GetProperty("claimedCount").GetInt32());
        Assert.Equal(
            manager.Employee.DisplayName,
            Assert
                .Single(check.GetProperty("pickers").EnumerateArray())
                .GetProperty("displayName")
                .GetString()
        );
        Assert.Equal(0, check.GetProperty("withUnresolvedIssueCount").GetInt32());
        Assert.Equal(0, check.GetProperty("startedCount").GetInt32());
        Assert.Equal(0, check.GetProperty("finishedCount").GetInt32());
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(2, body.GetProperty("deletedCount").GetInt32());
        Assert.Empty(body.GetProperty("kept").EnumerateArray());
        Assert.Equal(["DEL-OTHER"], await ListedOrderIdsAsync(manager.Client));
    }

    [Fact]
    public async Task An_order_claimed_after_the_check_is_kept_and_reported()
    {
        await using var factory = new AuthWebApplicationFactory();
        var manager = await LoginAsync(factory, "delmanager2", EmployeeRole.ManagerAdmin);
        var picker = await LoginAsync(factory, "delpicker2", EmployeeRole.Picker);
        var order = await SeedOrderAsync(factory, "DEL-RACED");
        var checkResponse = await manager.Client.PostAsJsonAsync(
            "/api/orders/deletion-check",
            new { orderIds = new[] { order.Id } }
        );
        var check = await checkResponse.Content.ReadFromJsonAsync<JsonElement>();
        var claim = await picker.Client.PostAsync($"/api/orders/{order.Id}/claim", null);
        Assert.Equal(HttpStatusCode.OK, claim.StatusCode);

        var response = await manager.Client.PostAsJsonAsync(
            "/api/orders/delete",
            new
            {
                orderIds = new[] { order.Id },
                asOf = check.GetProperty("asOf").GetDateTimeOffset(),
            }
        );

        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        var kept = Assert.Single(body.GetProperty("kept").EnumerateArray());
        Assert.Equal(order.Id, kept.GetProperty("orderId").GetInt32());
        Assert.Equal("DEL-RACED", kept.GetProperty("tcgplayerOrderId").GetString());
        Assert.Equal(
            picker.Employee.DisplayName,
            kept.GetProperty("claimedByEmployeeName").GetString()
        );
        Assert.Contains("DEL-RACED", await ListedOrderIdsAsync(manager.Client));
    }

    [Fact]
    public async Task The_picker_of_a_deleted_order_is_told_it_is_gone_and_can_claim_another()
    {
        await using var factory = new AuthWebApplicationFactory();
        var manager = await LoginAsync(factory, "delmanager3", EmployeeRole.ManagerAdmin);
        var picker = await LoginAsync(factory, "delpicker3", EmployeeRole.Picker);
        var order = await SeedOrderAsync(factory, "DEL-HELD");
        var next = await SeedOrderAsync(factory, "DEL-NEXT");
        await picker.Client.PostAsync($"/api/orders/{order.Id}/claim", null);

        await DeleteAsync(manager.Client, order.Id);

        await AssertErrorAsync(
            await picker.Client.PostAsync($"/api/orders/{order.Id}/release", null),
            HttpStatusCode.NotFound,
            "order_not_found"
        );
        var claim = await picker.Client.PostAsync($"/api/orders/{next.Id}/claim", null);
        Assert.Equal(HttpStatusCode.OK, claim.StatusCode);
    }

    [Fact]
    public async Task No_orders_or_a_time_that_did_not_come_from_the_check_is_refused()
    {
        await using var factory = new AuthWebApplicationFactory();
        var manager = await LoginAsync(factory, "badrequests", EmployeeRole.ManagerAdmin);
        var order = await SeedOrderAsync(factory, "DEL-BAD");
        int[] orderIds = [order.Id];
        var asOf = DateTimeOffset.UtcNow;

        Task<HttpResponseMessage> Post(string action, object body) =>
            manager.Client.PostAsJsonAsync($"/api/orders/{action}", body);

        await AssertErrorAsync(
            await Post("deletion-check", new { orderIds = Array.Empty<int>() }),
            HttpStatusCode.BadRequest,
            "no_orders_given"
        );
        await AssertErrorAsync(
            await Post("delete", new { asOf }),
            HttpStatusCode.BadRequest,
            "no_orders_given"
        );
        await AssertErrorAsync(
            await Post("delete", new { orderIds }),
            HttpStatusCode.BadRequest,
            "invalid_as_of"
        );
        await AssertErrorAsync(
            await Post("delete", new { orderIds, asOf = asOf.AddHours(1) }),
            HttpStatusCode.BadRequest,
            "invalid_as_of"
        );
        Assert.Contains("DEL-BAD", await ListedOrderIdsAsync(manager.Client));
    }

    [Fact]
    public async Task A_picker_gets_403_and_nothing_is_deleted()
    {
        await using var factory = new AuthWebApplicationFactory();
        var picker = await LoginAsync(factory, "scopepicker", EmployeeRole.Picker);
        var order = await SeedOrderAsync(factory, "PICKER-CANT");
        int[] orderIds = [order.Id];

        var check = await picker.Client.PostAsJsonAsync(
            "/api/orders/deletion-check",
            new { orderIds }
        );
        var delete = await picker.Client.PostAsJsonAsync(
            "/api/orders/delete",
            new { orderIds, asOf = DateTimeOffset.UtcNow }
        );

        Assert.Equal(HttpStatusCode.Forbidden, check.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, delete.StatusCode);
        Assert.Contains("PICKER-CANT", await ListedOrderIdsAsync(picker.Client));
    }

    [Fact]
    public async Task The_operations_this_replaces_are_gone()
    {
        await using var factory = new AuthWebApplicationFactory();
        var manager = await LoginAsync(factory, "oldmanager", EmployeeRole.ManagerAdmin);
        var order = await SeedOrderAsync(factory, "DEL-OLD");

        await manager.Client.DeleteAsync($"/api/orders/{order.Id}");
        await manager.Client.PostAsJsonAsync(
            "/api/orders/delete-all",
            new { asOf = DateTimeOffset.UtcNow }
        );

        Assert.Contains("DEL-OLD", await ListedOrderIdsAsync(manager.Client));
    }

    [Fact]
    public async Task Re_importing_a_deleted_PDF_order_creates_a_new_visible_order_and_leaves_the_deleted_row()
    {
        await using var factory = new AuthWebApplicationFactory();
        var manager = await LoginAsync(factory, "pdfreimport", EmployeeRole.ManagerAdmin);
        await ImportUiTestSupport.PostFixtureAsync(manager.Client, "valid-multi-order-batch.pdf");
        var (deletedId, tcgplayerOrderId) = await FirstVisibleOrderAsync(factory);
        await DeleteAsync(manager.Client, deletedId);
        var before = await DeletedRowAsync(factory, deletedId);

        var lines = await ImportUiTestSupport.PostFixtureAsync(
            manager.Client,
            "valid-multi-order-batch.pdf"
        );

        using var terminal = JsonDocument.Parse(lines[^1]);
        Assert.Contains(
            terminal.RootElement.GetProperty("results").EnumerateArray(),
            item =>
                item.GetProperty("sourceOrderIdentifier").GetString() == tcgplayerOrderId
                && item.GetProperty("outcome").GetString() == "succeeded"
        );
        await AssertReimportedAsync(factory, tcgplayerOrderId, deletedId, before);
    }

    [Fact]
    public async Task Re_importing_a_deleted_API_order_creates_a_new_visible_order_and_leaves_the_deleted_row()
    {
        await using var root = new AuthWebApplicationFactory();
        var stub = new SyntheticTcgplayerHandler();
        await using var factory = ImportUiTestSupport.WithTcgplayerStub(root, stub);
        var manager = await LoginAsync(factory, "apireimport", EmployeeRole.ManagerAdmin);
        await ImportUiTestSupport.PostTcgplayerAsync(manager.Client);
        var (deletedId, tcgplayerOrderId) = await FirstVisibleOrderAsync(factory);
        await DeleteAsync(manager.Client, deletedId);
        var before = await DeletedRowAsync(factory, deletedId);

        await ImportUiTestSupport.PostTcgplayerAsync(manager.Client);

        await AssertReimportedAsync(factory, tcgplayerOrderId, deletedId, before);
    }

    private static async Task AssertReimportedAsync(
        WebApplicationFactory<Program> factory,
        string tcgplayerOrderId,
        int deletedId,
        (DateTimeOffset? DeletedAt, int? DeletedBy) before
    )
    {
        using var scope = factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<LootSinglesDbContext>();
        var rows = await context
            .Orders.IgnoreQueryFilters()
            .Where(order => order.TcgplayerOrderId == tcgplayerOrderId)
            .ToListAsync();

        Assert.Equal(2, rows.Count);
        var visible = Assert.Single(rows, order => order.DeletedAt == null);
        Assert.NotEqual(deletedId, visible.Id);
        Assert.Equal(OrderStatus.Ready, visible.Status);
        var deleted = Assert.Single(rows, order => order.Id == deletedId);
        Assert.Equal(before.DeletedAt, deleted.DeletedAt);
        Assert.Equal(before.DeletedBy, deleted.DeletedByEmployeeId);
    }

    private static async Task<(int Id, string TcgplayerOrderId)> FirstVisibleOrderAsync(
        WebApplicationFactory<Program> factory
    )
    {
        using var scope = factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<LootSinglesDbContext>();
        var order = await context.Orders.OrderBy(o => o.Id).FirstAsync();
        return (order.Id, order.TcgplayerOrderId);
    }

    private static async Task<(DateTimeOffset? DeletedAt, int? DeletedBy)> DeletedRowAsync(
        WebApplicationFactory<Program> factory,
        int orderId
    )
    {
        using var scope = factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<LootSinglesDbContext>();
        var row = await context
            .Orders.IgnoreQueryFilters()
            .AsNoTracking()
            .SingleAsync(order => order.Id == orderId);
        return (row.DeletedAt, row.DeletedByEmployeeId);
    }

    private static async Task DeleteAsync(HttpClient client, int orderId)
    {
        var response = await client.PostAsJsonAsync(
            "/api/orders/delete",
            new { orderIds = new[] { orderId }, asOf = DateTimeOffset.UtcNow }
        );
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    private static async Task AssertErrorAsync(
        HttpResponseMessage response,
        HttpStatusCode status,
        string error
    )
    {
        Assert.Equal(status, response.StatusCode);
        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.Equal(error, document.RootElement.GetProperty("error").GetString());
    }

    private static async Task<List<string>> ListedOrderIdsAsync(HttpClient client)
    {
        var body = await client.GetFromJsonAsync<JsonElement>("/api/orders");
        return
        [
            .. body.EnumerateArray()
                .Select(item => item.GetProperty("tcgplayerOrderId").GetString()!),
        ];
    }

    private static async Task<Order> SeedOrderAsync(
        WebApplicationFactory<Program> factory,
        string tcgplayerOrderId,
        Employee? claimedBy = null
    )
    {
        var order = new Order
        {
            TcgplayerOrderId = tcgplayerOrderId,
            FulfillmentType = FulfillmentType.Shipping,
            Status = OrderStatus.Ready,
            ImportedAt = DateTimeOffset.UtcNow.AddMinutes(-5),
        };
        if (claimedBy is not null)
        {
            order.Status = OrderStatus.InProgress;
            order.ClaimedByEmployeeId = claimedBy.Id;
            order.ClaimedAt = DateTimeOffset.UtcNow.AddMinutes(-4);
            order.FirstClaimedAt = order.ClaimedAt;
        }
        using var scope = factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<LootSinglesDbContext>();
        context.Orders.Add(order);
        await context.SaveChangesAsync();
        return order;
    }

    private static async Task<(HttpClient Client, Employee Employee)> LoginAsync(
        WebApplicationFactory<Program> factory,
        string username,
        EmployeeRole role
    )
    {
        var employee = new Employee
        {
            Username = username,
            NormalizedUsername = username.ToUpperInvariant(),
            DisplayName = username,
            PinHash = new Pbkdf2PinHasher().Hash("1234"),
            Role = role,
            CreatedAt = DateTimeOffset.UtcNow,
        };
        using (var scope = factory.Services.CreateScope())
        {
            var context = scope.ServiceProvider.GetRequiredService<LootSinglesDbContext>();
            context.Employees.Add(employee);
            await context.SaveChangesAsync();
        }
        var client = factory.CreateClient(
            new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") }
        );
        var login = await client.PostAsJsonAsync(
            "/api/auth/login",
            new LoginRequest(username, "1234")
        );
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        return (client, employee);
    }
}
