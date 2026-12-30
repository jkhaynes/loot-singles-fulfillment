using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using LootSingles.Application.Orders;
using LootSingles.Application.Packing;
using LootSingles.Application.Picking;
using LootSingles.Domain.Employees;
using LootSingles.Domain.Orders;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace LootSingles.Api.Controllers;

[ApiController]
[Route("api/orders")]
[Authorize]
public sealed class OrdersController(
    OrdersService ordersService,
    OrderClaimService orderClaimService,
    PickingService pickingService,
    OrderDeletionService orderDeletionService,
    IPackingRepository packingRepository,
    ILogger<OrdersController> logger
) : ControllerBase
{
    /// <summary>
    /// What goes on this order label (FR-009 through FR-017). Every value is derived from the
    /// order, so the label cannot disagree with what it identifies and a reprint matches the
    /// original. Carries no customer data of any kind (FR-015).
    /// </summary>
    /// <summary>
    /// Records an order as packed (FR-027, FR-032). Terminal — this feature provides no
    /// inverse, per PRD §20.1.
    /// </summary>
    [HttpPost("{orderId:int}/packed")]
    public async Task<IActionResult> MarkPacked(int orderId, CancellationToken cancellationToken)
    {
        var outcome = await packingRepository.MarkPackedAsync(
            orderId,
            ActorEmployeeId(),
            cancellationToken
        );

        if (outcome == PackOutcome.Success)
        {
            logger.LogInformation(
                "Employee {EmployeeId} recorded order {OrderId} as packed.",
                ActorEmployeeId(),
                orderId
            );
        }

        return outcome switch
        {
            PackOutcome.Success => Ok(
                await packingRepository.ResolveAsync(
                    new PackingCode(orderId, null),
                    cancellationToken
                )
            ),
            PackOutcome.OrderNotFound => NotFound(new { error = "order_not_found" }),
            PackOutcome.AlreadyPacked => Conflict(new { error = "order_already_packed" }),
            PackOutcome.IsPickup => Conflict(new { error = "order_is_pickup" }),
            // Named products, not a bare conflict: a packer has to be able to tell whether it
            // is theirs to fix, and it is not (FR-028).
            PackOutcome.HasUnresolvedIssue => Conflict(
                new
                {
                    error = "order_has_unresolved_issue",
                    unresolvedProducts = (
                        await packingRepository.GetLabelContentAsync(orderId, cancellationToken)
                    )?.UnresolvedProducts.Select(product => product.ProductName) ?? [],
                }
            ),
            PackOutcome.NotAwaitingPacking => Conflict(
                new { error = "order_not_awaiting_packing" }
            ),
            _ => throw new InvalidOperationException(
                $"Unexpected outcome {outcome} for MarkPacked."
            ),
        };
    }

    /// <summary>
    /// An order's stored packing slip, for printing at the bench.
    /// <para>
    /// <b>The only endpoint in this application that returns customer personal information.</b>
    /// Every retrieval is recorded with the employee and the time (FR-038), and no picking
    /// surface links here (FR-039).
    /// </para>
    /// </summary>
    [HttpGet("{orderId:int}/packing-slip")]
    public async Task<IActionResult> PackingSlip(int orderId, CancellationToken cancellationToken)
    {
        var result = await packingRepository.GetPackingSlipAsync(
            orderId,
            ActorEmployeeId(),
            cancellationToken
        );

        switch (result.Outcome)
        {
            case PackingSlipOutcome.OrderNotFound:
                return NotFound(new { error = "order_not_found" });

            case PackingSlipOutcome.Unavailable:
                // Distinct from order_not_found so the desk can say which is true. Every order
                // imported before this feature is in exactly this state (FR-022).
                return NotFound(new { error = "packing_slip_unavailable" });

            default:
                // Logged alongside the durable record: the order and the employee, never the
                // slip itself, which the constitution forbids putting in a log.
                logger.LogInformation(
                    "Employee {EmployeeId} retrieved the packing slip for order {OrderId}.",
                    ActorEmployeeId(),
                    orderId
                );

                return File(result.Content!, "application/pdf");
        }
    }

    [HttpGet("{orderId:int}/label")]
    public async Task<IActionResult> Label(int orderId, CancellationToken cancellationToken)
    {
        var label = await packingRepository.GetLabelContentAsync(orderId, cancellationToken);

        if (label is null)
        {
            return NotFound(new { error = "order_not_found" });
        }

        if (label.IsClosed)
        {
            return Conflict(new { error = "order_closed" });
        }

        // The guard is whether picking has happened, not whether the order reached Picked status:
        // a held order is NeedsAttention and must still print a hold label (FR-013).
        if (!label.HasStarted)
        {
            return Conflict(new { error = "order_not_started" });
        }

        return Ok(
            new
            {
                orderId = label.OrderId,
                tcgplayerOrderId = label.TcgplayerOrderId,
                fulfillmentType = label.FulfillmentType,
                cardCount = label.CardCount,
                pickedBy = label
                    .PickedBy.Select(person => new
                    {
                        employeeId = person.EmployeeId,
                        displayName = person.DisplayName,
                    })
                    .ToList(),
                pickedAt = label.PickedAt,
                isHeld = label.IsHeld,
                unresolvedProducts = label.UnresolvedProducts,
                setAsideCount = label.SetAsideCount,
                shipsShort = label.ShipsShort,
            }
        );
    }

    [HttpPost("{orderId:int}/lines/{lineId:int}/pick")]
    public async Task<IActionResult> Pick(
        int orderId,
        int lineId,
        CancellationToken cancellationToken
    )
    {
        var result = await pickingService.RecordPickedAsync(
            orderId,
            lineId,
            ActorEmployeeId(),
            cancellationToken
        );

        return ToPickingResponse(result);
    }

    [HttpPost("{orderId:int}/lines/{lineId:int}/undo-pick")]
    public async Task<IActionResult> UndoPick(
        int orderId,
        int lineId,
        CancellationToken cancellationToken
    )
    {
        var result = await pickingService.UndoPickAsync(
            orderId,
            lineId,
            ActorEmployeeId(),
            cancellationToken
        );

        return ToPickingResponse(result);
    }

    [HttpPost("{orderId:int}/lines/{lineId:int}/report-issue")]
    public async Task<IActionResult> ReportIssue(
        int orderId,
        int lineId,
        [FromBody] ReportIssueRequest request,
        CancellationToken cancellationToken
    )
    {
        var result = await pickingService.ReportIssueAsync(
            orderId,
            lineId,
            ActorEmployeeId(),
            request.IssueType,
            request.RequiredQuantity,
            request.FoundQuantity,
            request.Note,
            cancellationToken
        );

        return ToPickingResponse(result);
    }

    private IActionResult ToPickingResponse(PickingResult result) =>
        result.Outcome switch
        {
            // The detail the recording transaction committed (branch review BR-002/BR-003). Card
            // images are not re-resolved here: a pick cannot change them, and the client keeps the
            // ones it already loaded.
            PickingOutcome.Success => Ok(ToDetailResponse(result.Order!)),
            PickingOutcome.OrderNotFound => NotFound(new { error = "order_not_found" }),
            PickingOutcome.LineNotFound => NotFound(new { error = "line_not_found" }),
            PickingOutcome.NotYourClaim => Conflict(new { error = "not_your_claim" }),
            // Distinct from not_your_claim: the picker may well hold the claim, but the order has
            // been packed and its lines are no longer workable (FR-031).
            PickingOutcome.OrderAlreadyPacked => Conflict(new { error = "order_already_packed" }),
            PickingOutcome.OrderClosed => Conflict(new { error = "order_closed" }),
            PickingOutcome.InvalidIssueType => BadRequest(new { error = "invalid_issue_type" }),
            PickingOutcome.InvalidIssueDetails => BadRequest(
                new { error = "invalid_issue_details" }
            ),
            _ => throw new InvalidOperationException(
                $"Unexpected outcome {result.Outcome} for recording a pick outcome."
            ),
        };

    [HttpPost("pick-next")]
    public async Task<IActionResult> PickNext(
        PickNextRequest request,
        CancellationToken cancellationToken
    )
    {
        var result = await orderClaimService.PickNextAsync(
            ActorEmployeeId(),
            request.FulfillmentType!.Value,
            cancellationToken
        );

        return result.Outcome switch
        {
            OrderClaimOutcome.Success => Ok(ToClaimResponse(result.Order!)),
            OrderClaimOutcome.NoOrdersAvailable => Conflict(new { error = "no_orders_available" }),
            OrderClaimOutcome.EmployeeHasActiveClaim => Conflict(
                new
                {
                    error = "employee_has_active_claim",
                    claimedOrderId = result.ConflictingOrderId,
                }
            ),
            _ => throw new InvalidOperationException(
                $"Unexpected outcome {result.Outcome} for Pick Next Order."
            ),
        };
    }

    [HttpPost("{orderId:int}/claim")]
    public async Task<IActionResult> Claim(int orderId, CancellationToken cancellationToken)
    {
        var result = await orderClaimService.ClaimAsync(
            orderId,
            ActorEmployeeId(),
            cancellationToken
        );

        return result.Outcome switch
        {
            OrderClaimOutcome.Success => Ok(ToClaimResponse(result.Order!)),
            OrderClaimOutcome.OrderNotFound => NotFound(new { error = "order_not_found" }),
            OrderClaimOutcome.AlreadyClaimed => Conflict(
                new
                {
                    error = "order_already_claimed",
                    claimedByEmployeeId = result.Order!.ClaimedByEmployeeId,
                    claimedByEmployeeName = result.Order.ClaimedByEmployee?.DisplayName,
                }
            ),
            OrderClaimOutcome.EmployeeHasActiveClaim => Conflict(
                new
                {
                    error = "employee_has_active_claim",
                    claimedOrderId = result.ConflictingOrderId,
                }
            ),
            OrderClaimOutcome.OrderAlreadyPacked => Conflict(
                new { error = "order_already_packed" }
            ),
            _ => throw new InvalidOperationException(
                $"Unexpected outcome {result.Outcome} for Claim."
            ),
        };
    }

    [HttpPost("{orderId:int}/release")]
    public async Task<IActionResult> Release(int orderId, CancellationToken cancellationToken) =>
        ToClaimEndedResponse(
            await orderClaimService.ReleaseAsync(orderId, ActorEmployeeId(), cancellationToken)
        );

    [HttpPost("{orderId:int}/finish")]
    public async Task<IActionResult> Finish(int orderId, CancellationToken cancellationToken) =>
        ToClaimEndedResponse(
            await orderClaimService.FinishAsync(orderId, ActorEmployeeId(), cancellationToken)
        );

    private IActionResult ToClaimEndedResponse(OrderClaimResult result) =>
        result.Outcome switch
        {
            OrderClaimOutcome.Success => Ok(ToClaimResponse(result.Order!)),
            OrderClaimOutcome.OrderNotFound => NotFound(new { error = "order_not_found" }),
            OrderClaimOutcome.NotYourClaim => Conflict(new { error = "not_your_claim" }),
            _ => throw new InvalidOperationException(
                $"Unexpected outcome {result.Outcome} for Release or Finish."
            ),
        };

    [HttpPost("{orderId:int}/force-release")]
    [Authorize(Roles = nameof(EmployeeRole.ManagerAdmin))]
    public async Task<IActionResult> ForceRelease(int orderId, CancellationToken cancellationToken)
    {
        var result = await orderClaimService.ForceReleaseAsync(
            orderId,
            ActorEmployeeId(),
            cancellationToken
        );

        return result.Outcome switch
        {
            OrderClaimOutcome.Success => Ok(ToClaimResponse(result.Order!)),
            OrderClaimOutcome.OrderNotFound => NotFound(new { error = "order_not_found" }),
            OrderClaimOutcome.OrderNotClaimed => Conflict(new { error = "order_not_claimed" }),
            _ => throw new InvalidOperationException(
                $"Unexpected outcome {result.Outcome} for ForceRelease."
            ),
        };
    }

    private static OrderClaimResponse ToClaimResponse(Order order) =>
        new(
            order.Id,
            order.TcgplayerOrderId,
            order.Status,
            order.ClaimedByEmployeeId,
            order.ClaimedByEmployee?.DisplayName,
            order.CloseReason
        );

    private int ActorEmployeeId() => int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken cancellationToken)
    {
        var orders = await ordersService.GetAllAsync(cancellationToken);

        return Ok(
            orders
                .Select(order => new OrderResponse(
                    order.OrderId,
                    order.TcgplayerOrderId,
                    order.CustomerName,
                    order.Status,
                    order.FulfillmentType,
                    order.CardCount,
                    order.OrderedAt,
                    order.ClaimedByEmployeeId,
                    order.ClaimedByEmployeeName
                ))
                .ToList()
        );
    }

    /// <summary>What deleting these orders would interrupt, for the confirmation (023).</summary>
    [HttpPost("deletion-check")]
    [Authorize(Roles = nameof(EmployeeRole.ManagerAdmin))]
    public async Task<IActionResult> CheckDeletion(
        [FromBody] DeletionCheckRequest request,
        CancellationToken cancellationToken
    ) =>
        request.OrderIds is { Count: > 0 } orderIds
            ? Ok(await orderDeletionService.CheckAsync(orderIds, cancellationToken))
            : BadRequest(new { error = "no_orders_given" });

    [HttpPost("delete")]
    [Authorize(Roles = nameof(EmployeeRole.ManagerAdmin))]
    public async Task<IActionResult> Delete(
        [FromBody] DeleteOrdersRequest request,
        CancellationToken cancellationToken
    )
    {
        if (request.OrderIds is not { Count: > 0 } orderIds)
        {
            return BadRequest(new { error = "no_orders_given" });
        }

        var deletion = request.AsOf is { } asOf
            ? await orderDeletionService.DeleteAsync(
                orderIds,
                ActorEmployeeId(),
                asOf,
                cancellationToken
            )
            : null;

        return deletion is null ? BadRequest(new { error = "invalid_as_of" }) : Ok(deletion);
    }

    [HttpGet("{orderId:int}")]
    public async Task<IActionResult> GetById(int orderId, CancellationToken cancellationToken)
    {
        var order = await ordersService.GetByIdAsync(orderId, cancellationToken);

        if (order is null)
        {
            return NotFound(new { error = "order_not_found" });
        }

        return Ok(ToDetailResponse(order));
    }

    private static OrderDetailResponse ToDetailResponse(OrderDetail order) =>
        new(
            order.OrderId,
            order.TcgplayerOrderId,
            order.CustomerName,
            order.Status,
            order.FulfillmentType,
            order.OrderedAt,
            order
                .Lines.Select(line => new OrderLineDetailResponse(
                    line.Id,
                    line.PickOutcome,
                    line.ProductName,
                    line.ProductLine,
                    line.Set,
                    line.CollectorNumber,
                    line.Rarity,
                    line.Variant,
                    line.Condition,
                    line.Quantity,
                    line.ImageUrl,
                    line.CurrentIssue is null
                        ? null
                        : new PickingIssueResponse(
                            line.CurrentIssue.IssueType,
                            line.CurrentIssue.RequiredQuantity,
                            line.CurrentIssue.FoundQuantity,
                            line.CurrentIssue.Note,
                            line.CurrentIssue.ReportedByEmployeeName,
                            line.CurrentIssue.ReportedAt
                        ),
                    line.Language
                ))
                .ToList(),
            order.ClaimedByEmployeeId,
            order.ClaimedByEmployeeName,
            order.CloseReason
        );
}

