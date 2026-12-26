using System.Runtime.CompilerServices;
using LootSingles.Domain.Orders;
using Microsoft.Extensions.Logging;

namespace LootSingles.Application.Import;

/// <summary>
/// "Update orders": first brings the orders already here in line with TCGplayer
/// (<see cref="ExistingOrderUpdater"/>, 023), then imports the new ones (020 research.md §3, §10). It lists the store's open orders of the
/// kinds its <see cref="ImportSettings"/> choose, reports the
/// ones already imported as duplicates without fetching them, fetches the rest in batches of
/// <see cref="ITcgplayerOrderFeed.PageSize"/>, and runs each through <see cref="OrderImporter"/>.
/// It streams the same <see cref="ImportProgressUpdate"/> shape as
/// <see cref="PackingSlipImportService"/>, so the controller can stream either source.
/// </summary>
/// <remarks>
/// A <see cref="TcgplayerFeedException"/> ends the attempt with the matching attempt-wide
/// <see cref="FailureType"/>; orders already committed stay, and pressing again resumes (FR-013).
/// Cancellation stops before the next order and leaves the attempt incomplete, as for PDF import.
/// Logging is the one completion entry per attempt (FR-025); nothing is logged per order.
/// </remarks>
public sealed class TcgplayerApiImportService(
    ITcgplayerOrderFeed feed,
    ExistingOrderUpdater existingOrders,
    OrderImporter orderImporter,
    IImportPersistence persistence,
    IImportSettingsRepository settingsRepository,
    ILogger<TcgplayerApiImportService> logger
)
{
    // contracts/import-api.md, "Already imported". The order's items are not fetched again.
    private const string AlreadyImportedMessage = "Already imported";

    public async IAsyncEnumerable<ImportProgressUpdate> ImportAsync(
        [EnumeratorCancellation] CancellationToken cancellationToken = default
    )
    {
        var callCountAtStart = feed.CallCount;
        var attempt = new ImportAttempt
        {
            StartedAt = DateTimeOffset.UtcNow,
            Source = OrderImportSource.TcgplayerApi,
        };
        persistence.AddImportAttempt(attempt);
        // Save now so attempt.Id is assigned before any result or log statement references it.
        await persistence.SaveChangesAsync(cancellationToken);

        // The gateway's reason for the first feed failure, for the completion log only.
        GatewayRefusal? gatewayRefusal = null;
        // Read once, so a change made while this runs applies from the next import.
        var settings = await settingsRepository.GetAsync(cancellationToken);

        var detected = 0;
        var processed = 0;
        var succeeded = 0;
        var failed = 0;
        var changes = ExistingOrderChanges.None;
        var reopened = 0;
        ImportProgressUpdate Progress(bool isComplete = false) =>
            new(detected, processed, succeeded, failed, isComplete, attempt)
            {
                Closed = changes.Closed,
                ReopenedCount = reopened,
            };
        void FailWith(TcgplayerFeedException exception)
        {
            Fail(
                attempt,
                exception,
                isAnythingChanged: succeeded + reopened + changes.CorrectedCount > 0
                    || changes.Closed.Count > 0
            );
            gatewayRefusal ??= exception.GatewayRefusal;
        }

        try
        {
            changes = await existingOrders.UpdateAsync(attempt, cancellationToken);
        }
        catch (TcgplayerFeedException exception)
        {
            FailWith(exception);
        }

        // Sent before anything else can fail or be cancelled: these orders are already gone.
        if (changes.Closed.Count > 0)
            yield return Progress();

        IReadOnlyList<string> openOrders = [];
        if (attempt.AttemptFailureCode is null)
        {
            try
            {
                openOrders = await feed.GetOpenOrderNumbersAsync(settings, cancellationToken);
                detected = openOrders.Count;
                reopened = await existingOrders.ReopenAsync(attempt, openOrders, cancellationToken);
            }
            catch (TcgplayerFeedException exception)
            {
                FailWith(exception);
            }
        }

        var newOrders = new List<string>();
        foreach (var orderNumber in openOrders)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (!await persistence.OrderExistsAsync(orderNumber, cancellationToken))
            {
                newOrders.Add(orderNumber);
                continue;
            }

            attempt.ImportOrderResults.Add(
                new ImportOrderResult
                {
                    ImportAttemptId = attempt.Id,
                    SourceOrderIdentifier = orderNumber,
                    Outcome = ImportOutcome.Rejected,
                    FailureCode = FailureType.DuplicateOrder,
                    FailureMessage = AlreadyImportedMessage,
                }
            );
            failed++;
            processed++;
            await persistence.SaveChangesAsync(cancellationToken);
            yield return Progress();
        }

        foreach (var batch in newOrders.Chunk(feed.PageSize))
        {
            cancellationToken.ThrowIfCancellationRequested();
            IReadOnlyList<OrderCandidate> candidates;
            try
            {
                candidates = await feed.GetOrdersAsync(batch, cancellationToken);
            }
            catch (TcgplayerFeedException exception)
            {
                FailWith(exception);
                break;
            }

            foreach (var candidate in candidates)
            {
                cancellationToken.ThrowIfCancellationRequested();
                var result = await orderImporter.ImportAsync(
                    attempt,
                    candidate,
                    OrderImportSource.TcgplayerApi,
                    beforeSave: null,
                    cancellationToken
                );
                if (result.Outcome == ImportOutcome.Succeeded)
                {
                    succeeded++;
                }
                else
                {
                    failed++;
                }

                processed++;
                await persistence.SaveChangesAsync(cancellationToken);
                yield return Progress();
            }
        }

        attempt.CompletedAt = DateTimeOffset.UtcNow;
        await persistence.SaveChangesAsync(cancellationToken);
        ImportAttemptLog.LogCompletion(
            logger,
            attempt,
            checked((int)(feed.CallCount - callCountAtStart)),
            gatewayRefusal
        );
        yield return Progress(isComplete: true);
    }

    /// <summary>
    /// Sets the attempt-wide failure for a feed failure. The service branches on the typed
    /// failure, never on message text (Principle XII). Only a malformed response has a message
    /// specific enough to show; the feed guarantees it names no body, token or key.
    /// </summary>
    private static void Fail(
        ImportAttempt attempt,
        TcgplayerFeedException exception,
        bool isAnythingChanged
    )
    {
        (attempt.AttemptFailureCode, attempt.AttemptFailureMessage) = exception.Failure switch
        {
            TcgplayerFeedFailure.NotConfigured => (
                FailureType.TcgplayerNotConfigured,
                "Getting orders from TCGplayer isn't set up here. Use packing-slip upload instead."
            ),
            TcgplayerFeedFailure.Unavailable => (
                FailureType.TcgplayerUnavailable,
                isAnythingChanged
                    ? "Couldn't reach TCGplayer. Changes made before that are kept. Try again in a few minutes, or upload a packing slip below."
                    : "Couldn't reach TCGplayer. Nothing was changed. Try again in a few minutes, or upload a packing slip below."
            ),
            TcgplayerFeedFailure.AccessRefused => (
                FailureType.TcgplayerAccessRefused,
                "TCGplayer refused the store's connection. A manager needs to check the TCGplayer API setup. You can upload a packing slip meanwhile."
            ),
            TcgplayerFeedFailure.ResponseInvalid => (
                FailureType.TcgplayerResponseInvalid,
                exception.Message
            ),
            _ => throw new ArgumentOutOfRangeException(
                nameof(exception),
                exception.Failure,
                "Unknown TCGplayer feed failure."
            ),
        };
    }
}
