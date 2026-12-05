using System.Text.RegularExpressions;

namespace VaccNav.Engine.Tests;

/// <summary>Every quoted passage must appear word for word on the cited page of the extracted document text.</summary>
public partial class PassageTests
{
    public static TheoryData<string> Keys() => [.. TestData.Rules.PassageKeys];

    [Theory]
    [MemberData(nameof(Keys))]
    public void Passage_appears_verbatim_on_the_cited_page(string key)
    {
        var p = TestData.Rules.Passage(key);
        var page = Page(p.Doc, p.Page);
        Assert.Contains(Normalize(p.Passage), Normalize(page));
    }

    private static string Page(string doc, int page)
    {
        var text = File.ReadAllText(Path.Combine(TestData.DataDir, "text", $"{doc}.md"));
        var parts = PageHeader().Split(text);
        for (var i = 1; i + 1 < parts.Length; i += 2)
        {
            if (int.Parse(parts[i]) == page) return parts[i + 1];
        }
        throw new InvalidOperationException($"{doc} has no page {page}");
    }

    private static string Normalize(string s) => Whitespace().Replace(s.Replace("­", "").Replace(' ', ' '), " ").Trim();

    [GeneratedRegex(@"^## Page (\d+)\s*$", RegexOptions.Multiline)]
    private static partial Regex PageHeader();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Whitespace();
}
