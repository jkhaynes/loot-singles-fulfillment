using System.Text;
using System.Text.Json;
using LootSingles.Infrastructure.Tcgplayer;

namespace LootSingles.UnitTests.Tcgplayer;

/// <summary>
/// 026: the customer's name is the one customer value read from an order. It is the name the order
/// ships to, as its packing slip has it, or the buyer's when there is none.
/// </summary>
public sealed class TcgplayerCustomerNameTests
{
    [Theory]
    [InlineData("""{"firstName":"Priya","lastName":"Ramanathan"}""", "Priya Ramanathan")]
    [InlineData("""{"firstName":"  Priya ","lastName":" Ramanathan  "}""", "Priya Ramanathan")]
    [InlineData("""{"firstName":"deShawn","lastName":"O'NEIL-García"}""", "deShawn O'NEIL-García")]
    [InlineData("""{"firstName":"Priya"}""", "Priya")]
    [InlineData("""{"firstName":" ","lastName":"Ramanathan"}""", "Ramanathan")]
    [InlineData("""{"firstName":7,"lastName":"Ramanathan"}""", "Ramanathan")]
    // Half an emoji, as a name cut off at a length leaves it: not text that can be read.
    [InlineData("""{"firstName":"\ud83d","lastName":"Ramanathan"}""", "Ramanathan")]
    [InlineData("""{"\ud83d":"x","lastName":"Ramanathan"}""", "Ramanathan")]
    [InlineData(
        """{"email":"p@example.test","tags":[{"firstName":"No"}],"lastName":"Ramanathan","firstName":"Priya"}""",
        "Priya Ramanathan"
    )]
    public void The_first_and_last_name_are_joined_as_TCGplayer_spells_them(
        string customer,
        string expected
    ) => Assert.Equal(expected, Read(customer).CustomerName);

    [Theory]
    // The buyer's name blank, as TCGplayer sends it on some orders.
    [InlineData(
        """{"firstName":"","lastName":"","shippingAddress":{"firstName":" Priya ","lastName":"Ramanathan"}}""",
        "Priya Ramanathan"
    )]
    // A gift: the slip has the recipient at the top.
    [InlineData(
        """{"firstName":"Generous","lastName":"Purchaser","shippingAddress":{"address1":"1 Example St","address2":null,"firstName":"Priya","lastName":"Ramanathan"}}""",
        "Priya Ramanathan"
    )]
    [InlineData(
        """{"shippingAddress":{"firstName":"Priya","lastName":"Ramanathan"},"firstName":"Generous","lastName":"Purchaser"}""",
        "Priya Ramanathan"
    )]
    // One part is used by itself, never filled in from the other name.
    [InlineData(
        """{"firstName":"Generous","lastName":"Purchaser","shippingAddress":{"lastName":"Ramanathan"}}""",
        "Ramanathan"
    )]
    public void The_shipping_name_comes_before_the_buyers(string customer, string expected) =>
        Assert.Equal(expected, Read(customer).CustomerName);

    [Theory]
    [InlineData("null")]
    [InlineData("{}")]
    [InlineData("""{"firstName":" ","lastName":null}""")]
    [InlineData("\"1 Example St\"")]
    [InlineData("""[{"firstName":"Priya"}]""")]
    [InlineData("""{"shippingAddress":{"firstName":"Priya"}}""")]
    public void Without_a_shipping_name_it_is_the_buyers(string shippingAddress) =>
        Assert.Equal(
            "Generous Purchaser",
            Read(
                $$"""{"firstName":"Generous","shippingAddress":{{shippingAddress}},"lastName":"Purchaser"}"""
            ).CustomerName
        );

    [Theory]
    [InlineData("null")]
    [InlineData("{}")]
    [InlineData("""{"firstName":null,"lastName":""}""")]
    [InlineData("""{"firstName":{"value":"Priya"},"lastName":["Ramanathan"]}""")]
    [InlineData("\"Priya Ramanathan\"")]
    [InlineData("42")]
    [InlineData("true")]
    [InlineData("""[{"firstName":"Priya"}]""")]
    public void A_missing_blank_or_odd_name_is_no_name_and_the_order_is_still_read(string customer)
    {
        var order = Read(customer);

        Assert.Null(order.CustomerName);
        Assert.Equal("SYN-0001-A1", order.OrderNumber);
        Assert.Equal(3, order.ProductCount);
    }

    [Fact]
    public void An_order_without_a_customer_has_no_name() =>
        Assert.Null(
            JsonSerializer
                .Deserialize<TcgplayerOrderDetails>("{}", JsonSerializerOptions.Web)!
                .CustomerName
        );

    // Read from a stream with more to come after the customer, as a real response of many orders is:
    // the serializer then hands the converter a reader over part of the JSON.
    private static TcgplayerOrderDetails Read(string customer)
    {
        var rest = new string('x', 100_000);
        using var body = new MemoryStream(
            Encoding.UTF8.GetBytes(
                $$"""{"orderNumber":"SYN-0001-A1","customer":{{customer}},"productCount":3,"rest":"{{rest}}"}"""
            )
        );
        return JsonSerializer.Deserialize<TcgplayerOrderDetails>(body, JsonSerializerOptions.Web)!;
    }
}
