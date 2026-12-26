using LootSingles.Application.Import;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace LootSingles.Infrastructure.Persistence.Configurations;

/// <summary>
/// The one row of <see cref="ImportSettings"/>, created with the store's starting choices.
/// </summary>
public class ImportSettingsConfiguration : IEntityTypeConfiguration<ImportSettings>
{
    public void Configure(EntityTypeBuilder<ImportSettings> builder)
    {
        builder.Property(settings => settings.Id).ValueGeneratedNever();
        builder.HasData(
            new ImportSettings
            {
                ReadyToShip = true,
                Processing = false,
                Received = true,
            }
        );
    }
}
