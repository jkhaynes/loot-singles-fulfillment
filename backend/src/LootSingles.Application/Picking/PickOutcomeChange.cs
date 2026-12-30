using LootSingles.Domain.Orders;

namespace LootSingles.Application.Picking;

/// <summary>
/// The line outcome a picker is recording (015-pick-completion).
/// </summary>
public abstract record PickOutcomeChange
{
    private PickOutcomeChange() { }

    /// <summary>
    /// The line was successfully picked (FR-001).
    /// </summary>
    public sealed record Picked : PickOutcomeChange;

    /// <summary>
    /// The pick is taken back (027). A line that was ever reported goes back to its newest report,
    /// and any other to having no outcome. That needs no stored history: reports are never
    /// deleted, and nothing else clears a line's outcome. A line that isn't picked is left alone,
    /// so an undo whose reply was lost can be sent again.
    /// </summary>
    public sealed record PickUndone : PickOutcomeChange;

    /// <summary>
    /// The line could not be picked as ordered (FR-002). Each report is recorded as its own
    /// <see cref="PickingIssue"/> row, so earlier reports survive a later revision (FR-011).
    /// </summary>
    public sealed record IssueReport(
        PickingIssueType IssueType,
        int? RequiredQuantity,
        int? FoundQuantity,
        string? Note
    ) : PickOutcomeChange;
}
