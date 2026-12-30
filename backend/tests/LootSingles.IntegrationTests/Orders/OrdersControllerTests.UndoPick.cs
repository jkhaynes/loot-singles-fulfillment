using System.Net;
using System.Text.Json;
using LootSingles.Domain.Employees;
using LootSingles.Domain.Orders;
using LootSingles.IntegrationTests.Auth;
using Microsoft.EntityFrameworkCore;

namespace LootSingles.IntegrationTests.Orders;

/// <summary>
/// 027-picking-screen: POST /api/orders/{orderId}/lines/{lineId}/undo-pick.
/// </summary>
public sealed partial class OrdersControllerTests
{
    [Fact]
    public async Task UndoPick_LineNeverReported_GoesBackToNoOutcomePersonOrTime()
    {
        await using var factory = new AuthWebApplicationFactory();
        using var client = await LoginAsync(factory);
        var order = await SeedOrderWithLinesAsync(factory, "UNDO-FIRST-PICK", 2);
        await ClaimAsync(client, order.Id);
        var lines = order.OrderLines.ToArray();
        await PostOkAsync(client, PickUrl(order.Id, lines[0].Id));
        var picked = await PostOkAsync(client, PickUrl(order.Id, lines[1].Id));
        Assert.Equal("picked", picked.GetProperty("status").GetString());

        var undone = await PostOkAsync(client, UndoPickUrl(order.Id, lines[1].Id));

        Assert.Equal("inProgress", undone.GetProperty("status").GetString());
        Assert.Equal("picked", OutcomeOf(undone, lines[0].Id));
        Assert.Null(OutcomeOf(undone, lines[1].Id));
        var stored = await StoredLineAsync(factory, lines[1].Id);
        Assert.Null(stored.PickOutcome);
        Assert.Null(stored.PickOutcomeRecordedByEmployeeId);
        Assert.Null(stored.PickOutcomeRecordedAt);
        Assert.Null(stored.CurrentPickingIssueId);
        Assert.Equal(OrderStatus.InProgress, await StoredStatusAsync(factory, order.Id));
    }

    [Fact]
    public async Task UndoPick_LineReportedBefore_GoesBackToItsNewestReportWithThatPersonAndTime()
    {
        await using var factory = new AuthWebApplicationFactory();
        using var client = await LoginAsync(factory);
        var order = await SeedOrderWithLinesAsync(factory, "UNDO-RESOLVED", 1);
        await ClaimAsync(client, order.Id);
        var line = order.OrderLines.Single();
        await ReportIssueAsync(client, order.Id, line.Id, new { issueType = "cardNotFound" });
        await ReportIssueAsync(
            client,
            order.Id,
            line.Id,
            new
            {
                issueType = "damaged",
                requiredQuantity = 4,
                foundQuantity = 3,
                note = "Corner crease",
            }
        );
        // Someone else's report, from the day before.
        var reportedAt = new DateTimeOffset(2026, 12, 1, 9, 30, 0, TimeSpan.Zero);
        var reporterId = await GiveNewestReportToAsync(factory, line.Id, "Robin", reportedAt);
        await PostOkAsync(client, PickUrl(order.Id, line.Id));

        var undone = await PostOkAsync(client, UndoPickUrl(order.Id, line.Id));

        Assert.Equal("needsAttention", undone.GetProperty("status").GetString());
        Assert.Equal("hasIssue", OutcomeOf(undone, line.Id));
        var issue = LineOf(undone, line.Id).GetProperty("currentIssue");
        Assert.Equal("damaged", issue.GetProperty("issueType").GetString());
        Assert.Equal(4, issue.GetProperty("requiredQuantity").GetInt32());
        Assert.Equal(3, issue.GetProperty("foundQuantity").GetInt32());
        Assert.Equal("Corner crease", issue.GetProperty("note").GetString());
        Assert.Equal("Robin", issue.GetProperty("reportedByEmployeeName").GetString());
        var stored = await StoredLineAsync(factory, line.Id);
        Assert.Equal(reporterId, stored.PickOutcomeRecordedByEmployeeId);
        Assert.Equal(reportedAt, stored.PickOutcomeRecordedAt);
        await factory.SeedAsync(async context =>
        {
            var reports = await context
                .PickingIssues.AsNoTracking()
                .Where(report => report.OrderLineId == line.Id)
                .OrderBy(report => report.Id)
                .ToListAsync();
            Assert.Equal(2, reports.Count);
            Assert.Equal(reports[1].Id, stored.CurrentPickingIssueId);
        });
    }

