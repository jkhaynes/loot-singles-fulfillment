namespace LootSingles.Infrastructure.Tcgplayer;

/// <summary>
/// Identifies this app to Loot's TCGplayer gateway (feature 022, contracts/gateway-calls.md): every
/// request to the gateway gets <c>X-Gateway-Key</c> and <c>X-Gateway-Priority: interactive</c> and
/// is counted in <see cref="TcgplayerCallCounter"/>. Only a request to the configured
/// <see cref="TcgplayerOptions.GatewayUrl"/> (same scheme, host and port) is touched; any other
/// passes through untouched, so the key can never reach another host. The gateway holds the
/// TCGplayer credentials, so this handler never sets <c>Authorization</c>. Without gateway
/// settings it does nothing; the order feed refuses earlier when not configured.
/// </summary>
public sealed class TcgplayerGatewayHandler(
    TcgplayerOptions options,
    TcgplayerCallCounter counter
) : DelegatingHandler
{
    private const string KeyHeader = "X-Gateway-Key";
    private const string PriorityHeader = "X-Gateway-Priority";

    protected override Task<HttpResponseMessage> SendAsync(
        HttpRequestMessage request,
        CancellationToken cancellationToken
    )
    {
        if (options.IsConfigured && TargetsGateway(request.RequestUri))
        {
            request.Headers.Remove(KeyHeader);
            request.Headers.Remove(PriorityHeader);
            request.Headers.TryAddWithoutValidation(KeyHeader, options.GatewayKey);
            request.Headers.TryAddWithoutValidation(PriorityHeader, "interactive");
            counter.Increment();
        }

        return base.SendAsync(request, cancellationToken);
    }

    private bool TargetsGateway(Uri? requestUri) =>
        requestUri is { IsAbsoluteUri: true }
        && Uri.Compare(
            requestUri,
            options.GatewayUrl!,
            UriComponents.SchemeAndServer,
            UriFormat.Unescaped,
            StringComparison.OrdinalIgnoreCase
        ) == 0;
}
