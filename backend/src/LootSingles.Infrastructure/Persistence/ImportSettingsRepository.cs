using LootSingles.Application.Import;
using Microsoft.EntityFrameworkCore;

namespace LootSingles.Infrastructure.Persistence;

public sealed class ImportSettingsRepository(LootSinglesDbContext context)
    : IImportSettingsRepository
{
    public Task<ImportSettings> GetAsync(CancellationToken cancellationToken) =>
        context.ImportSettings.AsNoTracking().SingleAsync(cancellationToken);

    public async Task SaveAsync(ImportSettings settings, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(settings);
        await context.ImportSettings.ExecuteUpdateAsync(
            update =>
                update
                    .SetProperty(row => row.ReadyToShip, settings.ReadyToShip)
                    .SetProperty(row => row.Processing, settings.Processing)
                    .SetProperty(row => row.Received, settings.Received),
            cancellationToken
        );
    }
}
