using System.Net;
using System.Text.Json;
using LootSingles.Infrastructure.Tcgplayer.Synthetic;

namespace LootSingles.IntegrationTests.Tcgplayer;

/// <summary>
/// T072: the stub's search honours its filters the way the live search does, each covering only
/// part of the orders (research.md §3), so the import tests over it catch a search that drops a
/// filter. The query-level regression test for the first live press, which sent one filter only
/// and imported long-collected pickup orders.
/// </summary>
public sealed class SyntheticTcgplayerHandlerTests
{
    // The fixture manifest's ids for the default names: Ready To Ship, Received, Normal.
    private const string Statuses = "orderStatusIds=2";
    private const string PickupStatuses = "pickupStatusIds=1";
    private const string Types = "orderTypeIds=1";

    [Fact]
    public async Task A_search_with_all_three_filters_returns_the_open_orders_and_the_received_pickup_order()
    {
        var numbers = await SearchAsync($"{Statuses}&{PickupStatuses}&{Types}");

        Assert.Equal(
            Enumerable
                .Range(1, 10)
                .Select(SyntheticTcgplayerHandler.OrderNumber)
                .Append(SyntheticTcgplayerHandler.InStorePickupOrderNumber),
            numbers
        );
    }

    [Fact]
    public async Task A_search_missing_pickupStatusIds_leaks_a_picked_up_pickup_order()
    {
        var numbers = await SearchAsync($"{Statuses}&{Types}");

        Assert.Contains(SyntheticTcgplayerHandler.OrderNumber(12), numbers);
        Assert.DoesNotContain(SyntheticTcgplayerHandler.OrderNumber(11), numbers);
        Assert.DoesNotContain(SyntheticTcgplayerHandler.OrderNumber(13), numbers);
    }

    [Theory]
    [InlineData($"{PickupStatuses}&{Types}", 11)]
    [InlineData($"{Statuses}&{PickupStatuses}", 13)]
    public async Task A_search_missing_another_filter_leaks_the_orders_only_it_excludes(
        string query,
        int leaked
    )
    {
        var numbers = await SearchAsync(query);

        Assert.Equal(
            [SyntheticTcgplayerHandler.OrderNumber(leaked)],
            SyntheticTcgplayerHandler.LeakedOrderNumbers.Intersect(numbers)
        );
    }

    [Fact]
    public async Task Each_recorded_request_exposes_its_gateway_key_and_priority()
    {
        var handler = new SyntheticTcgplayerHandler();
        using var client = Client(handler);
        using var request = new HttpRequestMessage(HttpMethod.Get, "stores/self");
        request.Headers.Add("X-Gateway-Key", SyntheticTcgplayerHandler.GatewayKey);
        request.Headers.Add("X-Gateway-Priority", "interactive");
        (await client.SendAsync(request)).Dispose();
        (await client.GetAsync("stores/self")).Dispose();

        Assert.Equal(
            [("interactive", SyntheticTcgplayerHandler.GatewayKey), (null, null)],
            handler.Requests.Select(r => (r.GatewayPriority, r.GatewayKey))
        );
    }

    [Theory]
    [InlineData(null)]
    [InlineData("some-other-key")]
    public async Task A_request_without_the_stand_in_key_is_refused_with_unknown_app_key(
        string? key
    )
    {
        var handler = new SyntheticTcgplayerHandler
        {
            Override = _ =>
                Task.FromResult<HttpResponseMessage?>(SyntheticTcgplayerHandler.Json("{}")),
        };
        using var client = Client(handler);
        using var request = new HttpRequestMessage(HttpMethod.Get, "stores/self");
        if (key is not null)
            request.Headers.Add("X-Gateway-Key", key);

        using var response = await client.SendAsync(request);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.Equal("unknown_app_key", body.RootElement.GetProperty("code").GetString());
        Assert.Equal(401, body.RootElement.GetProperty("status").GetInt32());
        Assert.Single(handler.Requests);
    }

    [Fact]
    public async Task GatewayProblem_builds_a_problem_json_answer_for_a_status_and_code()
    {
        using var response = SyntheticTcgplayerHandler.GatewayProblem(
            HttpStatusCode.TooManyRequests,
            "queue_full"
        );

        Assert.Equal(HttpStatusCode.TooManyRequests, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.Equal("queue_full", body.RootElement.GetProperty("code").GetString());
        Assert.Equal(429, body.RootElement.GetProperty("status").GetInt32());
        Assert.False(string.IsNullOrWhiteSpace(body.RootElement.GetProperty("title").GetString()));
        Assert.False(string.IsNullOrWhiteSpace(body.RootElement.GetProperty("detail").GetString()));
    }

    [Fact]
    public async Task A_token_request_is_not_served_as_a_token()
    {
        using var client = Client(new SyntheticTcgplayerHandler());
        using var request = new HttpRequestMessage(HttpMethod.Post, "token");
        request.Headers.Add("X-Gateway-Key", SyntheticTcgplayerHandler.GatewayKey);

        using var response = await client.SendAsync(request);

        Assert.DoesNotContain("access_token", await response.Content.ReadAsStringAsync());
    }

    private static HttpClient Client(SyntheticTcgplayerHandler handler) =>
        new(handler) { BaseAddress = new Uri(SyntheticTcgplayerHandler.BaseUrl) };

    private static async Task<List<string>> SearchAsync(string filters)
    {
        using var client = Client(new SyntheticTcgplayerHandler());
        client.DefaultRequestHeaders.Add("X-Gateway-Key", SyntheticTcgplayerHandler.GatewayKey);
        using var response = await client.GetAsync(
            $"stores/SYNSTORE1/orders?{filters}&offset=0&limit=50"
        );
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return body
            .RootElement.GetProperty("results")
            .EnumerateArray()
            .Select(number => number.GetString()!)
            .ToList();
    }
}
