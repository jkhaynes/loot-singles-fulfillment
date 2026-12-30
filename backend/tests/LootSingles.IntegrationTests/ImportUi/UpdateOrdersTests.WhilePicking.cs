using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using LootSingles.Domain.Employees;
using LootSingles.Domain.Orders;

namespace LootSingles.IntegrationTests.ImportUi;

/// <summary>023: an order finished or cancelled on TCGplayer while someone is picking it.</summary>
public sealed partial class UpdateOrdersTests
{
    [Theory]
    [InlineData(Cancelled, "cancelled")]
    [InlineData(Shipped, "finished")]
    public async Task A_held_closed_order_says_why_and_refuses_picks_issues_and_a_label(
        int status,
        string reason
    )
    {
        await using var store = await Store.OpenAsync();
        await store.SeedAsync([1]);
        using var picker = await store.LoginAsync("picker");
        var (id, lineId) = await ClaimAsync(store, picker, 1);
        // Picked first, so that only the closure can be what refuses the label.
        Assert.Equal(HttpStatusCode.OK, await PostAsync(picker, $"{id}/lines/{lineId}/pick"));
        store.SetStatus(1, status);
        await store.UpdateAsync();

        var page = await ReadAsync(await picker.GetAsync($"/api/orders/{id}"));
        Assert.Equal(reason, page.GetProperty("closeReason").GetString());

        await AssertClosedAsync(
            await picker.PostAsync($"/api/orders/{id}/lines/{lineId}/pick", content: null)
        );
        await AssertClosedAsync(
            await picker.PostAsync($"/api/orders/{id}/lines/{lineId}/undo-pick", content: null)
        );
        await AssertClosedAsync(
            await picker.PostAsJsonAsync(
                $"/api/orders/{id}/lines/{lineId}/report-issue",
                new { issueType = "cardNotFound" }
            )
        );
        await AssertClosedAsync(await picker.GetAsync($"/api/orders/{id}/label"));
        var row = await store.RowAsync(1);
        Assert.Equal(PickOutcome.Picked, Assert.Single(row.OrderLines).PickOutcome);
    }

    [Fact]
    public async Task An_open_order_has_no_close_reason()
    {
        await using var store = await Store.OpenAsync();
        await store.SeedAsync([1]);
        using var picker = await store.LoginAsync("picker");
        var (id, _) = await ClaimAsync(store, picker, 1);

        var page = await ReadAsync(await picker.GetAsync($"/api/orders/{id}"));
        var released = await ReadAsync(
            await picker.PostAsync($"/api/orders/{id}/release", content: null)
        );

        Assert.Equal(JsonValueKind.Null, page.GetProperty("closeReason").ValueKind);
        Assert.Equal(JsonValueKind.Null, released.GetProperty("closeReason").ValueKind);
    }

    [Fact]
    public async Task Releasing_a_closed_order_takes_it_off_the_list_and_frees_the_picker()
    {
        await using var store = await Store.OpenAsync();
        await store.SeedAsync([1, 2]);
        using var picker = await store.LoginAsync("picker");
        var (id, _) = await ClaimAsync(store, picker, 1);
        store.SetStatus(1, Cancelled);
        await store.UpdateAsync();

        var response = await picker.PostAsync($"/api/orders/{id}/release", content: null);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var released = await ReadAsync(response);
        Assert.Equal("cancelled", released.GetProperty("closeReason").GetString());
        Assert.Equal(JsonValueKind.Null, released.GetProperty("claimedByEmployeeId").ValueKind);
        await AssertGoneAsync(store, picker, id);
        await ClaimAsync(store, picker, 2);
    }

    [Fact]
    public async Task A_manager_can_force_release_a_closed_order()
    {
        await using var store = await Store.OpenAsync();
        await store.SeedAsync([1]);
        using var picker = await store.LoginAsync("picker");
        var (id, _) = await ClaimAsync(store, picker, 1);
        store.SetStatus(1, Shipped);
        await store.UpdateAsync();

        var response = await store.Client.PostAsync(
            $"/api/orders/{id}/force-release",
            content: null
        );

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(
            "finished",
            (await ReadAsync(response)).GetProperty("closeReason").GetString()
        );
        await AssertGoneAsync(store, picker, id);
    }

    private static async Task<(int Id, int LineId)> ClaimAsync(
        Store store,
        HttpClient picker,
        int index
    )
    {
        var row = await store.RowAsync(index);
        Assert.Equal(HttpStatusCode.OK, await PostAsync(picker, $"{row.Id}/claim"));
        return (row.Id, Assert.Single(row.OrderLines).Id);
    }

    /// <summary>Without another update, and for everyone.</summary>
    private static async Task AssertGoneAsync(Store store, HttpClient picker, int id)
    {
        Assert.Empty(await store.ListedAsync([1]));
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await picker.GetAsync($"/api/orders/{id}")).StatusCode
        );
        Assert.Equal(HttpStatusCode.NotFound, await PostAsync(picker, $"{id}/claim"));
        Assert.Equal(HttpStatusCode.NotFound, await store.PostAsync($"/api/orders/{id}/claim"));
    }

    private static async Task AssertClosedAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("order_closed", (await ReadAsync(response)).GetProperty("error").GetString());
    }

    private static async Task<HttpStatusCode> PostAsync(HttpClient client, string route) =>
        (await client.PostAsync($"/api/orders/{route}", content: null)).StatusCode;

    private static async Task<JsonElement> ReadAsync(HttpResponseMessage response)
    {
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return body.RootElement.Clone();
    }
}
