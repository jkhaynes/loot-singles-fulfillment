using LootSingles.Domain.Orders;
using Microsoft.Extensions.Logging;

namespace LootSingles.Application.Import;

/// <summary>
/// The first half of "Update orders" (023): brings the orders already here in line with
/// TCGplayer, whatever their type, source or the store's import choices.
/// </summary>
/// <remarks>
/// Every order's status is read before anything is changed, so a TCGplayer failure on the way
/// changes nothing. An order is closed only by its own status: one TCGplayer doesn't return, or
/// that an open-order search doesn't list, stays as it is.
/// </remarks>
public sealed class ExistingOrderUpdater(
    ITcgplayerOrderFeed feed,
    IExistingOrderRepository repository,
    ILogger<ExistingOrderUpdater> logger
)
{
    /// <exception cref="TcgplayerFeedException">TCGplayer failed; nothing was changed.</exception>
    public async Task<ExistingOrderChanges> UpdateAsync(
        ImportAttempt attempt,
        CancellationToken cancellationToken
    )
    {
        var orderNumbers = await repository.GetNotClosedOrderNumbersAsync(cancellationToken);
        var states = await feed.GetOrderStatesAsync(orderNumbers, cancellationToken);
        var changes = await repository.ApplyAsync(states, DateTimeOffset.UtcNow, cancellationToken);

        logger.LogInformation(
            "Import attempt {ImportId} checked {OrdersChecked} orders already here: {OrdersFinished} finished, {OrdersCancelled} cancelled, {OrdersStillBeingPicked} of those still being picked, {OrdersCorrected} corrected, {OrdersNotFound} not found on TCGplayer.",
            attempt.Id,
            orderNumbers.Count,
            changes.Closed.Count(order => order.Reason == CloseReason.Finished),
            changes.Closed.Count(order => order.Reason == CloseReason.Cancelled),
            changes.Closed.Count(order => order.ClaimedByEmployeeId is not null),
            changes.CorrectedCount,
            orderNumbers.Count - states.Count
        );
        return changes;
    }

    /// <summary>Puts closed orders back that are open again, with their progress.</summary>
    /// <param name="openOrderNumbers">Orders open on TCGplayer that the store imports.</param>
    /// <returns>How many came back.</returns>
    /// <exception cref="TcgplayerFeedException">TCGplayer failed; none came back.</exception>
    public async Task<int> ReopenAsync(
        ImportAttempt attempt,
        IReadOnlyList<string> openOrderNumbers,
        CancellationToken cancellationToken
    )
    {
        var closed = await repository.GetClosedOrderNumbersAsync(
            openOrderNumbers,
            cancellationToken
        );
        if (closed.Count == 0)
            return 0;

        // The open list keeps an order whose details can't be read, so that it is rejected by name.
        // That is no reason to reopen one: only its own status is.
        var states = await feed.GetOrderStatesAsync(closed, cancellationToken);
        var reopenedCount = await repository.ReopenAsync(
            [
                .. states.Where(state =>
                    state.FulfillmentType is not null && state.CloseReason is null
                ),
            ],
            cancellationToken
        );
        if (reopenedCount > 0)
        {
            logger.LogInformation(
                "Import attempt {ImportId} put back {OrdersReopened} closed orders that are open again on TCGplayer.",
                attempt.Id,
                reopenedCount
            );
        }

        return reopenedCount;
    }
}

/// <summary>What TCGplayer says about an order that is already here.</summary>
/// <param name="FulfillmentType">Null when TCGplayer doesn't say.</param>
/// <param name="OrderedAt">Null when TCGplayer gives no usable date.</param>
/// <param name="CustomerName">Null when TCGplayer gives no name (026).</param>
/// <param name="CloseReason">
/// Null when the order is still open, or its status is missing or not one that closes an order.
/// </param>
public sealed record TcgplayerOrderState(
    string OrderNumber,
    FulfillmentType? FulfillmentType,
    DateTimeOffset? OrderedAt,
    string? CustomerName,
    CloseReason? CloseReason
);

/// <param name="Closed">The orders this update closed, oldest order number first.</param>
/// <param name="CorrectedCount">Orders whose type, order time or customer name was changed.</param>
public sealed record ExistingOrderChanges(IReadOnlyList<ClosedOrder> Closed, int CorrectedCount)
{
    public static ExistingOrderChanges None { get; } = new([], 0);
}

/// <summary>An order an update closed, as staff need to hear about it.</summary>
/// <param name="FulfillmentType">
/// The type it had here before the update, which is where a finished order was put.
/// </param>
/// <param name="WasPicked">It was picked, so its cards are waiting somewhere.</param>
/// <param name="NeedsAttention">It needed attention, so its sleeve went to the review area.</param>
/// <param name="ClaimedByEmployeeId">
/// Who is picking it. Such an order stays listed until it is released.
/// </param>
public sealed record ClosedOrder(
    int OrderId,
    string TcgplayerOrderId,
    CloseReason Reason,
    FulfillmentType FulfillmentType,
    bool WasPicked,
    bool NeedsAttention,
    int? ClaimedByEmployeeId,
    string? ClaimedByEmployeeName
);

public interface IExistingOrderRepository
{
    /// <summary>The numbers of every order that is neither closed nor deleted.</summary>
    Task<IReadOnlyList<string>> GetNotClosedOrderNumbersAsync(CancellationToken cancellationToken);

    /// <summary>
    /// Corrects types, order times and customer names and closes finished and cancelled orders, all together or
    /// not at all.
    /// </summary>
    Task<ExistingOrderChanges> ApplyAsync(
        IReadOnlyList<TcgplayerOrderState> states,
        DateTimeOffset now,
        CancellationToken cancellationToken
    );

    /// <summary>Which of the given orders are here and closed.</summary>
    Task<IReadOnlyList<string>> GetClosedOrderNumbersAsync(
        IReadOnlyList<string> orderNumbers,
        CancellationToken cancellationToken
    );

    /// <summary>
    /// Opens the closed orders among those given, with the customer's name, which closing deleted.
    /// </summary>
    /// <returns>How many it opened.</returns>
    Task<int> ReopenAsync(
        IReadOnlyList<TcgplayerOrderState> states,
        CancellationToken cancellationToken
    );
}
