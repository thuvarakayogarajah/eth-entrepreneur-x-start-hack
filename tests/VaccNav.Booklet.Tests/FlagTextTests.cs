using System.Reflection;
using System.Text.Json.Nodes;

namespace VaccNav.Booklet.Tests;

/// <summary>R4.6: every flag the reader can set has a one-sentence reason in every UI language (no raw codes shown).</summary>
public class FlagTextTests
{
    public static TheoryData<string> Languages => new() { "de", "fr", "en", "it" };

    private static JsonNode Locale(string lang) =>
        JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "locales", $"{lang}.json")))!;

    [Theory]
    [MemberData(nameof(Languages))]
    public void Every_flag_has_a_reason(string lang)
    {
        var flags = typeof(Flags).GetFields(BindingFlags.Public | BindingFlags.Static)
            .Where(f => f.IsLiteral && f.FieldType == typeof(string))
            .Select(f => (string)f.GetRawConstantValue()!)
            .ToList();
        Assert.NotEmpty(flags);
        var texts = Locale(lang)["booklet"]!["flag"]!.AsObject();
        Assert.All(flags, f => Assert.False(string.IsNullOrWhiteSpace(texts[f]?.GetValue<string>()), $"{lang}: no reason for {f}"));
    }

    [Theory]
    [MemberData(nameof(Languages))]
    public void Every_warning_and_page_status_has_a_text(string lang)
    {
        var l = Locale(lang);
        foreach (var status in Enum.GetNames<PageStatus>().Where(s => s != nameof(PageStatus.Read)))
            Assert.NotNull(l["booklet"]!["pages"]![status]);
        // BIRTHDATE_UNCERTAIN, PAGE_UNREADABLE and READ_TIMEOUT are shown by the birth date and the pages block.
        Assert.NotNull(l["booklet"]!["review"]!["birthHint"]);
        Assert.NotNull(l["r"]!["whereToCheck"]);
    }
}
