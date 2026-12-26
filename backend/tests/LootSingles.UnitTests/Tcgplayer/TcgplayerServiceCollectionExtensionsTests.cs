using System.Net;
using LootSingles.Application.Import;
using LootSingles.Infrastructure.Tcgplayer;
using LootSingles.Infrastructure.Tcgplayer.Synthetic;
using LootSingles.UnitTests.CardCatalog;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace LootSingles.UnitTests.Tcgplayer;

/// <summary>
/// <c>AddTcgplayer</c> is the one registration the API and the E2E host share. Feature 022
/// (contracts/gateway-calls.md): every request goes to Loot's TCGplayer gateway with the gateway
/// key, the interactive priority and the User-Agent, never with a bearer token, and each attempt
/// is bounded to 125 seconds. All values are synthetic.
/// </summary>
public sealed class TcgplayerServiceCollectionExtensionsTests
{
    private static IConfiguration Config(params (string Key, string? Value)[] values) =>
        new ConfigurationBuilder()
            .AddInMemoryCollection(
                values.Select(v => new KeyValuePair<string, string?>(v.Key, v.Value))
            )
            .Build();

    private static readonly (string, string?)[] Gateway =
    [
        ("Tcgplayer:GatewayUrl", SyntheticTcgplayerHandler.BaseUrl),
        ("Tcgplayer:GatewayKey", SyntheticTcgplayerHandler.GatewayKey),
    ];

    private static ServiceProvider Build(
        HttpMessageHandler? primary,
        params (string Key, string? Value)[] values
    )
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddTcgplayer(Config([.. Gateway, .. values]));
        if (primary is not null)
        {
            services
                .AddHttpClient(TcgplayerServiceCollectionExtensions.HttpClientName)
                .ConfigurePrimaryHttpMessageHandler(() => primary);
        }

