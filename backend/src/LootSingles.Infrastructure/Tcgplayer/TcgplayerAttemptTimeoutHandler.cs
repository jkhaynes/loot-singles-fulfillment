namespace LootSingles.Infrastructure.Tcgplayer;

/// <summary>
/// Bounds one HTTP attempt to the TCGplayer gateway, response body included, to
/// <see cref="AttemptTimeout"/>. The gateway always answers within 120 seconds (its queue wait,
/// one attempt and a possible retry; feature 022, research R5), so 125 seconds never cuts off a
/// legitimate answer and still bounds a hung connection. It sits innermost in the pipeline. The
/// client's own <c>HttpClient.Timeout</c> is infinite, so a paged import is bounded per attempt,
/// not as a whole.
///
/// A timeout surfaces as a <see cref="TaskCanceledException"/> wrapping a
/// <see cref="TimeoutException"/>, as <c>HttpClient.Timeout</c> does, while the caller's token is
/// not cancelled, so the client maps it to Unavailable. Caller cancellation passes through as is.
/// </summary>
public sealed class TcgplayerAttemptTimeoutHandler(TimeProvider timeProvider) : DelegatingHandler
{
    public static readonly TimeSpan AttemptTimeout = TimeSpan.FromSeconds(125);

    protected override async Task<HttpResponseMessage> SendAsync(
        HttpRequestMessage request,
        CancellationToken cancellationToken
    )
    {
        using var timeout = new CancellationTokenSource(AttemptTimeout, timeProvider);
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(
            cancellationToken,
            timeout.Token
        );
        HttpResponseMessage? response = null;
        try
        {
            response = await base.SendAsync(request, linked.Token).ConfigureAwait(false);
            // HttpClient would otherwise read the body after this handler returns, unbounded.
            await response.Content.LoadIntoBufferAsync(linked.Token).ConfigureAwait(false);
            return response;
        }
        catch (Exception exception)
        {
            response?.Dispose();
            if (
                exception is OperationCanceledException
                && timeout.IsCancellationRequested
                && !cancellationToken.IsCancellationRequested
            )
            {
                throw new TaskCanceledException(
                    $"The TCGplayer request did not complete within {AttemptTimeout.TotalSeconds:0} seconds.",
                    new TimeoutException(exception.Message, exception)
                );
            }

            throw;
        }
    }
}
