namespace LootSingles.Application.Import;

/// <summary>
/// Why getting orders from TCGplayer failed (research.md §10). The import service branches on
/// this value, never on message text.
/// </summary>
public enum TcgplayerFeedFailure
{
    /// <summary>The gateway address or app key is not configured; nothing was sent.</summary>
    NotConfigured,

    /// <summary>TCGplayer could not be reached, timed out, or answered 429 or 5xx.</summary>
    Unavailable,

    /// <summary>The gateway or TCGplayer refused the connection.</summary>
    AccessRefused,

    /// <summary>A response could not be read or lacked a required field.</summary>
    ResponseInvalid,
}

/// <summary>
/// The gateway's fixed refusal reasons (contracts/gateway-calls.md). Carried on
/// <see cref="TcgplayerFeedException"/> for the attempt's completion log; never stored or shown.
/// </summary>
public enum GatewayRefusal
{
    /// <summary>The gateway did not recognise the app key.</summary>
    UnknownAppKey,

    /// <summary>The request was not a GET, or its path is not on the allowlist.</summary>
    PathNotAllowed,

    /// <summary>The requested priority is above the app's maximum.</summary>
    PriorityNotAllowed,

    /// <summary>Too many of this app's requests were already waiting.</summary>
    QueueFull,

    /// <summary>The request waited too long in the queue and was not sent.</summary>
    QueueTimeout,

    /// <summary>The gateway is stopping for a redeploy.</summary>
    ShuttingDown,

    /// <summary>The gateway could not reach TCGplayer.</summary>
    TcgplayerUnreachable,

    /// <summary>TCGplayer refused the gateway's own credentials (needs a manager).</summary>
    TcgplayerAuthRefused,
}

/// <summary>
/// A failure getting orders from TCGplayer. The message is safe to log: it never carries a
/// response body, token or key. <see cref="GatewayRefusal"/> is set only when the TCGplayer
/// gateway refused the request itself with one of its fixed reasons.
/// </summary>
public sealed class TcgplayerFeedException(
    TcgplayerFeedFailure failure,
    string message,
    Exception? innerException = null,
    GatewayRefusal? gatewayRefusal = null
) : Exception(message, innerException)
{
    public TcgplayerFeedFailure Failure { get; } = failure;

    public GatewayRefusal? GatewayRefusal { get; } = gatewayRefusal;
}

/// <summary>
/// Gets open orders from TCGplayer's API as the same <see cref="OrderCandidate"/> shape the PDF
/// path produces. Failures surface as <see cref="TcgplayerFeedException"/>.
/// </summary>
public interface ITcgplayerOrderFeed
{
    /// <summary>
    /// The process-wide total of requests sent for TCGplayer data so far (each request to the
    /// TCGplayer gateway counts once). The import service logs the difference between the start
    /// and end of an attempt as <c>{CallCount}</c>.
    /// </summary>
    long CallCount { get; }

    /// <summary>
    /// How many orders to ask for in one <see cref="GetOrdersAsync"/> call: the configured
    /// <c>Tcgplayer:PageSize</c>, at least 1. The import service batches new orders by it.
    /// </summary>
    int PageSize { get; }

    /// <summary>
    /// Lists the order numbers of the store's open orders that <paramref name="settings"/> imports.
    /// </summary>
    Task<IReadOnlyList<string>> GetOpenOrderNumbersAsync(
        ImportSettings settings,
        CancellationToken cancellationToken
    );

    /// <summary>
    /// What TCGplayer says now about orders that are already here. An order it doesn't return is
    /// left out, never reported as finished.
    /// </summary>
    Task<IReadOnlyList<TcgplayerOrderState>> GetOrderStatesAsync(
        IReadOnlyList<string> orderNumbers,
        CancellationToken cancellationToken
    );

    /// <summary>Fetches the given orders, with their items, as import candidates.</summary>
    /// <returns>
    /// Exactly one candidate per requested (distinct) order number; a number TCGplayer did not
    /// return comes back as a rejected candidate, never dropped.
    /// </returns>
    Task<IReadOnlyList<OrderCandidate>> GetOrdersAsync(
        IReadOnlyList<string> orderNumbers,
        CancellationToken cancellationToken
    );
}
