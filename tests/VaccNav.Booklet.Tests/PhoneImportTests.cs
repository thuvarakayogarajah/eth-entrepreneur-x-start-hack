using System.Text.Json;
using VaccNav.Booklet.Phone;
using VaccNav.Booklet.Reading;

namespace VaccNav.Booklet.Tests;

/// <summary>The booklet as the mobile app sends it: JSON in, the same analysis as before out.</summary>
public class PhoneImportTests
{
    private static PhoneBooklet FromTruth(string id) =>
        new("test-app 1.0", GroundTruthTests.Load(id).PerfectReads().Select(p => new PhonePage(
            p.Page, p.Transcript.PageHeader, p.Transcript.BirthdateRaw,
            p.Rows.Select(r => new PhoneRow(r.First.Row, r.First.Bbox, r.First.DateRaw, r.First.ProductRaw, r.First.Label,
                r.First.NotesRaw, r.First.Legibility, null)).ToList())).ToList());

    [Theory]
    [MemberData(nameof(GroundTruthTests.Booklets), MemberType = typeof(GroundTruthTests))]
    public void Phone_json_gives_the_same_entries_as_the_reader(string id)
    {
        // Through JSON, exactly as it arrives over the data channel.
        var json = JsonSerializer.Serialize(FromTruth(id), BookletJson.Default.PhoneBooklet);
        var booklet = JsonSerializer.Deserialize(json, BookletJson.Default.PhoneBooklet)!;

        var analyzer = GroundTruthTests.Analyzer();
        var viaPhone = PhoneImport.Analyze(booklet, analyzer, GroundTruthTests.Today);
        // The phone reads each row once: compare with the reader's analysis of a single reading.
        var singleReads = GroundTruthTests.Load(id).PerfectReads()
            .Select(p => p with { Rows = p.Rows.Select(r => r with { Second = null }).ToList() }).ToList();
        var direct = analyzer.Analyze(singleReads, GroundTruthTests.Today, secondPassEnabled: false, model: "x");

        Assert.Equal("test-app 1.0", viaPhone.Model);
        Assert.False(viaPhone.SecondPass);
        Assert.Equal(direct.Birthdate, viaPhone.Birthdate);
        Assert.Equal(direct.MissingVaccines, viaPhone.MissingVaccines);
        Assert.Equal(direct.Entries.Select(e => (e.Id, string.Join(',', e.Antigens), e.Date.Value, string.Join(',', e.Flags))),
            viaPhone.Entries.Select(e => (e.Id, string.Join(',', e.Antigens), e.Date.Value, string.Join(',', e.Flags))));
    }

    [Fact]
    public void Snake_case_fields_are_read()
    {
        const string json = """
            {"app":"Helvaxtia iOS","pages":[{"page":1,"page_header":"Tetanus","birthdate_raw":null,"rows":[
              {"row":1,"date_raw":"12.03.2019","product_raw":"Boostrix","notes_raw":null,"legibility":"clear","crop":"data:image/jpeg;base64,AAAA"}]}]}
            """;
        var booklet = JsonSerializer.Deserialize(json, BookletJson.Default.PhoneBooklet)!;
        var (pages, warnings) = PhoneImport.ToPageReads(booklet);
        var row = Assert.Single(Assert.Single(pages).Rows);
        Assert.Equal("12.03.2019", row.First.DateRaw);
        Assert.Equal("Boostrix", row.First.ProductRaw);
        Assert.Equal(Legibility.Clear, row.First.Legibility);
        Assert.Equal("data:image/jpeg;base64,AAAA", row.Crop);
        Assert.Empty(warnings);
    }

    [Fact]
    public void A_row_image_that_is_not_an_image_data_url_is_dropped_with_a_warning()
    {
        var booklet = new PhoneBooklet(null, [new PhonePage(1, null, null,
            [new PhoneRow(1, null, "1.1.2020", "Boostrix", null, null, Legibility.Clear, "https://example.com/x.jpg")])]);
        var (pages, warnings) = PhoneImport.ToPageReads(booklet);
        Assert.Null(pages[0].Rows[0].Crop);
        Assert.Equal([PhoneImport.CropDropped], warnings);
    }

    [Fact]
    public void Limits_reject_an_empty_or_oversized_booklet()
    {
        Assert.Throws<ArgumentException>(() => PhoneImport.ToPageReads(new PhoneBooklet(null, [])));
        var many = Enumerable.Range(1, PhoneImport.MaxPages + 1).Select(i => new PhonePage(i, null, null, [])).ToList();
        Assert.Throws<ArgumentException>(() => PhoneImport.ToPageReads(new PhoneBooklet(null, many)));
    }

    [Fact]
    public void Long_texts_are_cut_and_pages_numbered_in_order()
    {
        var booklet = new PhoneBooklet(null, [
            new PhonePage(5, null, null, [new PhoneRow(1, null, new string('1', 500), null, null, null, Legibility.Partial, null)]),
            new PhonePage(2, "Hepatitis", null, []),
        ]);
        var (pages, _) = PhoneImport.ToPageReads(booklet);
        Assert.Equal([1, 2], pages.Select(p => p.Page));
        Assert.Equal("Hepatitis", pages[0].Transcript.PageHeader);
        Assert.Equal(PhoneImport.MaxTextLength, pages[1].Rows[0].First.DateRaw!.Length);
    }

    [Fact]
    public void The_result_serialises_in_web_shape()
    {
        var analyzer = GroundTruthTests.Analyzer();
        var result = PhoneImport.Analyze(FromTruth("B1"), analyzer, GroundTruthTests.Today);
        var json = JsonSerializer.Serialize(result, BookletJson.Default.BookletResult);
        Assert.Contains("\"reviewQueue\":", json);
        Assert.Contains("\"precision\":\"day\"", json, StringComparison.OrdinalIgnoreCase);
    }
}
