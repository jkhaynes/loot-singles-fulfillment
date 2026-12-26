using System.Net;
using LootSingles.Infrastructure.Tcgplayer;

namespace LootSingles.UnitTests.Tcgplayer;

/// <summary>
/// Feature 022 (contracts/gateway-calls.md, "Every request"): a request to the gateway carries the
/// gateway key and the interactive priority and is counted once; a request to any other host gets
/// neither, so the key can never leave for another host. The handler never adds an Authorization
/// header. All values are synthetic.
/// </summary>
public sealed class TcgplayerGatewayHandlerTests
{
    private const string Key = "synthetic-gateway-key";
    private const string GatewayUrl = "https://tcgplayer-synthetic.invalid/";

    [Fact]
    public async Task A_gateway_request_gets_the_key_and_interactive_priority_and_no_authorization()
    {
        var harness = new Harness();

        using var response = await harness.SendAsync("https://tcgplayer-synthetic.invalid/v1/x");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var sent = Assert.Single(harness.Sent);
        Assert.Equal(Key, Assert.Single(sent.Headers.GetValues("X-Gateway-Key")));
        Assert.Equal("interactive", Assert.Single(sent.Headers.GetValues("X-Gateway-Priority")));
        Assert.Null(sent.Headers.Authorization);
        Assert.False(sent.Headers.Contains("Authorization"));
    }

    [Theory]
    [InlineData("https://other-synthetic.invalid/v1/x")] // different host
    [InlineData("http://tcgplayer-synthetic.invalid/v1/x")] // different scheme
    [InlineData("https://tcgplayer-synthetic.invalid:8443/v1/x")] // different port
    public async Task A_request_to_any_other_host_gets_neither_header_and_is_not_counted(string url)
    {
        var harness = new Harness();

        using var response = await harness.SendAsync(url);

        var sent = Assert.Single(harness.Sent);
        Assert.False(sent.Headers.Contains("X-Gateway-Key"));
        Assert.False(sent.Headers.Contains("X-Gateway-Priority"));
        Assert.False(sent.Headers.Contains("Authorization"));
        Assert.Equal(0, harness.Counter.Count);
    }

    [Fact]
    public async Task Each_gateway_request_counts_once()
    {
        var harness = new Harness();

        (await harness.SendAsync("https://tcgplayer-synthetic.invalid/a")).Dispose();
        (await harness.SendAsync("https://other-synthetic.invalid/b")).Dispose();
        (await harness.SendAsync("https://TCGPLAYER-synthetic.invalid/c")).Dispose();

        Assert.Equal(2, harness.Counter.Count);
    }

    [Fact]
    public async Task A_request_is_counted_even_when_the_gateway_answers_with_an_error()
    {
        var harness = new Harness(HttpStatusCode.TooManyRequests);

        using var response = await harness.SendAsync("https://tcgplayer-synthetic.invalid/a");

        Assert.Equal(HttpStatusCode.TooManyRequests, response.StatusCode);
        Assert.Equal(1, harness.Counter.Count);
    }

    [Fact]
    public async Task Without_gateway_settings_the_request_passes_through_untouched()
    {
        var harness = new Harness(options: new TcgplayerOptions());

        using var response = await harness.SendAsync("https://tcgplayer-synthetic.invalid/a");

        var sent = Assert.Single(harness.Sent);
        Assert.False(sent.Headers.Contains("X-Gateway-Key"));
        Assert.False(sent.Headers.Contains("X-Gateway-Priority"));
        Assert.Equal(0, harness.Counter.Count);
    }

    private sealed class RecordingHandler(HttpStatusCode status) : HttpMessageHandler
    {
        public List<HttpRequestMessage> Sent { get; } = [];

        protected override Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken
        )
        {
            Sent.Add(request);
            return Task.FromResult(new HttpResponseMessage(status));
        }
    }

    private sealed class Harness
    {
        private readonly HttpMessageInvoker _invoker;
        private readonly RecordingHandler _inner;

        public Harness(HttpStatusCode status = HttpStatusCode.OK, TcgplayerOptions? options = null)
        {
            Counter = new TcgplayerCallCounter();
            _inner = new RecordingHandler(status);
            var handler = new TcgplayerGatewayHandler(
                options
                    ?? new TcgplayerOptions { GatewayUrl = new Uri(GatewayUrl), GatewayKey = Key },
                Counter
            )
            {
                InnerHandler = _inner,
            };
            _invoker = new HttpMessageInvoker(handler);
        }

        public TcgplayerCallCounter Counter { get; }

        public IReadOnlyList<HttpRequestMessage> Sent => _inner.Sent;

        public Task<HttpResponseMessage> SendAsync(string url) =>
            _invoker.SendAsync(new HttpRequestMessage(HttpMethod.Get, url), CancellationToken.None);
    }
}
