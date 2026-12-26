using LootSingles.Application.Import;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace LootSingles.Infrastructure.Tcgplayer;

/// <summary>
/// The one TCGplayer registration, called by both the API and the E2E host (plan.md, Structure
/// Decision) so a second copy of the pipeline can never drop the User-Agent or the gateway headers.
/// </summary>
public static class TcgplayerServiceCollectionExtensions
{
    /// <summary>Name of the TCGplayer <see cref="HttpClient"/>; resolve it from IHttpClientFactory.</summary>
    public const string HttpClientName = "Tcgplayer";

    /// <summary>
    /// Binds the <c>Tcgplayer</c> options (throws now on an invalid value), registers the shared
    /// call counter, builds the client pipeline to Loot's TCGplayer gateway (feature 022,
    /// contracts/gateway-calls.md) and attaches <see cref="TcgplayerApiClient"/> to it as a typed
    /// client. Without the gateway settings it still registers and
    /// <see cref="TcgplayerOptions.IsConfigured"/> is false; without a gateway URL the client also
    /// has no base address.
    /// </summary>
    public static IHttpClientBuilder AddTcgplayer(
        this IServiceCollection services,
        IConfiguration configuration
    )
    {
        var options = TcgplayerOptions.FromConfiguration(configuration);
        services.TryAddSingleton(TimeProvider.System);
        services.AddSingleton(options);
        services.AddSingleton<TcgplayerCallCounter>();
        services.AddSingleton<TcgplayerStoreKeyCache>();
        services.AddTransient<TcgplayerGatewayHandler>();
        services.AddTransient<TcgplayerAttemptTimeoutHandler>();

        // Scoped: both halves of one update share it, and with it the manifest it has read.
        services.AddScoped<ITcgplayerOrderFeed, TcgplayerOrderFeed>();

        return services
            .AddHttpClient(
                HttpClientName,
                client =>
                {
                    // Relative request paths such as "stores/self" resolve under the API version
                    // on the gateway. Tcgplayer:BaseUrl is never read, so a leftover TCGplayer
                    // address cannot route around the gateway (spec FR-001). Without a gateway URL
                    // the feed reports not configured before sending anything.
                    if (options.GatewayUrl is { } gateway)
                    {
                        client.BaseAddress = new Uri(gateway, $"{options.ApiVersion}/");
                    }
                    // No whole-call timeout: it would bound a whole paged import rather than one
                    // request. Each attempt is bounded by TcgplayerAttemptTimeoutHandler instead.
                    client.Timeout = Timeout.InfiniteTimeSpan;
                    client.DefaultRequestHeaders.TryAddWithoutValidation(
                        "User-Agent",
                        TcgplayerUserAgent.Value
                    );
                }
            )
            // .NET would re-send X-Gateway-Key to wherever a redirect points, below the gateway
            // handler's host check. The gateway never redirects, so a 3xx is an invalid response.
            .UseSocketsHttpHandler((handler, _) => handler.AllowAutoRedirect = false)
            // The first handler added is outermost: the gateway key and priority are set, and the
            // request counted, once per request sent.
            .AddHttpMessageHandler<TcgplayerGatewayHandler>()
            // Innermost: bounds each attempt, response body included, to 125 seconds (research R5).
            .AddHttpMessageHandler<TcgplayerAttemptTimeoutHandler>()
            // The API client is a transient typed client on this same pipeline; the store key it
            // resolves lives in the singleton TcgplayerStoreKeyCache.
            .AddTypedClient<TcgplayerApiClient>();
    }
}
