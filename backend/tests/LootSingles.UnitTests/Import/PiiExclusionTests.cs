using System.Reflection;
using LootSingles.Application.Import;
using LootSingles.Domain.Orders;

namespace LootSingles.UnitTests.Import;

public class PiiExclusionTests
{
    private static readonly string[] PiiTerms =
    [
        "customer",
        "recipient",
        "shipping",
        "address",
        "street",
        "email",
        "phone",
        "contact",
    ];

    // The customer's name is the one approved exception (026, PRD section 27, amendments A20
    // and A21). Every member that carries it is listed, so a new one is a decision and not an accident.
    private static readonly string[] CustomerNameMembers =
    [
        "LootSingles.Application.Dashboard.FlaggedOrder.CustomerName",
        "LootSingles.Application.Dashboard.HeldOrder.CustomerName",
        "LootSingles.Application.Dashboard.NextOrder.CustomerName",
        "LootSingles.Application.Dashboard.OrderBeingPicked.CustomerName",
        "LootSingles.Application.Import.OrderCandidate.CustomerName",
        "LootSingles.Application.Import.TcgplayerOrderState.CustomerName",
        "LootSingles.Application.Orders.KeptOrder.CustomerName",
        "LootSingles.Application.Orders.OrderDetail.CustomerName",
        "LootSingles.Application.Orders.OrderListItem.CustomerName",
        "LootSingles.Domain.Orders.Order.CustomerName",
    ];

    [Fact]
    public void DomainAndApplicationModels_ExposeNoSettableCustomerPiiButTheListedNames()
    {
        var exposedMembers = new[] { typeof(Order).Assembly, typeof(ImportAttempt).Assembly }
            .Distinct()
            .SelectMany(assembly => assembly.GetExportedTypes())
            .SelectMany(type =>
                GetSettableMembers(type)
                    .Where(member =>
                        PiiTerms.Any(term =>
                            member.Name.Contains(term, StringComparison.OrdinalIgnoreCase)
                        )
                    )
                    .Select(member => $"{type.FullName}.{member.Name}")
            )
            .Order(StringComparer.Ordinal)
            .ToList();

        Assert.Equal(CustomerNameMembers, exposedMembers);
    }

    private static IEnumerable<MemberInfo> GetSettableMembers(Type type)
    {
        const BindingFlags flags = BindingFlags.Instance | BindingFlags.Public;

        return type.GetProperties(flags)
            .Where(property => property.SetMethod is not null)
            .Cast<MemberInfo>()
            .Concat(type.GetFields(flags).Where(field => !field.IsInitOnly));
    }
}
