using System.Text.Json;
using System.Text.Json.Serialization;
using VaccNav.Booklet.Analysis;
using VaccNav.Booklet.Normalize;
using VaccNav.Booklet.Reading;

namespace VaccNav.Booklet.Phone;

// What the mobile app sends over the direct connection (docs/phone-handoff.md): the booklet as transcribed on the
// phone, page by page, in the same snake_case shape the reader used (PageTranscript / RowTranscript), plus an optional
// image of each row for the review screen. The web app collects the pages and analyses them here, in the browser.

/// <summary>One table row as written on the phone. crop: optional data URL (JPEG, PNG or WebP) of the row.</summary>
public sealed record PhoneRow(
    [property: JsonPropertyName("row")] int Row,
    [property: JsonPropertyName("bbox")] double[]? Bbox,
    [property: JsonPropertyName("date_raw")] string? DateRaw,
    [property: JsonPropertyName("product_raw")] string? ProductRaw,
    [property: JsonPropertyName("label")] LabelTranscript? Label,
    [property: JsonPropertyName("notes_raw")] string? NotesRaw,
    [property: JsonPropertyName("legibility")] Legibility Legibility,
    [property: JsonPropertyName("crop")] string? Crop);

/// <summary>One booklet page. birthdate_raw only on the personal-data page; name and address are never sent.</summary>
public sealed record PhonePage(
    [property: JsonPropertyName("page")] int Page,
    [property: JsonPropertyName("page_header")] string? PageHeader,
    [property: JsonPropertyName("birthdate_raw")] string? BirthdateRaw,
    [property: JsonPropertyName("rows")] IReadOnlyList<PhoneRow> Rows);

/// <summary>The whole booklet. app: name and version of the sending app (shown as the source of the reading).</summary>
public sealed record PhoneBooklet(
    [property: JsonPropertyName("app")] string? App,
    [property: JsonPropertyName("pages")] IReadOnlyList<PhonePage> Pages);

/// <summary>Turns the phone's pages into the analyzer's input and runs the fixed-logic analysis.</summary>
public static class PhoneImport
{
    public const int MaxPages = 40;
    public const int MaxRowsPerPage = 60;
    public const int MaxTextLength = 200;
    /// <summary>A row image larger than this (as a data URL) is dropped; the entry stays, without its picture.</summary>
    public const int MaxCropChars = 400_000;
    public const string CropDropped = "CROP_DROPPED";

    private static readonly string[] CropPrefixes = ["data:image/jpeg;base64,", "data:image/png;base64,", "data:image/webp;base64,"];

    /// <summary>
    /// Analyses the transcribed booklet: dates, products, plausibility and impact (BookletAnalyzer). The phone reads
    /// every row once, so each entry is "read once" and goes to review when it could change the result.
    /// </summary>
    public static BookletResult Analyze(PhoneBooklet booklet, BookletAnalyzer analyzer, DateOnly today)
    {
        var (pages, warnings) = ToPageReads(booklet);
        var app = Clean(booklet.App) ?? "phone";
        var result = analyzer.Analyze(pages, today, secondPassEnabled: false, model: app);
        return warnings.Count == 0 ? result : result with { Warnings = [.. result.Warnings, .. warnings] };
    }

    /// <summary>Validates and converts; limits keep a broken or hostile sender from flooding the page.</summary>
    public static (IReadOnlyList<PageRead> Pages, IReadOnlyList<string> Warnings) ToPageReads(PhoneBooklet booklet)
    {
        if (booklet.Pages is not { Count: > 0 }) throw new ArgumentException("The booklet has no pages.");
        if (booklet.Pages.Count > MaxPages) throw new ArgumentException($"At most {MaxPages} pages.");
        var warnings = new List<string>();
        var pages = new List<PageRead>();
        foreach (var (p, index) in booklet.Pages.OrderBy(p => p.Page).Select((p, i) => (p, i)))
        {
            var rows = p.Rows ?? [];
            if (rows.Count > MaxRowsPerPage) throw new ArgumentException($"At most {MaxRowsPerPage} rows per page.");
            var number = index + 1;
            var reads = rows.Select(r =>
            {
                var crop = r.Crop;
                if (crop is not null && (crop.Length > MaxCropChars || !CropPrefixes.Any(crop.StartsWith)))
                {
                    crop = null;
                    if (!warnings.Contains(CropDropped)) warnings.Add(CropDropped);
                }
                var label = r.Label is null ? null
                    : new LabelTranscript(Clean(r.Label.Brand), Clean(r.Label.Subtitle), Clean(r.Label.Lot), Clean(r.Label.Exp));
                var transcript = new RowTranscript(r.Row, r.Bbox, Clean(r.DateRaw), Clean(r.ProductRaw), label, Clean(r.NotesRaw), r.Legibility);
                return new RowRead(transcript, null, crop);
            }).ToList();
            var transcriptPage = new PageTranscript(Clean(p.PageHeader), Clean(p.BirthdateRaw), reads.Select(r => r.First).ToList());
            pages.Add(new PageRead(number, number, "single", transcriptPage, reads));
        }
        return (pages, warnings);
    }

    private static string? Clean(string? s)
    {
        if (string.IsNullOrWhiteSpace(s)) return null;
        s = s.Trim();
        return s.Length > MaxTextLength ? s[..MaxTextLength] : s;
    }
}

/// <summary>
/// Compile-time JSON for everything the web app exchanges with the booklet module (no reflection, so it also runs
/// trimmed in WebAssembly). Web defaults: camelCase out, case-insensitive in; the phone's snake_case names are explicit.
/// </summary>
[JsonSourceGenerationOptions(JsonSerializerDefaults.Web)]
[JsonSerializable(typeof(PhoneBooklet))]
[JsonSerializable(typeof(BookletResult))]
[JsonSerializable(typeof(ConfirmRequest))]
[JsonSerializable(typeof(ConfirmResult))]
[JsonSerializable(typeof(IReadOnlyList<ProductSuggestion>))]
public sealed partial class BookletJson : JsonSerializerContext;