    [Fact]
    public async Task UndoPick_Repeated_ChangesNothingMore()
    {
        await using var factory = new AuthWebApplicationFactory();
        using var client = await LoginAsync(factory);
        var order = await SeedOrderWithLinesAsync(factory, "UNDO-TWICE", 1);
        await ClaimAsync(client, order.Id);
        var line = order.OrderLines.Single();
        await PostOkAsync(client, PickUrl(order.Id, line.Id));
        await PostOkAsync(client, UndoPickUrl(order.Id, line.Id));

        var again = await PostOkAsync(client, UndoPickUrl(order.Id, line.Id));

        Assert.Equal("inProgress", again.GetProperty("status").GetString());
        Assert.Null(OutcomeOf(again, line.Id));
        Assert.Null((await StoredLineAsync(factory, line.Id)).PickOutcomeRecordedAt);
    }

    [Fact]
    public async Task UndoPick_ReportedLine_LeavesTheReport()
    {
        await using var factory = new AuthWebApplicationFactory();
        using var client = await LoginAsync(factory);
        var order = await SeedOrderWithLinesAsync(factory, "UNDO-REPORTED", 1);
        await ClaimAsync(client, order.Id);
        var line = order.OrderLines.Single();
        await ReportIssueAsync(client, order.Id, line.Id, new { issueType = "damaged" });
        var before = await StoredLineAsync(factory, line.Id);

        var reply = await PostOkAsync(client, UndoPickUrl(order.Id, line.Id));

        Assert.Equal("needsAttention", reply.GetProperty("status").GetString());
        Assert.Equal("hasIssue", OutcomeOf(reply, line.Id));
        var after = await StoredLineAsync(factory, line.Id);
        Assert.Equal(before.CurrentPickingIssueId, after.CurrentPickingIssueId);
        Assert.Equal(before.PickOutcomeRecordedAt, after.PickOutcomeRecordedAt);
    }

    // 023: an order finished before is never fresh work again.
    [Fact]
    public async Task UndoPick_OrderFinishedBefore_NeedsAttention()
    {
        await using var factory = new AuthWebApplicationFactory();
        using var client = await LoginAsync(factory);
        var order = await SeedOrderWithLinesAsync(factory, "UNDO-FINISHED", 1);
        await ClaimAsync(client, order.Id);
        var line = order.OrderLines.Single();
        await PostOkAsync(client, PickUrl(order.Id, line.Id));
        await PostOkAsync(client, $"/api/orders/{order.Id}/finish");
        await ClaimAsync(client, order.Id);

        var undone = await PostOkAsync(client, UndoPickUrl(order.Id, line.Id));

        Assert.Equal("needsAttention", undone.GetProperty("status").GetString());
        Assert.Null(OutcomeOf(undone, line.Id));
    }

    [Fact]
    public async Task UndoPick_NotTheHoldersOwnRequest_Returns409AndLeavesThePick()
    {
        await using var factory = new AuthWebApplicationFactory();
        using var pickerClient = await LoginAsync(factory);
        using var managerClient = await LoginAsManagerAsync(factory);
        var order = await SeedOrderWithLinesAsync(factory, "UNDO-NOT-YOURS", 1);
        await ClaimAsync(pickerClient, order.Id);
        var line = order.OrderLines.Single();
        await PostOkAsync(pickerClient, PickUrl(order.Id, line.Id));

        var response = await managerClient.PostAsync(UndoPickUrl(order.Id, line.Id), null);

        await AssertRefusedAsync(response, HttpStatusCode.Conflict, "not_your_claim");
        Assert.Equal(PickOutcome.Picked, (await StoredLineAsync(factory, line.Id)).PickOutcome);
    }

