using System.Text.Json;
using System.Text.Json.Serialization;

namespace LootSingles.Infrastructure.Tcgplayer;

/// <summary>
/// Reads an order's <c>customer</c> as only their name: first and last, trimmed and joined by a
/// space, spelled as TCGplayer gives it (026).
/// </summary>
/// <remarks>
/// It walks the tokens itself so that the customer's email never reaches an object, and so that a
/// customer in an unexpected form costs only the name: orders come many to a response.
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
    )
    {
        if (reader.TokenType != JsonTokenType.StartObject)
        {
            reader.TrySkip();
            return null;
        }

        string? firstName = null;
        string? lastName = null;
        while (reader.Read() && reader.TokenType != JsonTokenType.EndObject)
        {
            var isFirstName = reader.ValueTextEquals("firstName"u8);
            var isLastName = reader.ValueTextEquals("lastName"u8);
            reader.Read();
            if (isFirstName)
                firstName = ReadPart(ref reader);
            else if (isLastName)
                lastName = ReadPart(ref reader);
            else
                reader.TrySkip();
        }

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
