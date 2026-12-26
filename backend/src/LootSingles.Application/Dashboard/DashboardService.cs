using LootSingles.Application.Import;

namespace LootSingles.Application.Dashboard;

public sealed class DashboardService(
    IDashboardRepository repository,
    IImportSettingsRepository importSettings
)
{
    public async Task<DashboardData> GetAsync(int employeeId, CancellationToken cancellationToken)
    {
        var settings = await importSettings.GetAsync(cancellationToken);
        var dashboard = await repository.GetAsync(employeeId, cancellationToken);
        return dashboard with { ImportedTypes = settings.ImportedTypes };
    }
}
