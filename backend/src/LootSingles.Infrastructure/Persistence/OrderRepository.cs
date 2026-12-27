using System.Linq.Expressions;
using LootSingles.Application.Orders;
using LootSingles.Application.Persistence;
using LootSingles.Domain.Orders;
using LootSingles.Infrastructure.Persistence.Configurations;
using Microsoft.EntityFrameworkCore;

namespace LootSingles.Infrastructure.Persistence;

public sealed class OrderRepository(LootSinglesDbContext context) : IOrderRepository
{
    /// <summary>
    /// Bound on FIFO-candidate retries for <see cref="ClaimNextAvailableAsync"/> before giving up
    /// (research.md §2) — high enough to absorb ordinary contention without looping unboundedly.
    /// </summary>
    private const int MaxClaimNextAttempts = 5;

    public async Task<Order?> ClaimNextAvailableAsync(
        int actorEmployeeId,
        FulfillmentType fulfillmentType,
        CancellationToken cancellationToken
    )
    {
        var excludedOrderIds = new List<int>();

        for (var attempt = 0; attempt < MaxClaimNextAttempts; attempt++)
        {
            var candidateId = await context
                .Orders.AsNoTracking()
                .ReadyToPick(fulfillmentType)
                .Where(order => !excludedOrderIds.Contains(order.Id))
                .OldestFirst()
                .Select(order => (int?)order.Id)
                .FirstOrDefaultAsync(cancellationToken);

            if (candidateId is null)
            {
                return null;
            }

            var now = DateTimeOffset.UtcNow;
            var attemptResult = await ExecuteConditionalUpdateAsync(
                candidateId.Value,
                ct =>
                    context
                        .Orders.ReadyToPick(fulfillmentType)
                        .Where(order => order.Id == candidateId)
                        .ExecuteUpdateAsync(
                            setters =>
                                setters
                                    .SetProperty(
                                        order => order.ClaimedByEmployeeId,
                                        actorEmployeeId
                                    )
                                    .SetProperty(order => order.ClaimedAt, now)
                                    .SetProperty(
                                        order => order.FirstClaimedAt,
                                        order => order.FirstClaimedAt ?? now
                                    )
                                    .SetProperty(order => order.Status, OrderStatus.InProgress),
                            ct
                        ),
                cancellationToken
            );

            if (attemptResult.Succeeded)
            {
                return attemptResult.Order;
            }

            excludedOrderIds.Add(candidateId.Value);
        }

        return null;
    }

    public Task<ClaimAttemptResult> ClaimSpecificAsync(
        int orderId,
        int actorEmployeeId,
        CancellationToken cancellationToken
    )
    {
        var now = DateTimeOffset.UtcNow;
        return ExecuteConditionalUpdateAsync(
            orderId,
            ct =>
                context
                    // PackedAt is part of the condition rather than a check beforehand, so a
                    // request that races in still cannot claim a packed order. Constitution VI puts
                    // this enforcement point in the backend; hiding the button is separate (FR-045).
                    .Orders.Where(order =>
                        order.Id == orderId
                        && order.ClaimedByEmployeeId == null
                        && order.PackedAt == null
                    )
                    .ExecuteUpdateAsync(
                        setters =>
                            setters
                                .SetProperty(order => order.ClaimedByEmployeeId, actorEmployeeId)
                                .SetProperty(order => order.ClaimedAt, now)
                                .SetProperty(
                                    order => order.FirstClaimedAt,
                                    order => order.FirstClaimedAt ?? now
                                )
                                .SetProperty(
                                    order => order.Status,
                                    OrderStatusComputation.FromCurrentLines(claimedAfterWrite: true)
                                ),
                        ct
                    ),
            cancellationToken
        );
    }

    // Releasing a closed order is what hides it, and a hidden order keeps no customer's name (026).
    private static readonly Expression<Func<Order, string?>> NameAfterRelease = order =>
        order.ClosedAt != null ? null : order.CustomerName;

    public Task<ClaimAttemptResult> ReleaseAsync(
        int orderId,
        int actorEmployeeId,
        bool isFinished,
        CancellationToken cancellationToken
    ) =>
        ExecuteConditionalUpdateAsync(
            orderId,
            ct =>
                context
                    .Orders.Where(order =>
                        order.Id == orderId && order.ClaimedByEmployeeId == actorEmployeeId
                    )
                    .ExecuteUpdateAsync(
                        setters =>
                            setters
                                .SetProperty(order => order.ClaimedByEmployeeId, (int?)null)
                                .SetProperty(order => order.ClaimedAt, (DateTimeOffset?)null)
                                .SetProperty(order => order.CustomerName, NameAfterRelease)
                                .SetProperty(
                                    order => order.HasBeenFinished,
                                    order => order.HasBeenFinished || isFinished
                                )
                                .SetProperty(
                                    order => order.Status,
                                    OrderStatusComputation.FromCurrentLines(
                                        claimedAfterWrite: false,
                                        finishedByWrite: isFinished
                                    )
                                ),
                        ct
                    ),
            cancellationToken
        );

