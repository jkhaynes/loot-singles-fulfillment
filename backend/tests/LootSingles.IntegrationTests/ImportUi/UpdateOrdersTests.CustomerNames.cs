using System.Text.Json.Nodes;
using LootSingles.Domain.Orders;
using LootSingles.IntegrationTests.Import;

namespace LootSingles.IntegrationTests.ImportUi;

/// <summary>026: whose order each one is, as an update learns it and the order list tells it.</summary>
public sealed partial class UpdateOrdersTests
{
    [Fact]
    public async Task New_orders_arrive_with_their_customers_name_when_TCGplayer_gives_one()
    {
        await using var store = await Store.OpenAsync();

        await store.UpdateAsync();

        var names = await NamesAsync(store);
        Assert.Equal("Priya Ramanathan", names[Number(1)]);
        Assert.Equal("Bartholomew Featherstonehaugh-Cholmondeley", names[Number(3)]);
        Assert.Equal("Lucía Fernández Ortega", names[Number(9)]);
        Assert.Null(names[Number(8)]);
    }

    [Theory]
    [InlineData("null")]
    [InlineData("\"Priya Ramanathan\"")]
    [InlineData("[1, 2]")]
    [InlineData("""{"firstName":{"value":"Priya"},"lastName":null}""")]
    public async Task A_customer_in_an_odd_form_costs_the_name_and_nothing_else(string customer)
    {
        await using var store = await Store.OpenAsync();
        store.Tcgplayer.OpenOrderNumbers = [Number(1), Number(2)];
        store.Tcgplayer.Edit(Number(1), row => row["customer"] = JsonNode.Parse(customer));

        var result = await store.UpdateAsync();

        Assert.Equal("completed", result.GetProperty("status").GetString());
        var names = await NamesAsync(store);
        Assert.Null(names[Number(1)]);
        Assert.Equal("Marcus Oyelaran", names[Number(2)]);
    }

    [Fact]
    public async Task A_name_of_any_length_is_kept_whole()
    {
        await using var store = await Store.OpenAsync();
        var longName = string.Join(' ', Enumerable.Repeat("Featherstonehaugh", 60));
        store.Tcgplayer.OpenOrderNumbers = [Number(1)];
        SetCustomer(store, 1, longName, "Smith");

        await store.UpdateAsync();

        Assert.Equal($"{longName} Smith", (await NamesAsync(store))[Number(1)]);
    }

    [Fact]
    public async Task The_update_sets_the_name_of_API_orders_already_here_and_counts_it()
    {
        var logs = new ImportTestSupport.CapturingLoggerProvider();
        await using var store = await Store.OpenAsync(logs);
        store.Tcgplayer.OpenOrderNumbers = [];
        // The fixtures' own type, so that only the name can be what is corrected.
        await store.SeedAsync([1]);
        await store.SeedAsync([2], customerName: "Marcus Oyelaran");
        await store.SeedAsync([5], customerName: "dana whitlock");
        // TCGplayer gives no name for this one: what is known here stays.
        await store.SeedAsync([8], customerName: "Known Here");
        await store.UpdateAsync(); // Sets the order times too.
        await store.WithContextAsync(async context =>
        {
            foreach (var order in context.Orders)
            {
                if (order.TcgplayerOrderId == Number(1))
                    order.CustomerName = null;
                if (order.TcgplayerOrderId == Number(5))
                    order.CustomerName = "dana whitlock";
            }
            await context.SaveChangesAsync();
        });

        await store.UpdateAsync();

        Assert.Equal(
            2,
            logs.Entries.Last(entry =>
                    entry.Message.Contains("orders already here", StringComparison.Ordinal)
                )
                .GetState<int>("OrdersCorrected")
        );
        var names = await NamesAsync(store);
        Assert.Equal("Priya Ramanathan", names[Number(1)]);
        Assert.Equal("Marcus Oyelaran", names[Number(2)]);
        Assert.Equal("Dana Whitlock", names[Number(5)]);
        Assert.Equal("Known Here", names[Number(8)]);
        Assert.All(
            logs.Entries.SelectMany(entry =>
                entry.State.Select(pair => pair.Value?.ToString() ?? "").Append(entry.Message)
            ),
            text =>
            {
                Assert.DoesNotContain("Ramanathan", text, StringComparison.OrdinalIgnoreCase);
                Assert.DoesNotContain("Whitlock", text, StringComparison.OrdinalIgnoreCase);
            }
        );
    }

    [Fact]
    public async Task An_order_from_a_packing_slip_gets_no_name_from_an_update()
    {
        await using var store = await Store.OpenAsync();
        await store.SeedAsync([1], source: OrderImportSource.PackingSlipPdf);

        await store.UpdateAsync();

        // The update did reach it: it now has its order time.
        Assert.NotNull((await store.RowAsync(1)).OrderedAt);
        Assert.Null((await NamesAsync(store))[Number(1)]);
    }

    private static void SetCustomer(Store store, int index, string? firstName, string? lastName) =>
        store.Tcgplayer.Edit(
            Number(index),
            row =>
                row["customer"] = new JsonObject
                {
                    ["firstName"] = firstName,
                    ["lastName"] = lastName,
                }
        );

    /// <summary>What the order list calls each customer, by order number.</summary>
    private static async Task<Dictionary<string, string?>> NamesAsync(Store store) =>
        (await store.GetAsync("/api/orders"))
            .EnumerateArray()
            .ToDictionary(
                order => order.GetProperty("tcgplayerOrderId").GetString()!,
                order => order.GetProperty("customerName").GetString()
            );
}
