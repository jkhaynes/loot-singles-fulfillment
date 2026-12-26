using System.Security.Claims;
using LootSingles.Application.Dashboard;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace LootSingles.Api.Controllers;

/// <summary>What Home shows, and the counts in the navigation.</summary>
[ApiController]
[Route("api/dashboard")]
[Authorize]
public sealed class DashboardController(DashboardService dashboardService) : ControllerBase
{
    [HttpGet]
    public async Task<DashboardData> Get(CancellationToken cancellationToken) =>
        await dashboardService.GetAsync(
            int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!),
            cancellationToken
        );
}
