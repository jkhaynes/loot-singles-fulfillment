using System.Linq.Expressions;
using LootSingles.Application.Import;
using LootSingles.Domain.Orders;
using LootSingles.Infrastructure.Persistence.Configurations;
using Microsoft.EntityFrameworkCore;

namespace LootSingles.Infrastructure.Persistence;

/// <summary>
/// Closing, correcting and reopening orders from TCGplayer (023). Closing is one conditional
/// update, so it and a claim of the same order serialize on the row lock: either the claim finds
/// the order gone, or the order is closed as one that somebody holds.
/// </summary>
public sealed class ExistingOrderRepository(LootSinglesDbContext context) : IExistingOrderRepository
{
    public async Task<IReadOnlyList<string>> GetNotClosedOrderNumbersAsync(
        CancellationToken cancellationToken
    ) =>
        await context
            .Orders.Where(order => order.ClosedAt == null)
            .OrderBy(order => order.Id)
            .Select(order => order.TcgplayerOrderId)
            .ToListAsync(cancellationToken);

    public async Task<ExistingOrderChanges> ApplyAsync(
        IReadOnlyList<TcgplayerOrderState> states,
        DateTimeOffset now,
        CancellationToken cancellationToken
    )
    {
        await using var transaction = await context.Database.BeginTransactionAsync(
            cancellationToken
        );

        var orderNumbers = states.Select(state => state.OrderNumber).ToArray();
        var here = await context
            .Orders.AsNoTracking()
            .Where(order => order.ClosedAt == null && orderNumbers.Contains(order.TcgplayerOrderId))
            .Select(order => new
            {
                order.Id,
                order.TcgplayerOrderId,
                order.FulfillmentType,
                order.OrderedAt,
                order.CustomerName,
                order.ImportSource,
            })
            .ToDictionaryAsync(order => order.TcgplayerOrderId, cancellationToken);

        var correctedCount = 0;
        var closedIds = new List<int>();
        // One order at a time, in the order of their ids: two updates at once can't deadlock.
        foreach (
            var (state, order) in states
                .Where(state => here.ContainsKey(state.OrderNumber))
                .Select(state => (State: state, Order: here[state.OrderNumber]))
                .OrderBy(pair => pair.Order.Id)
        )
        {
            var type = state.FulfillmentType ?? order.FulfillmentType;
            var orderedAt = state.OrderedAt ?? order.OrderedAt;
            // An order from a packing slip never gets a name, and one being closed needs no new one
            // (026).
            var customerName =
                order.ImportSource == OrderImportSource.TcgplayerApi && state.CloseReason is null
                    ? state.CustomerName ?? order.CustomerName
                    : order.CustomerName;
            var isCorrected =
                type != order.FulfillmentType
                || orderedAt != order.OrderedAt
                || customerName != order.CustomerName;
            if (!isCorrected && state.CloseReason is null)
                continue;

            await UpdateAsync(
                order.Id,
                type,
                orderedAt,
                customerName,
                state.CloseReason,
                now,
                cancellationToken
            );
            if (isCorrected)
                correctedCount++;
            if (state.CloseReason is not null)
                closedIds.Add(order.Id);
        }

        // Read while the rows are still locked, so who holds an order is who held it when it closed.
        var closed = await context
            .Orders.IgnoreQueryFilters([OrderConfiguration.ClosedFilter])
            .AsNoTracking()
            .Where(order => closedIds.Contains(order.Id) && order.ClosedAt == now)
            .OrderBy(order => order.TcgplayerOrderId)
            .Select(order => new
            {
                order.Id,
                order.TcgplayerOrderId,
                Reason = order.CloseReason!.Value,
                WasPicked = order.Status == OrderStatus.Picked
                    || order.Status == OrderStatus.Packed,
                NeedsAttention = order.Status == OrderStatus.NeedsAttention,
                order.ClaimedByEmployeeId,
                ClaimedByName = order.ClaimedByEmployee!.DisplayName,
            })
            .ToListAsync(cancellationToken);

        await transaction.CommitAsync(cancellationToken);
        return new ExistingOrderChanges(
            [
                .. closed.Select(order => new ClosedOrder(
                    order.Id,
                    order.TcgplayerOrderId,
                    order.Reason,
                    here[order.TcgplayerOrderId].FulfillmentType,
                    order.WasPicked,
                    order.NeedsAttention,
                    order.ClaimedByEmployeeId,
                    order.ClaimedByName
                )),
            ],
            correctedCount
        );
    }

    public async Task<IReadOnlyList<string>> GetClosedOrderNumbersAsync(
        IReadOnlyList<string> orderNumbers,
        CancellationToken cancellationToken
    ) =>
        await context
            .Orders.IgnoreQueryFilters([OrderConfiguration.ClosedFilter])
            .Where(order => order.ClosedAt != null && orderNumbers.Contains(order.TcgplayerOrderId))
            .Select(order => order.TcgplayerOrderId)
            .ToListAsync(cancellationToken);

    public async Task<int> ReopenAsync(
        IReadOnlyList<TcgplayerOrderState> states,
        CancellationToken cancellationToken
    )
    {
        await using var transaction = await context.Database.BeginTransactionAsync(
            cancellationToken
        );

        var reopenedCount = 0;
        // Always in the same order: two updates at once can't deadlock.
        foreach (var state in states.OrderBy(state => state.OrderNumber, StringComparer.Ordinal))
        {
            reopenedCount += await context
                .Orders.IgnoreQueryFilters([OrderConfiguration.ClosedFilter])
                .Where(order =>
                    order.ClosedAt != null && order.TcgplayerOrderId == state.OrderNumber
                )
                .ExecuteUpdateAsync(
                    set =>
                        set.SetProperty(order => order.ClosedAt, (DateTimeOffset?)null)
                            .SetProperty(order => order.CloseReason, (CloseReason?)null)
                            .SetProperty(
                                order => order.CustomerName,
                                order =>
                                    order.ImportSource == OrderImportSource.TcgplayerApi
                                        ? state.CustomerName ?? order.CustomerName
                                        : order.CustomerName
                            ),
                    cancellationToken
                );
        }

        await transaction.CommitAsync(cancellationToken);
        return reopenedCount;
    }

    private async Task UpdateAsync(
        int orderId,
        FulfillmentType type,
        DateTimeOffset? orderedAt,
        string? customerName,
        CloseReason? closeReason,
        DateTimeOffset now,
        CancellationToken cancellationToken
    )
    {
        DateTimeOffset? closedAt = closeReason is null ? null : now;
        // Closing hides an order nobody holds, and a hidden order keeps no customer's name (026).
        Expression<Func<Order, string?>> nameAfterWrite = closeReason is null
            ? _ => customerName
            : order => order.ClaimedByEmployeeId == null ? null : order.CustomerName;
        await context
            .Orders.Where(order => order.Id == orderId && order.ClosedAt == null)
            .ExecuteUpdateAsync(
                set =>
                    set.SetProperty(order => order.FulfillmentType, type)
                        .SetProperty(order => order.OrderedAt, orderedAt)
                        .SetProperty(order => order.CustomerName, nameAfterWrite)
                        .SetProperty(order => order.ClosedAt, closedAt)
                        .SetProperty(order => order.CloseReason, closeReason),
                cancellationToken
            );

        // A slip exists only for packing, which a pickup or a closed order never enters, and it holds
        // a customer's address.
        if (type == FulfillmentType.InStorePickup || closeReason is not null)
        {
            await context
                .OrderPackingSlips.Where(slip => slip.OrderId == orderId)
                .ExecuteDeleteAsync(cancellationToken);
        }
    }
}
