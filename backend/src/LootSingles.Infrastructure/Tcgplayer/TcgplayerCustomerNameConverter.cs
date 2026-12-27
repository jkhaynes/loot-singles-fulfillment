using System.Text.Json;
using System.Text.Json.Serialization;

namespace LootSingles.Infrastructure.Tcgplayer;

/// <summary>
/// Reads an order's <c>customer</c> as only a name: the one in its <c>shippingAddress</c>, which is
/// at the top of the packing slip pickers match against, or the buyer's when there is none. First
/// and last are trimmed and joined by a space, spelled as TCGplayer gives them (026).
/// </summary>
/// <remarks>
/// It walks the tokens itself so that the customer's email and address never reach an object, and
/// so that a customer in an unexpected form costs only the name: orders come many to a response.
/// It skips with <c>TrySkip</c> because <c>Skip</c> throws while more of a streamed response is still
/// to come. The serializer has the whole customer in hand before it calls this, so the skip
/// always completes.
/// </remarks>
public sealed class TcgplayerCustomerNameConverter : JsonConverter<string?>
{
    public override string? Read(
        ref Utf8JsonReader reader,
        Type typeToConvert,
        JsonSerializerOptions options
    ) => ReadName(ref reader, isAddress: false);

    // A customer and an address both have a firstName and a lastName; only a customer has an address.
    private static string? ReadName(ref Utf8JsonReader reader, bool isAddress)
    {
        if (reader.TokenType != JsonTokenType.StartObject)
        {
            reader.TrySkip();
            return null;
        }

        string? firstName = null;
        string? lastName = null;
        string? shippingName = null;
        while (reader.Read() && reader.TokenType != JsonTokenType.EndObject)
        {
            var isFirstName = reader.ValueTextEquals("firstName"u8);
            var isLastName = reader.ValueTextEquals("lastName"u8);
            var isShippingAddress = !isAddress && reader.ValueTextEquals("shippingAddress"u8);
            reader.Read();
            if (isFirstName)
                firstName = ReadPart(ref reader);
            else if (isLastName)
                lastName = ReadPart(ref reader);
            else if (isShippingAddress)
                shippingName = ReadName(ref reader, isAddress: true);
            else
                reader.TrySkip();
        }

        if (shippingName is not null)
            return shippingName;

        var name = $"{firstName} {lastName}".Trim();
        return name.Length == 0 ? null : name;
    }

    private static string? ReadPart(ref Utf8JsonReader reader)
    {
        if (reader.TokenType != JsonTokenType.String)
        {
            reader.TrySkip();
            return null;
        }

        try
        {
            return reader.GetString()!.Trim();
        }
        catch (InvalidOperationException)
        {
            // Not valid text, such as a name cut off in the middle of an emoji.
            return null;
        }
    }

    public override void Write(
        Utf8JsonWriter writer,
        string? value,
        JsonSerializerOptions options
    ) => throw new NotSupportedException("TCGplayer orders are only read.");
}
