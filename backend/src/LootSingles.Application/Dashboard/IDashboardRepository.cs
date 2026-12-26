namespace LootSingles.Application.Dashboard;

public interface IDashboardRepository
{
    /// <summary>
    /// What Home shows <paramref name="employeeId"/>, without the types the store imports, which
    /// <see cref="DashboardService"/> adds.
    /// </summary>
    Task<DashboardData> GetAsync(int employeeId, CancellationToken cancellationToken);
}
