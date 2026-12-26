using System.Text.Json;
using LootSingles.Application.Import;
using LootSingles.Domain.Orders;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace LootSingles.Api.Controllers;

[ApiController]
[Route("api/imports")]
[Authorize]
public sealed class ImportsController(
    IPackingSlipImportService importService,
    IOptions<JsonOptions> jsonOptions,
    ILogger<ImportsController> logger
) : ControllerBase
{
    public const long MaximumFileBytes = 26_214_400;

    [HttpPost]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(MaximumFileBytes + 1_048_576)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaximumFileBytes + 1_048_576)]
    public async Task Post()
    {
        if (!Request.HasFormContentType)
        {
            await WriteProblemAsync(
                StatusCodes.Status400BadRequest,
                "A multipart form containing one PDF file is required."
            );
            return;
        }

        IFormCollection form;

        try
        {
            form = await Request.ReadFormAsync(HttpContext.RequestAborted);
        }
        catch (Exception exception)
            when (exception is InvalidDataException or BadHttpRequestException or IOException)
        {
            await WriteProblemAsync(
                StatusCodes.Status400BadRequest,
                "The multipart form could not be read."
            );
            return;
        }

        var files = form.Files.Where(candidate => candidate.Name == "file").ToArray();

        if (files.Length != 1 || form.Files.Count != 1)
        {
            await WriteProblemAsync(
                StatusCodes.Status400BadRequest,
                "Exactly one file field named 'file' is required."
            );
            return;
        }

        var file = files[0];

        if (!string.Equals(file.ContentType, "application/pdf", StringComparison.OrdinalIgnoreCase))
        {
            await WriteProblemAsync(
                StatusCodes.Status415UnsupportedMediaType,
                "The selected file must be a PDF."
            );
            return;
        }

        if (file.Length > MaximumFileBytes)
        {
            await WriteProblemAsync(
                StatusCodes.Status413PayloadTooLarge,
                "The selected PDF exceeds the 25 MB limit."
            );
            return;
        }

        if (ReadFulfillmentType(form) is not { } fulfillmentType)
        {
            await WriteProblemAsync(
                StatusCodes.Status400BadRequest,
                "Say whether the PDF holds in-store pickups or shipping orders."
            );
            return;
        }

        Response.StatusCode = StatusCodes.Status200OK;
        Response.ContentType = "application/x-ndjson";

        await using var stream = file.OpenReadStream();
        await StreamSnapshotsAsync(
            importService.ImportAsync(stream, fulfillmentType, HttpContext.RequestAborted),
            attemptFailureEndsFailed: false,
            HttpContext.RequestAborted
        );
    }

    private static FulfillmentType? ReadFulfillmentType(IFormCollection form) =>
        Enum.TryParse<FulfillmentType>(form["fulfillmentType"], ignoreCase: true, out var type)
        && Enum.IsDefined(type)
            ? type
            : null;

    /// <summary>
    /// "Update orders" (features 020 and 023): closes the orders finished or cancelled on TCGplayer,
    /// imports the store's open ones and streams the same snapshots as the PDF route. It takes no parameters: the store's
    /// saved settings say which statuses to import, and nothing a client sends here changes them.
    /// </summary>
    [HttpPost("tcgplayer")]
    public async Task PostTcgplayer([FromServices] TcgplayerApiImportService tcgplayerImport)
    {
        Response.StatusCode = StatusCodes.Status200OK;
        Response.ContentType = "application/x-ndjson";

        // An attempt-wide TCGplayer failure (not configured, unavailable, refused, invalid
        // response) ends the stream Failed; the PDF route's attempt codes stay Completed.
        await StreamSnapshotsAsync(
            tcgplayerImport.ImportAsync(HttpContext.RequestAborted),
            attemptFailureEndsFailed: true,
            HttpContext.RequestAborted
        );
    }

    private async Task StreamSnapshotsAsync(
        IAsyncEnumerable<ImportProgressUpdate> updates,
        bool attemptFailureEndsFailed,
        CancellationToken cancellationToken
    )
    {
        ImportSnapshot? lastSnapshot = null;
        var lastProcessedCount = 0;
        var lastClosedCount = 0;
        var terminalSnapshotWritten = false;

        try
        {
            await foreach (var update in updates.WithCancellation(cancellationToken))
            {
                var status =
                    !update.IsComplete ? ImportOperationStatus.InProgress
                    : attemptFailureEndsFailed
                    && update.ImportAttempt.AttemptFailureCode is not null
                        ? ImportOperationStatus.Failed
                    : ImportOperationStatus.Completed;

                lastSnapshot = ImportSnapshot.From(update, status);

                if (
                    !update.IsComplete
                    && update.OrdersProcessed <= lastProcessedCount
                    && update.Closed.Count <= lastClosedCount
                )
                {
                    continue;
                }

                if (update.IsComplete)
                {
                    terminalSnapshotWritten = true;
                }
                else
                {
                    lastProcessedCount = update.OrdersProcessed;
                    lastClosedCount = update.Closed.Count;
                }

                await WriteSnapshotAsync(lastSnapshot, cancellationToken);
            }

            if (!terminalSnapshotWritten)
            {
                var completedSnapshot = lastSnapshot is null
                    ? ImportSnapshot.Empty(ImportOperationStatus.Completed)
                    : lastSnapshot with
                    {
                        Status = ImportOperationStatus.Completed,
                    };

                await WriteSnapshotAsync(completedSnapshot, cancellationToken);
            }
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception exception)
        {
            // The type only: an exception message could embed response text.
            logger.LogError(
                "Import stream ended by an unexpected {ExceptionType}",
                exception.GetType().Name
            );

            if (!Response.HasStarted)
            {
                await WriteProblemAsync(
                    StatusCodes.Status500InternalServerError,
                    "The import could not be started. Please retry."
                );
                return;
            }

            var failedSnapshot = (
                lastSnapshot ?? ImportSnapshot.Empty(ImportOperationStatus.Failed)
            ) with
            {
                Status = ImportOperationStatus.Failed,
                OperationFailureMessage =
                    "The import could not be completed. "
                    + "Completed orders remain imported and it is safe to retry.",
            };

            await WriteSnapshotAsync(failedSnapshot, cancellationToken);
        }
    }

    private async Task WriteSnapshotAsync(
        ImportSnapshot snapshot,
        CancellationToken cancellationToken
    )
    {
        await JsonSerializer.SerializeAsync(
            Response.Body,
            snapshot,
            jsonOptions.Value.JsonSerializerOptions,
            cancellationToken
        );

        await Response.WriteAsync("\n", cancellationToken);
        await Response.Body.FlushAsync(cancellationToken);
    }

    private async Task WriteProblemAsync(int status, string detail)
    {
        Response.StatusCode = status;
        Response.ContentType = "application/problem+json";

        var problem = new ProblemDetails
        {
            Status = status,
            Title = ReasonPhrases.GetReasonPhrase(status),
            Detail = detail,
        };

        await JsonSerializer.SerializeAsync(
            Response.Body,
            problem,
            jsonOptions.Value.JsonSerializerOptions,
            HttpContext.RequestAborted
        );
    }

    private enum ImportOperationStatus
    {
        InProgress,
        Completed,
        Failed,
    }

    private sealed record ImportResultSnapshot(
        string? SourceOrderIdentifier,
        ImportOutcome Outcome,
        FailureType? FailureCode,
        string? FailureMessage,
        int? ResultingOrderId,
        FulfillmentType? FulfillmentType
    );

    private sealed record ImportSnapshot(
        ImportOperationStatus Status,
        int OrdersDetected,
        int OrdersProcessed,
        int SucceededCount,
        int FailedCount,
        FailureType? AttemptFailureCode,
        string? AttemptFailureMessage,
        string? OperationFailureMessage,
        IReadOnlyList<ImportResultSnapshot> Results,
        IReadOnlyList<ClosedOrder> Closed,
        int ReopenedCount
    )
    {
        public static ImportSnapshot Empty(ImportOperationStatus status) =>
            new(
                status,
                OrdersDetected: 0,
                OrdersProcessed: 0,
                SucceededCount: 0,
                FailedCount: 0,
                AttemptFailureCode: null,
                AttemptFailureMessage: null,
                OperationFailureMessage: null,
                Results: [],
                Closed: [],
                ReopenedCount: 0
            );

        public static ImportSnapshot From(
            ImportProgressUpdate update,
            ImportOperationStatus status
        ) =>
            new(
                status,
                update.OrdersDetected,
                update.OrdersProcessed,
                update.SucceededCount,
                update.FailedCount,
                update.ImportAttempt.AttemptFailureCode,
                update.ImportAttempt.AttemptFailureMessage,
                OperationFailureMessage: null,
                update
                    .ImportAttempt.ImportOrderResults.Select(result => new ImportResultSnapshot(
                        result.SourceOrderIdentifier,
                        result.Outcome,
                        result.FailureCode,
                        result.FailureMessage,
                        result.ResultingOrderId,
                        result.FulfillmentType
                    ))
                    .ToArray(),
                update.Closed,
                update.ReopenedCount
            );
    }
}
