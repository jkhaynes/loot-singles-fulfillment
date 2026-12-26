using Microsoft.Extensions.DependencyInjection;

namespace LootSingles.Infrastructure.Tcgplayer.Synthetic;

public static class SyntheticTcgplayerServiceCollectionExtensions
{
    /// <summary>
    /// Makes the synthetic fixtures the PRIMARY handler of the TCGplayer client, standing in for the
    /// gateway, so the real gateway, timeout and User-Agent handlers still run in front of it and no
    /// request can leave the process. Offers the orders that import cleanly: shipping orders
    /// SYN-0001..0005 and 0008..0010, and the pickup SYN-0014. SYN-0016 comes too when Processing
    /// is chosen.
    /// </summary>
    public static IHttpClientBuilder AddSyntheticTcgplayer(this IHttpClientBuilder builder) =>
        builder.ConfigurePrimaryHttpMessageHandler(() =>
            new SyntheticTcgplayerHandler
            {
                OpenOrderNumbers =
                [
                    .. new[] { 1, 2, 3, 4, 5, 8, 9, 10, 14 }.Select(
                        SyntheticTcgplayerHandler.OrderNumber
                    ),
                ],
            }
        );
}
