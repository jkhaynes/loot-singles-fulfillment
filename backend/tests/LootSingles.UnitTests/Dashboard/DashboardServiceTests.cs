using LootSingles.Application.Dashboard;
using LootSingles.Application.Import;
using LootSingles.Domain.Orders;

namespace LootSingles.UnitTests.Dashboard;

public class DashboardServiceTests
{
    [Theory]
    [InlineData(true, false, false, new[] { FulfillmentType.Shipping })]
    [InlineData(false, true, false, new[] { FulfillmentType.Shipping })]
    [InlineData(false, false, true, new[] { FulfillmentType.InStorePickup })]
    [InlineData(
        true,
        true,
        true,
        new[] { FulfillmentType.InStorePickup, FulfillmentType.Shipping }
    )]
    public async Task GetAsync_SaysWhichTypesTheStoreImports(
        bool readyToShip,
        bool processing,
        bool received,
        FulfillmentType[] expected
    )
    {
        var service = new DashboardService(
            new FakeDashboardRepository(),
            new FakeImportSettingsRepository(
                new ImportSettings
                {
                    ReadyToShip = readyToShip,
                    Processing = processing,
                    Received = received,
                }
            )
        );

        var dashboard = await service.GetAsync(employeeId: 1, CancellationToken.None);

        Assert.Equal(expected, dashboard.ImportedTypes);
    }

    private sealed class FakeDashboardRepository : IDashboardRepository
    {
        public Task<DashboardData> GetAsync(int employeeId, CancellationToken cancellationToken)
        {
            return Task.FromResult(
                new DashboardData(
                    HasOrders: false,
                    new Dictionary<FulfillmentType, ReadyOrders>(),
                    new OrdersNeedingAttention(0, null),
                    new OrdersBeingPicked(0, []),
                    WaitingToBePacked: 0,
                    ActiveClaim: null
                )
            );
        }
    }

    private sealed class FakeImportSettingsRepository(ImportSettings settings)
        : IImportSettingsRepository
    {
        public Task<ImportSettings> GetAsync(CancellationToken cancellationToken) =>
            Task.FromResult(settings);

        public Task SaveAsync(ImportSettings settings, CancellationToken cancellationToken) =>
            throw new NotSupportedException();
    }
}
