namespace LootSingles.Application.Import;

public interface IImportSettingsRepository
{
    Task<ImportSettings> GetAsync(CancellationToken cancellationToken);

    Task SaveAsync(ImportSettings settings, CancellationToken cancellationToken);
}
