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
/// 023, "Import settings": managers choose which types and statuses the store imports, over the
/// real API, SQL Server and the synthetic TCGplayer source.
/// </summary>
public sealed class ImportSettingsTests
{
    private const string Route = "/api/imports/settings";
    private static readonly string Processing = SyntheticTcgplayerHandler.ProcessingOrderNumber;
    private static readonly string Pickup = SyntheticTcgplayerHandler.InStorePickupOrderNumber;

    [Fact]
    public async Task The_store_starts_with_Ready_To_Ship_and_Received_on_and_Processing_off()
    {
        await using var factory = new AuthWebApplicationFactory();
        using var client = await ImportUiTestSupport.LoginAsync(factory);

        Assert.Equal((true, false, true), await GetAsync(client));
    }

    [Fact]
    public async Task Signed_out_people_can_neither_read_nor_change_it()
    {
        await using var factory = new AuthWebApplicationFactory();
        using var client = factory.CreateClient(
            new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") }
        );

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync(Route)).StatusCode);
        Assert.Equal(
            HttpStatusCode.Unauthorized,
            (await PutAsync(client, true, true, true)).StatusCode
        );
    }

    [Fact]
    public async Task A_picker_can_read_it_but_is_refused_when_changing_it()
    {
        await using var factory = new AuthWebApplicationFactory();
        using var client = await ImportUiTestSupport.LoginAsync(factory);

        var response = await PutAsync(client, true, true, true);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal((true, false, true), await GetAsync(client));
    }

    [Fact]
    public async Task A_managers_change_is_saved_for_everyone_and_logged_with_who_made_it()
    {
        var logs = new ImportTestSupport.CapturingLoggerProvider();
        await using var root = new AuthWebApplicationFactory();
        await using var factory = root.WithWebHostBuilder(builder =>
            builder.ConfigureServices(services =>
                services.AddLogging(logging => logging.AddProvider(logs))
            )
        );
        using var manager = await ImportUiTestSupport.LoginAsync(
            factory,
            role: EmployeeRole.ManagerAdmin,
            username: "manager"
        );
        using var picker = await ImportUiTestSupport.LoginAsync(factory);

        var response = await PutAsync(manager, false, true, false);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal((false, true, false), await GetAsync(picker));
        var entry = Assert.Single(
            logs.Entries,
            entry => entry.Message.Contains("changed what is imported", StringComparison.Ordinal)
        );
        using var me = JsonDocument.Parse(await manager.GetStringAsync("/api/auth/me"));
        var managerId = me.RootElement.GetProperty("employeeId").GetInt32();
        Assert.Equal(managerId.ToString(), entry.GetState<string>("EmployeeId"));
        Assert.Contains(
            "ReadyToShip=False, Processing=True, Received=False",
            entry.Message,
            StringComparison.Ordinal
        );
    }

    [Theory]
    [InlineData("""{"readyToShip":false,"processing":false,"received":false}""")]
    [InlineData("""{"readyToShip":true}""")]
    [InlineData("{}")]
    public async Task Nothing_chosen_or_a_missing_choice_is_refused_and_changes_nothing(string body)
    {
        await using var factory = new AuthWebApplicationFactory();
        using var manager = await ImportUiTestSupport.LoginAsync(
            factory,
            role: EmployeeRole.ManagerAdmin
        );

        var response = await manager.PutAsync(
            Route,
            new StringContent(body, System.Text.Encoding.UTF8, "application/json")
        );

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal((true, false, true), await GetAsync(manager));
    }

    // Every combination that can be saved.
    [Theory]
    [InlineData(true, false, true)]
    [InlineData(true, true, true)]
    [InlineData(false, true, true)]
    [InlineData(true, false, false)]
    [InlineData(true, true, false)]
    [InlineData(false, true, false)]
    [InlineData(false, false, true)]
    public async Task An_import_brings_in_exactly_the_chosen_orders_and_always_sends_all_three_filters(
        bool readyToShip,
        bool processing,
        bool received
    )
    {
        await using var root = new AuthWebApplicationFactory();
        var stub = new SyntheticTcgplayerHandler();
        await using var factory = ImportUiTestSupport.WithTcgplayerStub(root, stub);
        using var manager = await ImportUiTestSupport.LoginAsync(
            factory,
            role: EmployeeRole.ManagerAdmin
        );
        await PutAsync(manager, readyToShip, processing, received);

        var lines = await ImportUiTestSupport.PostTcgplayerAsync(manager);

        // SYN-0006 and SYN-0007 are ready to ship and rejected by the shared validation.
        var readyOrders = Enumerable
            .Range(1, 10)
            .Select(SyntheticTcgplayerHandler.OrderNumber)
            .ToArray();
        string[] chosen =
        [
            .. readyToShip ? readyOrders : [],
            .. received ? new[] { Pickup } : [],
            .. processing ? new[] { Processing } : [],
        ];
        using var terminal = JsonDocument.Parse(lines[^1]);
        Assert.Equal(
            chosen.Order(),
            terminal
                .RootElement.GetProperty("results")
                .EnumerateArray()
                .Select(result => result.GetProperty("sourceOrderIdentifier").GetString())
                .Order()
        );
        // Orders that are off are not counted either.
        Assert.Equal(chosen.Length, terminal.RootElement.GetProperty("ordersDetected").GetInt32());
        Assert.Equal(
            chosen.Except(["SYN-0006-A1", "SYN-0007-A1"]).Order(),
            (await OrdersAsync(factory)).Select(order => order.TcgplayerOrderId).Order()
        );

        var searches = stub.Requests.Where(request => request.Route == "search").ToArray();
        Assert.NotEmpty(searches);
        Assert.All(
            searches,
            search =>
            {
                Assert.NotEmpty(search.QueryIds("orderStatusIds")!);
                Assert.NotEmpty(search.QueryIds("pickupStatusIds")!);
                Assert.Equal([1], search.QueryIds("orderTypeIds")!);
            }
        );
    }

    [Fact]
    public async Task A_pickup_comes_in_with_its_type_and_all_its_lines_and_the_result_says_so()
    {
        await using var root = new AuthWebApplicationFactory();
        var stub = new SyntheticTcgplayerHandler { OpenOrderNumbers = [Pickup, "SYN-0001-A1"] };
        await using var factory = ImportUiTestSupport.WithTcgplayerStub(root, stub);
        using var client = await ImportUiTestSupport.LoginAsync(factory);

        var lines = await ImportUiTestSupport.PostTcgplayerAsync(client);

        var pickup = (await OrdersAsync(factory)).Single(order => order.TcgplayerOrderId == Pickup);
        Assert.Equal(FulfillmentType.InStorePickup, pickup.FulfillmentType);
        Assert.Equal(3, pickup.OrderLines.Count);
        using var terminal = JsonDocument.Parse(lines[^1]);
        var types = terminal
            .RootElement.GetProperty("results")
            .EnumerateArray()
            .ToDictionary(
                result => result.GetProperty("sourceOrderIdentifier").GetString()!,
                result => result.GetProperty("fulfillmentType").GetString()
            );
        Assert.Equal("inStorePickup", types[Pickup]);
        Assert.Equal("shipping", types["SYN-0001-A1"]);
    }

    [Fact]
    public async Task A_change_during_an_import_applies_to_the_next_one()
    {
        await using var root = new AuthWebApplicationFactory();
        var stub = new SyntheticTcgplayerHandler { OpenOrderNumbers = ["SYN-0001-A1", Pickup] };
        await using var factory = ImportUiTestSupport.WithTcgplayerStub(root, stub);
        using var manager = await ImportUiTestSupport.LoginAsync(
            factory,
            role: EmployeeRole.ManagerAdmin
        );
        // The manifest is read after the import has started and before it searches.
        stub.Override = async request =>
        {
            if (request.Route == "manifest")
                await PutAsync(manager, true, false, false);
            return null;
        };

        await ImportUiTestSupport.PostTcgplayerAsync(manager);

        Assert.Equal((true, false, false), await GetAsync(manager));
        Assert.Contains(await OrdersAsync(factory), order => order.TcgplayerOrderId == Pickup);
    }

    [Fact]
    public async Task Turning_a_type_off_leaves_the_orders_already_here_alone()
    {
        await using var root = new AuthWebApplicationFactory();
        var stub = new SyntheticTcgplayerHandler { OpenOrderNumbers = ["SYN-0001-A1", Pickup] };
        await using var factory = ImportUiTestSupport.WithTcgplayerStub(root, stub);
        using var manager = await ImportUiTestSupport.LoginAsync(
            factory,
            role: EmployeeRole.ManagerAdmin
        );
        await ImportUiTestSupport.PostTcgplayerAsync(manager);

        await PutAsync(manager, true, false, false);
        var lines = await ImportUiTestSupport.PostTcgplayerAsync(manager);

        // Not even counted as already here.
        Assert.DoesNotContain(lines, line => line.Contains(Pickup, StringComparison.Ordinal));
        var pickup = (await OrdersAsync(factory)).Single(order => order.TcgplayerOrderId == Pickup);
        Assert.Equal(OrderStatus.Ready, pickup.Status);
        Assert.Equal(3, pickup.OrderLines.Count);
    }

    private static async Task<(bool, bool, bool)> GetAsync(HttpClient client)
    {
        using var settings = JsonDocument.Parse(await client.GetStringAsync(Route));
        return (
            settings.RootElement.GetProperty("readyToShip").GetBoolean(),
            settings.RootElement.GetProperty("processing").GetBoolean(),
            settings.RootElement.GetProperty("received").GetBoolean()
        );
    }

    private static Task<HttpResponseMessage> PutAsync(
        HttpClient client,
        bool readyToShip,
        bool processing,
        bool received
    ) =>
        client.PutAsJsonAsync(
            Route,
            new
            {
                readyToShip,
                processing,
                received,
            }
        );

    private static async Task<List<Order>> OrdersAsync(WebApplicationFactory<Program> factory)
    {
        using var scope = factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<LootSinglesDbContext>();
        return await context.Orders.Include(order => order.OrderLines).AsNoTracking().ToListAsync();
    }
}