        return services.BuildServiceProvider();
    }

    private static HttpClient Client(ServiceProvider provider) =>
        provider
            .GetRequiredService<IHttpClientFactory>()
            .CreateClient(TcgplayerServiceCollectionExtensions.HttpClientName);

    private static StubHttpMessageHandler Upstream() =>
        StubHttpMessageHandler.RespondingPerRequest(_ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent("{}"),
        });

    [Fact]
    public async Task Api_request_goes_to_the_gateway_with_the_key_priority_and_user_agent_and_no_authorization()
    {
        var stub = Upstream();
        await using var provider = Build(stub);

        using var response = await Client(provider).GetAsync("stores/self");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        // One request and no other: no token request is ever made.
        var api = Assert.Single(stub.Requests);
        Assert.Equal(
            new Uri("https://tcgplayer-synthetic.invalid/v1.39.0/stores/self"),
            api.RequestUri
        );
        Assert.Equal(
            SyntheticTcgplayerHandler.GatewayKey,
            Assert.Single(api.Headers.GetValues("X-Gateway-Key"))
        );
        Assert.Equal("interactive", Assert.Single(api.Headers.GetValues("X-Gateway-Priority")));
        Assert.Equal(TcgplayerUserAgent.Value, api.Headers.UserAgent.ToString());
        Assert.False(api.Headers.Contains("Authorization"));
    }

    [Fact]
    public void Redirects_are_not_followed_so_the_gateway_key_cannot_be_sent_to_another_host()
    {
        // .NET re-sends custom headers such as X-Gateway-Key when it follows a redirect, below the
        // gateway handler's own host check (research R8). Read from the real primary handler, the
        // one production uses, so no stub is configured here.
        using var provider = Build(null);
        var handler = provider
            .GetRequiredService<IHttpMessageHandlerFactory>()
            .CreateHandler(TcgplayerServiceCollectionExtensions.HttpClientName);
        while (handler is DelegatingHandler { InnerHandler: { } inner })
        {
            handler = inner;
        }

        Assert.False(Assert.IsType<SocketsHttpHandler>(handler).AllowAutoRedirect);
    }

    [Fact]
    public async Task A_redirect_answer_is_an_invalid_response_and_sends_nothing_more()
    {
        var stub = StubHttpMessageHandler.RespondingPerRequest(_ => new HttpResponseMessage(
            HttpStatusCode.Found
        )
        {
            Headers = { Location = new Uri("https://elsewhere.example.test/") },
        });
        await using var provider = Build(stub);

        var failure = await Assert.ThrowsAsync<TcgplayerFeedException>(() =>
            provider
                .GetRequiredService<TcgplayerApiClient>()
                .GetStoreKeyAsync(CancellationToken.None)
        );

        Assert.Equal(TcgplayerFeedFailure.ResponseInvalid, failure.Failure);
        Assert.Single(stub.Requests);
    }

    [Fact]
    public async Task Order_feed_call_count_rises_by_one_per_request()
    {
        var stub = Upstream();
        await using var provider = Build(stub);
        var feed = provider.GetRequiredService<ITcgplayerOrderFeed>();
        var client = Client(provider);
        var before = feed.CallCount;

        (await client.GetAsync("stores/self")).Dispose();
        (await client.GetAsync("catalog/skus/1")).Dispose();

        Assert.Equal(2, stub.Requests.Count);
        Assert.Equal(before + 2, feed.CallCount);
    }

    [Fact]
    public async Task A_leftover_TCGplayer_base_url_does_not_change_where_requests_go()
    {
        // Spec FR-001: Tcgplayer:BaseUrl is never read, so a setting left over from before the
        // gateway cannot send traffic to TCGplayer directly.
        var stub = Upstream();
        await using var provider = Build(stub, ("Tcgplayer:BaseUrl", "https://api.tcgplayer.com/"));

        (await Client(provider).GetAsync("stores/self")).Dispose();

        var api = Assert.Single(stub.Requests);
        Assert.Equal("tcgplayer-synthetic.invalid", api.RequestUri!.Host);
    }

    [Fact]
    public async Task Api_client_is_a_typed_client_on_the_Tcgplayer_pipeline_with_a_shared_store_key_cache()
    {
        var stub = StubHttpMessageHandler.RespondingPerRequest(_ => new HttpResponseMessage(
            HttpStatusCode.OK
        )
        {
            Content = new StringContent(
                """{"success":true,"errors":[],"results":[{"sellerKey":"SYNSTORE1"}]}"""
            ),
        });
        await using var provider = Build(stub);

        var first = provider.GetRequiredService<TcgplayerApiClient>();
        var second = provider.GetRequiredService<TcgplayerApiClient>();
        Assert.Equal("SYNSTORE1", await first.GetStoreKeyAsync(CancellationToken.None));
        Assert.Equal("SYNSTORE1", await second.GetStoreKeyAsync(CancellationToken.None));

        var api = Assert.Single(stub.Requests);
        Assert.Equal(
            new Uri("https://tcgplayer-synthetic.invalid/v1.39.0/stores/self"),
            api.RequestUri
        );
        Assert.Equal(TcgplayerUserAgent.Value, api.Headers.UserAgent.ToString());
        Assert.True(api.Headers.Contains("X-Gateway-Key"));
    }

    [Fact]
    public void Client_has_no_overall_timeout_because_each_attempt_is_bounded_by_its_own_handler()
    {
        // A whole-call timeout would bound the entire paged import, not one attempt; each attempt
        // is bounded by TcgplayerAttemptTimeoutHandler instead (research R5).
        using var provider = Build(null);

        Assert.Equal(Timeout.InfiniteTimeSpan, Client(provider).Timeout);
    }

    // ---- R5: each attempt is bounded to 125 seconds, so the gateway's longest answer fits ----

    private static readonly DateTimeOffset Start = new(2026, 10, 9, 12, 0, 0, TimeSpan.Zero);

    private const string ManifestBody =
        """{"results":[{"orderStatusTypes":[{"id":1,"name":"Processing"},{"id":2,"name":"Ready To Ship"},{"id":3,"name":"Shipped"},{"id":4,"name":"Delivered"},{"id":5,"name":"Cancelled"}],"orderPickupStatusTypes":[{"id":1,"name":"Received"},{"id":3,"name":"Ready for Pickup"},{"id":4,"name":"Picked Up"},{"id":5,"name":"Cancelled"}],"orderDeliveryTypes":[{"id":4,"name":"InStorePickup"}],"orderTypes":[{"id":1,"name":"Normal"}]}]}""";

    private static ServiceProvider BuildWithClock(FakeTimeProvider time, HttpMessageHandler primary)
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddSingleton<TimeProvider>(time);
        services.AddTcgplayer(Config([.. Gateway, ("Tcgplayer:StoreKey", "SYNSTORE1")]));
        services
            .AddHttpClient(TcgplayerServiceCollectionExtensions.HttpClientName)
            .ConfigurePrimaryHttpMessageHandler(() => primary);
        return services.BuildServiceProvider();
    }

    [Fact]
    public async Task An_attempt_the_gateway_answers_after_120_seconds_succeeds()
    {
        // Spec FR-009: the gateway's longest legitimate interactive answer is 120 seconds.
        var time = new FakeTimeProvider(Start);
        var upstream = new SlowUpstream(time, TimeSpan.FromSeconds(120));
        await using var provider = BuildWithClock(time, upstream);
        var client = provider.GetRequiredService<TcgplayerApiClient>();

        var call = client.GetManifestIdsAsync(CancellationToken.None);

        // The attempt bound and the gateway's 120-second answer.
        await SettleAsync(time, expectedTimers: 2);
        time.Advance(TimeSpan.FromSeconds(120));

        Assert.Equal(2, (await call.WaitAsync(TimeSpan.FromSeconds(10))).ReadyToShip);
    }

    [Fact]
    public async Task An_attempt_the_gateway_does_not_answer_within_125_seconds_is_Unavailable()
    {
        var time = new FakeTimeProvider(Start);
        var upstream = new SlowUpstream(time, answerAfter: null);
        await using var provider = BuildWithClock(time, upstream);
        var client = provider.GetRequiredService<TcgplayerApiClient>();

        var call = client.GetManifestIdsAsync(CancellationToken.None);
        await SettleAsync(time, expectedTimers: 1);
        time.Advance(TimeSpan.FromSeconds(124));
        await SettleAsync(time, expectedTimers: 1);
        Assert.False(call.IsCompleted);

        time.Advance(TimeSpan.FromSeconds(1));

        var failure = await Assert.ThrowsAsync<TcgplayerFeedException>(() =>
            call.WaitAsync(TimeSpan.FromSeconds(10))
        );
        Assert.Equal(TcgplayerFeedFailure.Unavailable, failure.Failure);
    }

    [Fact]
    public async Task Caller_cancellation_during_an_attempt_is_OperationCanceledException()
    {
        var time = new FakeTimeProvider(Start);
        var upstream = new SlowUpstream(time, answerAfter: null);
        await using var provider = BuildWithClock(time, upstream);
        var client = provider.GetRequiredService<TcgplayerApiClient>();

        using var cancel = new CancellationTokenSource();

        var call = client.GetManifestIdsAsync(cancel.Token);

        await SettleAsync(time, expectedTimers: 1);
        await cancel.CancelAsync();

        var thrown = await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
            call.WaitAsync(TimeSpan.FromSeconds(10))
        );
        Assert.Equal(cancel.Token, thrown.CancellationToken);
        Assert.Equal(1, upstream.Requests);
    }

    /// <summary>
    /// Waits briefly, in real time, until the fake clock holds the expected number of pending
    /// timers, so an Advance sees a settled pipeline. The deadline only guards against a hang.
    /// </summary>
    private static async Task SettleAsync(FakeTimeProvider time, int expectedTimers)
    {
        var deadline = DateTime.UtcNow + TimeSpan.FromSeconds(10);
        while (time.ActiveTimerCount != expectedTimers)
        {
            if (DateTime.UtcNow > deadline)
            {
                throw new TimeoutException("The pipeline did not settle on the fake clock.");
            }
            await Task.Delay(1);
        }
    }

    /// <summary>
    /// Synthetic gateway: answers the manifest after <paramref name="answerAfter"/> on the fake
    /// clock, or never answers (null) until the request is cancelled.
    /// </summary>
    private sealed class SlowUpstream(FakeTimeProvider time, TimeSpan? answerAfter)
        : HttpMessageHandler
    {
        private int _requests;

        public int Requests => Volatile.Read(ref _requests);

        protected override async Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken
        )
        {
            Interlocked.Increment(ref _requests);
            await Task.Delay(answerAfter ?? Timeout.InfiniteTimeSpan, time, cancellationToken);
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(ManifestBody),
            };
        }
    }

    [Fact]
    public void Options_and_call_counter_are_singletons()
    {
        using var provider = Build(null);

        Assert.Same(
            provider.GetRequiredService<TcgplayerOptions>(),
            provider.GetRequiredService<TcgplayerOptions>()
        );
        Assert.Same(
            provider.GetRequiredService<TcgplayerCallCounter>(),
            provider.GetRequiredService<TcgplayerCallCounter>()
        );
    }

    [Fact]
    public void No_gateway_key_still_registers_and_reports_not_configured()
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddTcgplayer(Config(("Tcgplayer:GatewayUrl", SyntheticTcgplayerHandler.BaseUrl)));
        using var provider = services.BuildServiceProvider();

        Assert.False(provider.GetRequiredService<TcgplayerOptions>().IsConfigured);
        Assert.NotNull(provider.GetRequiredService<ITcgplayerOrderFeed>());
    }

    [Fact]
    public void No_gateway_settings_at_all_still_registers_and_resolves_the_client()
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddTcgplayer(Config());
        using var provider = services.BuildServiceProvider();

        Assert.False(provider.GetRequiredService<TcgplayerOptions>().IsConfigured);
        Assert.NotNull(provider.GetRequiredService<ITcgplayerOrderFeed>());
        Assert.Null(Client(provider).BaseAddress);
    }
}
