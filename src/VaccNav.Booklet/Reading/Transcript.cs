using System.Text.Json.Serialization;

namespace VaccNav.Booklet.Reading;

// What the vision model returns: a verbatim transcription, no interpretation.
// snake_case on purpose: these names are part of the prompt and the JSON schema the model sees.

[JsonConverter(typeof(JsonStringEnumConverter<Legibility>))]
public enum Legibility
{
    [JsonStringEnumMemberName("clear")] Clear,
    [JsonStringEnumMemberName("partial")] Partial,
    [JsonStringEnumMemberName("illegible")] Illegible,
}

/// <summary>A printed sticker label in the product column.</summary>
public sealed record LabelTranscript(
    [property: JsonPropertyName("brand")] string? Brand,
    [property: JsonPropertyName("subtitle")] string? Subtitle,
    [property: JsonPropertyName("lot")] string? Lot,
    [property: JsonPropertyName("exp")] string? Exp);

/// <summary>One table row as written. bbox = [x0, y0, x1, y1], fractions of the page image.</summary>
public sealed record RowTranscript(
    [property: JsonPropertyName("row")] int Row,
    [property: JsonPropertyName("bbox")] double[]? Bbox,
    [property: JsonPropertyName("date_raw")] string? DateRaw,
    [property: JsonPropertyName("product_raw")] string? ProductRaw,
    [property: JsonPropertyName("label")] LabelTranscript? Label,
    [property: JsonPropertyName("notes_raw")] string? NotesRaw,
    [property: JsonPropertyName("stamp")] bool Stamp,
    [property: JsonPropertyName("signature")] bool Signature,
    [property: JsonPropertyName("legibility")] Legibility Legibility)
{
    public bool IsEmpty =>
        string.IsNullOrWhiteSpace(DateRaw) && string.IsNullOrWhiteSpace(ProductRaw) &&
        Label is null or { Brand: null or "", Subtitle: null or "" } && string.IsNullOrWhiteSpace(NotesRaw);
}

/// <summary>One booklet page. birthdate_raw only on the personal-data page; name and address are never read.</summary>
public sealed record PageTranscript(
    [property: JsonPropertyName("page_header")] string? PageHeader,
    [property: JsonPropertyName("birthdate_raw")] string? BirthdateRaw,
    [property: JsonPropertyName("rows")] IReadOnlyList<RowTranscript> Rows);