    public Task<ClaimAttemptResult> ForceReleaseAsync(
        int orderId,
        CancellationToken cancellationToken
    ) =>
        ExecuteConditionalUpdateAsync(
            orderId,
            ct =>
                context
                    .Orders.Where(order => order.Id == orderId && order.ClaimedByEmployeeId != null)
                    .ExecuteUpdateAsync(
                        setters =>
                            setters
                                .SetProperty(order => order.ClaimedByEmployeeId, (int?)null)
                                .SetProperty(order => order.ClaimedAt, (DateTimeOffset?)null)
                                .SetProperty(order => order.CustomerName, NameAfterRelease)
                                .SetProperty(
                                    order => order.Status,
                                    OrderStatusComputation.FromCurrentLines(
                                        claimedAfterWrite: false
                                    )
                                ),
                        ct
                    ),
            cancellationToken
        );

    public Task<int?> GetActiveClaimedOrderIdAsync(
        int employeeId,
        CancellationToken cancellationToken
    ) =>
        context
            .Orders.AsNoTracking()
            .Where(order => order.ClaimedByEmployeeId == employeeId)
            .Select(order => (int?)order.Id)
            .FirstOrDefaultAsync(cancellationToken);

    /// <summary>
    /// The shared conditional compare-and-swap primitive (research.md §1) behind every claim,
    /// release, and force-release write. Runs the caller's conditional <c>ExecuteUpdateAsync</c> and
    /// a follow-up "what does the order look like now" read inside one explicit transaction, so the
    /// row's exclusive lock (held from the UPDATE until COMMIT) prevents any other request from
    /// mutating it in between — the returned <see cref="ClaimAttemptResult.Order"/> is guaranteed to
    /// reflect exactly the state this call itself produced (or found), never a later interleaved
    /// write from someone else (code-design-review M1).
    /// </summary>
    private async Task<ClaimAttemptResult> ExecuteConditionalUpdateAsync(
        int orderId,
        Func<CancellationToken, Task<int>> executeUpdate,
        CancellationToken cancellationToken
    )
    {
        await using var transaction = await context.Database.BeginTransactionAsync(
            cancellationToken
        );

        int rowsAffected;
        try
        {
            rowsAffected = await executeUpdate(cancellationToken);
        }
        catch (Exception exception) when (DuplicateKeyDetector.IsDuplicateKeyViolation(exception))
        {
            throw new UniqueConstraintViolationException(
                "Employee already has an active claim on another order.",
                exception
            );
        }

        // Releasing a closed order is what hides it, and the caller still has to see what it did.
        var orders =
            rowsAffected == 1
                ? context.Orders.IgnoreQueryFilters([OrderConfiguration.ClosedFilter])
                : context.Orders;
        var currentOrder = await orders
            .AsNoTracking()
            .Include(order => order.ClaimedByEmployee)
            .SingleOrDefaultAsync(order => order.Id == orderId, cancellationToken);

        await transaction.CommitAsync(cancellationToken);

        return new ClaimAttemptResult(rowsAffected == 1, currentOrder);
    }

    public async Task<IReadOnlyList<OrderListItem>> GetAllAsync(CancellationToken cancellationToken)
    {
        return await context
            .Orders.AsNoTracking()
            .OldestFirstFinishedLast()
            .Select(order => new OrderListItem(
                order.Id,
                order.TcgplayerOrderId,
                order.CustomerName,
                order.Status,
                order.FulfillmentType,
                order.OrderLines.Sum(line => line.Quantity),
                order.OrderedAt,
                order.ClaimedByEmployeeId,
                order.ClaimedByEmployee != null ? order.ClaimedByEmployee.DisplayName : null
            ))
            .ToListAsync(cancellationToken);
    }

    public Task<OrderDetail?> GetByIdAsync(int orderId, CancellationToken cancellationToken) =>
        context
            .Orders.AsNoTracking()
            .Where(order => order.Id == orderId)
            .Select(OrderDetailProjection.ToDetail)
            .SingleOrDefaultAsync(cancellationToken);
}
