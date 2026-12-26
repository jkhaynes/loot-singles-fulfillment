using System.Security.Claims;
using LootSingles.Application.Import;
using LootSingles.Domain.Employees;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace LootSingles.Api.Controllers;

/// <summary>
/// Which TCGplayer orders the store imports (023). Everyone can see it; managers change it.
/// </summary>
[ApiController]
[Route("api/imports/settings")]
[Authorize]
public sealed class ImportSettingsController(
    IImportSettingsRepository repository,
    ILogger<ImportSettingsController> logger
) : ControllerBase
{
    [HttpGet]
    public async Task<ImportSettingsBody> Get(CancellationToken cancellationToken)
    {
        var settings = await repository.GetAsync(cancellationToken);
        return new(settings.ReadyToShip, settings.Processing, settings.Received);
    }

    [HttpPut]
    [Authorize(Roles = nameof(EmployeeRole.ManagerAdmin))]
    public async Task<IActionResult> Put(
        [FromBody] ImportSettingsBody body,
        CancellationToken cancellationToken
    )
    {
        if (
            body
            is not {
                ReadyToShip: { } readyToShip,
                Processing: { } processing,
                Received: { } received
            }
        )
        {
            return BadRequest(
                new ErrorResponse("invalid_request", "Say whether each kind of order is imported.")
            );
        }

        var settings = new ImportSettings
        {
            ReadyToShip = readyToShip,
            Processing = processing,
            Received = received,
        };
        if (!settings.HasAnyChosen)
        {
            return BadRequest(
                new ErrorResponse("nothing_chosen", "Choose at least one kind of order.")
            );
        }

        await repository.SaveAsync(settings, cancellationToken);
        logger.LogInformation(
            "Employee {EmployeeId} changed what is imported: ReadyToShip={ReadyToShip}, Processing={Processing}, Received={Received}.",
            User.FindFirstValue(ClaimTypes.NameIdentifier),
            readyToShip,
            processing,
            received
        );
        return NoContent();
    }
}

public sealed record ImportSettingsBody(bool? ReadyToShip, bool? Processing, bool? Received);
