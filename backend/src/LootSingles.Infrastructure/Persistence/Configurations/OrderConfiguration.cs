using LootSingles.Domain.Employees;
using LootSingles.Domain.Orders;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace LootSingles.Infrastructure.Persistence.Configurations;

/// <summary>
/// EF Core entity configuration for <see cref="Order"/>.
/// Enforces a database-level uniqueness guarantee on the TCGplayer order identifier (FR-008).
/// </summary>
public class OrderConfiguration : IEntityTypeConfiguration<Order>
{
    private const string DeletedFilter = "Deleted";

    /// <summary>
    /// Hides orders finished or cancelled on TCGplayer (023), except one somebody still holds, which
    /// stays until it is released. Named so the import can still see that a closed order exists.
    /// </summary>
    public const string ClosedFilter = "Closed";

    public void Configure(EntityTypeBuilder<Order> builder)
    {
        // Soft-deleted orders are hidden from every query (021 R7), and their order number is free
        // to import again, so uniqueness only covers orders that are not deleted (FR-017).
        builder.HasQueryFilter(DeletedFilter, order => order.DeletedAt == null);
        builder.HasQueryFilter(
            ClosedFilter,
            order => order.ClosedAt == null || order.ClaimedByEmployeeId != null
        );

        builder
            .HasIndex(order => order.TcgplayerOrderId)
            .IsUnique()
            .HasFilter("[DeletedAt] IS NULL");

        builder
            .HasOne<Employee>()
            .WithMany()
            .HasForeignKey(order => order.DeletedByEmployeeId)
            .OnDelete(DeleteBehavior.Restrict);

        builder
            .Property(order => order.ImportSource)
            .HasDefaultValue(OrderImportSource.PackingSlipPdf);

        // Order.FulfillmentType has no default here on purpose, so a forgotten type can't turn into
        // Shipping. The column itself has one, for the app version before it (see the migration
        // AddOrderFulfillmentType). Don't drop that while such a version can still be restored.

        // Enforces at most one active claim per employee (013-order-claiming FR-009,
        // research.md §3) as a database-level backstop alongside the conditional
        // ExecuteUpdateAsync compare-and-swap that primarily guards each claim attempt.
        builder
            .HasIndex(order => order.ClaimedByEmployeeId)
            .IsUnique()
            .HasFilter("[ClaimedByEmployeeId] IS NOT NULL AND [DeletedAt] IS NULL");
    }
}