public sealed record OrderResponse(
    int OrderId,
    string TcgplayerOrderId,
    string? CustomerName,
    OrderStatus Status,
    FulfillmentType FulfillmentType,
    int CardCount,
    DateTimeOffset? OrderedAt,
    int? ClaimedByEmployeeId,
    string? ClaimedByEmployeeName
);

public sealed record DeletionCheckRequest(IReadOnlyList<int>? OrderIds);

/// <summary><c>AsOf</c> is the time the deletion check gave.</summary>
public sealed record DeleteOrdersRequest(IReadOnlyList<int>? OrderIds, DateTimeOffset? AsOf);

public sealed record OrderDetailResponse(
    int OrderId,
    string TcgplayerOrderId,
    string? CustomerName,
    OrderStatus Status,
    FulfillmentType FulfillmentType,
    DateTimeOffset? OrderedAt,
    IReadOnlyList<OrderLineDetailResponse> Lines,
    int? ClaimedByEmployeeId,
    string? ClaimedByEmployeeName,
    CloseReason? CloseReason
);

/// <summary>A <c>CloseReason</c> after a release means the order has left the lists.</summary>
public sealed record OrderClaimResponse(
    int OrderId,
    string TcgplayerOrderId,
    OrderStatus Status,
    int? ClaimedByEmployeeId,
    string? ClaimedByEmployeeName,
    CloseReason? CloseReason
);

public sealed record OrderLineDetailResponse(
    int Id,
    PickOutcome? PickOutcome,
    string ProductName,
    string ProductLine,
    string Set,
    string? CollectorNumber,
    string? Rarity,
    string? Variant,
    string Condition,
    int Quantity,
    string? ImageUrl,
    PickingIssueResponse? CurrentIssue,
    string? Language
);

public sealed record PickingIssueResponse(
    PickingIssueType IssueType,
    int? RequiredQuantity,
    int? FoundQuantity,
    string? Note,
    string? ReportedByEmployeeName,
    DateTimeOffset ReportedAt
);

public sealed record ReportIssueRequest(
    PickingIssueType IssueType,
    int? RequiredQuantity,
    int? FoundQuantity,
    string? Note
);

/// <summary>Which type the picker is working on. Required: the next order is never of a type nobody asked for.</summary>
public sealed record PickNextRequest
{
    [Required]
    [EnumDataType(typeof(FulfillmentType))]
    public FulfillmentType? FulfillmentType { get; init; }
}
