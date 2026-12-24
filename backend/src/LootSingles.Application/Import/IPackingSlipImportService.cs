using LootSingles.Domain.Orders;

namespace LootSingles.Application.Import;

public interface IPackingSlipImportService
{
    /// <param name="fulfillmentType">
    /// What the uploader says every order in the PDF is. The PDF itself doesn't say (023).
    /// </param>
    IAsyncEnumerable<ImportProgressUpdate> ImportAsync(
        Stream packingSlipPdf,
        FulfillmentType fulfillmentType,
        CancellationToken cancellationToken = default
    );
}
