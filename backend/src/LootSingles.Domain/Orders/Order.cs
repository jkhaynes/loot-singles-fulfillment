using LootSingles.Domain.Employees;

namespace LootSingles.Domain.Orders;

/// <summary>
/// Represents one TCGplayer order. It contains one or more OrderLines. The customer's name is the only
/// customer information it holds; there is no address, email or other contact detail.
/// </summary>
public class Order
{
    /// <summary>
    /// Primary key, auto-incremented identity.
    /// </summary>
    public int Id { get; set; }

    /// <summary>
    /// The TCGplayer order identifier from the packing slip (e.g., "F8433182-7B9B3B-BC75E").
    /// This is the natural business identifier and must be unique across all orders.
    /// </summary>
    public required string TcgplayerOrderId { get; set; }

    /// <summary>
    /// The current status of this order.
    /// A successfully imported Order begins in the "Ready" state.
    /// </summary>
    public OrderStatus Status { get; set; }

    /// <summary>
    /// Whether the customer collects this order or it is shipped (023). Set when the order is
    /// created; only an update from TCGplayer corrects it.
    /// </summary>
    public required FulfillmentType FulfillmentType { get; set; }

    /// <summary>
    /// The customer's name, for staff to match an order to its sleeve (026): who it ships to, as on
    /// its packing slip, or the buyer when TCGplayer gives no shipping name. Only orders imported
    /// through the TCGplayer API have one, and not every one of those: null means not known. Whatever
    /// hides an order (deleting it, or closing it once nobody holds it) clears the name in the same
    /// write. Never put it in a log or on a label.
    /// </summary>
    public string? CustomerName { get; set; }

    /// <summary>
    /// When the customer placed this order, if TCGplayer said (023). Null means not known; the
    /// import time is never shown in its place.
    /// </summary>
    public DateTimeOffset? OrderedAt { get; set; }

    /// <summary>
    /// The timestamp when this order was imported.
    /// </summary>
    public DateTimeOffset ImportedAt { get; set; }

    /// <summary>
    /// Where this order was imported from. Set once at creation and never changed. A
    /// <see cref="OrderImportSource.TcgplayerApi"/> order never has an <see cref="OrderPackingSlip"/>.
    /// </summary>
    public OrderImportSource ImportSource { get; set; }

    /// <summary>
    /// The collection of order lines (product/card items) contained in this order.
    /// An Order must contain at least one OrderLine.
    /// </summary>
    public ICollection<OrderLine> OrderLines { get; set; } = new List<OrderLine>();

    /// <summary>
    /// The employee currently claiming this order, if any (013-order-claiming). A claimed order is
    /// never <see cref="OrderStatus.Ready"/>; an unclaimed one is never
    /// <see cref="OrderStatus.InProgress"/>. Picked and NeedsAttention orders may be either
    /// (015-pick-completion).
    /// </summary>
    public int? ClaimedByEmployeeId { get; set; }

    /// <summary>
    /// When the current claim was made. Null iff <see cref="ClaimedByEmployeeId"/> is null.
    /// Informational only — claims never expire automatically (FR-008).
    /// </summary>
    public DateTimeOffset? ClaimedAt { get; set; }

    /// <summary>
    /// When this order was first claimed, by Pick Next or by claiming it directly (021 R6). Set
    /// once by the first claim and never cleared or moved, including by release. Not null means the
    /// order is "touched".
    /// </summary>
    public DateTimeOffset? FirstClaimedAt { get; set; }

    /// <summary>
    /// Whether someone has finished picking this order, rather than only releasing it (023). Its
    /// sleeve is then in the store, so a product nobody looked at makes the order need attention
    /// instead of ready to pick. Set once and never cleared.
    /// </summary>
    public bool HasBeenFinished { get; set; }

    /// <summary>
    /// When a Manager/Admin soft-deleted this order (021 R7). Not null means the order is deleted
    /// and hidden from every query by the global query filter. Set together with
    /// <see cref="DeletedByEmployeeId"/>.
    /// </summary>
    public DateTimeOffset? DeletedAt { get; set; }

    /// <summary>
    /// The Manager/Admin who deleted this order. Null iff <see cref="DeletedAt"/> is null.
    /// </summary>
    public int? DeletedByEmployeeId { get; set; }

    /// <summary>
    /// When an update learned that this order is finished or cancelled on TCGplayer (023). Null
    /// while it is open. A closed order is hidden from every query by the global query filter once
    /// nobody holds it; unlike a deleted one, it still counts as already imported. Set together
    /// with <see cref="CloseReason"/>.
    /// </summary>
    public DateTimeOffset? ClosedAt { get; set; }

    /// <summary>
    /// Why the order was closed. Null iff <see cref="ClosedAt"/> is null.
    /// </summary>
    public CloseReason? CloseReason { get; set; }

    /// <summary>
    /// Navigation to the claiming employee, for surfacing the claimant's display name (FR-005).
    /// </summary>
    public Employee? ClaimedByEmployee { get; set; }

    /// <summary>
    /// When this order's sleeve was recorded as packed (017-pick-completion-handoff FR-032).
    /// Null until packed, and never cleared afterwards — <see cref="OrderStatus.Packed"/> is
    /// terminal (FR-031).
    /// <para>
    /// This is the one input to <see cref="Status"/> that is recorded rather than derived. When it
    /// is set, the status derivation short-circuits to <see cref="OrderStatus.Packed"/>; when it is
    /// null, status is derived from the lines exactly as feature 015 established.
    /// </para>
    /// </summary>
    public DateTimeOffset? PackedAt { get; set; }

    /// <summary>
    /// Which employee recorded the pack. Null iff <see cref="PackedAt"/> is null — the two are
    /// always written together, because either alone answers half of PRD §34's "who packed it, and
    /// when".
    /// </summary>
    public int? PackedByEmployeeId { get; set; }

    /// <summary>
    /// Navigation to the packing employee, for surfacing their display name at the packing desk.
    /// </summary>
    public Employee? PackedByEmployee { get; set; }

    /// <summary>
    /// This order's stored packing slip, when one was sliced out of the batch at import time
    /// (017-pick-completion-handoff FR-019). Null for orders imported before that feature and
    /// for any order whose slip could not be produced (FR-022) — absence is a normal state.
    /// <para>
    /// A reference navigation, so it is never materialised unless something explicitly asks for
    /// it. No picking query does, which is what keeps customer data off those paths (FR-039).
    /// </para>
    /// </summary>
    public OrderPackingSlip? PackingSlip { get; set; }
}