    [Fact]
    public async Task UndoPick_NoSuchOrderOrLine_Returns404()
    {
        await using var factory = new AuthWebApplicationFactory();
        using var client = await LoginAsync(factory);
        var order = await SeedOrderWithLinesAsync(factory, "UNDO-OWN-ORDER", 1);
        var other = await SeedOrderWithLinesAsync(factory, "UNDO-OTHER-ORDER", 1);
        await ClaimAsync(client, order.Id);

        await AssertRefusedAsync(
            await client.PostAsync(UndoPickUrl(2147483647, 1), null),
            HttpStatusCode.NotFound,
            "order_not_found"
        );
        await AssertRefusedAsync(
            await client.PostAsync(UndoPickUrl(order.Id, other.OrderLines.Single().Id), null),
            HttpStatusCode.NotFound,
            "line_not_found"
        );
    }

    [Fact]
    public async Task UndoPick_WithoutSession_Returns401()
    {
        await using var factory = new AuthWebApplicationFactory();
        await factory.EnsureDatabaseCreatedAsync();
        using var client = factory.CreateAuthenticatedClient();

        var response = await client.PostAsync(UndoPickUrl(1, 1), null);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    private static string UndoPickUrl(int orderId, int lineId) =>
        $"/api/orders/{orderId}/lines/{lineId}/undo-pick";

    private static async Task<JsonElement> PostOkAsync(HttpClient client, string url)
    {
        var response = await client.PostAsync(url, null);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return document.RootElement.Clone();
    }

    private static async Task AssertRefusedAsync(
        HttpResponseMessage response,
        HttpStatusCode status,
        string error
    )
    {
        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.Equal(status, response.StatusCode);
        Assert.Equal(error, document.RootElement.GetProperty("error").GetString());
    }

    private static JsonElement LineOf(JsonElement order, int lineId) =>
        order
            .GetProperty("lines")
            .EnumerateArray()
            .Single(line => line.GetProperty("id").GetInt32() == lineId);

    private static string? OutcomeOf(JsonElement order, int lineId) =>
        LineOf(order, lineId).GetProperty("pickOutcome").GetString();

    private static async Task<OrderLine> StoredLineAsync(
        AuthWebApplicationFactory factory,
        int lineId
    )
    {
        OrderLine? stored = null;
        await factory.SeedAsync(async context =>
            stored = await context.OrderLines.AsNoTracking().SingleAsync(line => line.Id == lineId)
        );
        return stored!;
    }

    private static async Task<OrderStatus> StoredStatusAsync(
        AuthWebApplicationFactory factory,
        int orderId
    )
    {
        OrderStatus status = default;
        await factory.SeedAsync(async context =>
            status = (
                await context.Orders.AsNoTracking().SingleAsync(order => order.Id == orderId)
            ).Status
        );
        return status;
    }

    private static async Task<int> GiveNewestReportToAsync(
        AuthWebApplicationFactory factory,
        int lineId,
        string displayName,
        DateTimeOffset reportedAt
    )
    {
        var reporter = new Employee
        {
            Username = displayName.ToLowerInvariant(),
            NormalizedUsername = displayName.ToUpperInvariant(),
            DisplayName = displayName,
            PinHash = "hash",
            Role = EmployeeRole.Picker,
            CreatedAt = DateTimeOffset.UtcNow,
        };
        await factory.SeedAsync(async context =>
        {
            context.Employees.Add(reporter);
            await context.SaveChangesAsync();
            var newest = await context
                .PickingIssues.Where(report => report.OrderLineId == lineId)
                .OrderByDescending(report => report.Id)
                .FirstAsync();
            newest.ReportedByEmployeeId = reporter.Id;
            newest.ReportedAt = reportedAt;
        });
        return reporter.Id;
    }
}
