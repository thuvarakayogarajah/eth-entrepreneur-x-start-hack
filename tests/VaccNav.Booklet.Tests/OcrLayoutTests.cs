using VaccNav.Booklet.Reading;

namespace VaccNav.Booklet.Tests;

/// <summary>Layout rules of the OCR reader, on text lines placed as RapidOCR found them on B1 page 2 (852 × 1200 px).</summary>
public class OcrLayoutTests
{
    private static OcrBlock B(string text, double x0, double y0, double x1, double y1, double conf = 0.9) => new(text, x0, y0, x1, y1, conf);

    private static readonly OcrBlock[] Header =
    [
        B("Diphtherie · Tetanus · Pertussis · Poliomyelitis", 53, 119, 548, 186),
        B("Stempel und Unterschrift", 440, 190, 582, 225),
        B("Impfstoff / Handelsname / Ch.-B.", 190, 199, 373, 237),
        B("Datum", 62, 218, 113, 245),
    ];

    private static PageTranscript Read(params OcrBlock[] cells) => OcrLayout.ToTranscript([.. Header, .. cells], 852, 1200);

    [Fact]
    public void Rows_follow_the_dates_and_stamps_are_ignored()
    {
        var page = Read(
            B("Dr. med. R. Hohlweg", 457, 221, 627, 282),
            B("DiTePer + Polio", 200, 371, 379, 410),
            B("20.8.92", 65, 382, 158, 431),
            B("STP-Polio", 198, 562, 326, 606),
            B("511.93", 67, 575, 143, 620));
        Assert.Equal("Diphtherie · Tetanus · Pertussis · Poliomyelitis", page.PageHeader);
        Assert.Equal([("20.8.92", "DiTePer + Polio"), ("511.93", "STP-Polio")], page.Rows.Select(r => (r.DateRaw, r.ProductRaw)));
        Assert.All(page.Rows, r => Assert.DoesNotContain("Hohlweg", r.ProductRaw));
    }

    [Fact]
    public void Sticker_lines_make_a_label_and_the_barcode_and_footer_are_dropped()
    {
        var page = Read(
            B("Boostrix®", 202, 849, 294, 891),
            B("22.05.2017", 70, 868, 186, 905),
            B("dTpa", 205, 878, 248, 906),
            B("Lot: AC378514BA", 203, 887, 310, 922),
            B("0474861373546", 355, 897, 427, 925),
            B("EXP:11.2018", 204, 904, 289, 936),
            B("FICTIONAL - START Hack League Zurich 2026 - not a real document", 60, 1030, 411, 1063));
        var row = Assert.Single(page.Rows);
        Assert.Equal("22.05.2017", row.DateRaw);
        Assert.Equal(new LabelTranscript("Boostrix®", "dTpa", "AC378514BA", "11.2018"), row.Label);
        Assert.Null(row.ProductRaw);
    }

    [Fact]
    public void A_product_far_from_every_date_is_its_own_row_without_date()
    {
        // Never merged into the neighbouring entry, where it would add its vaccine to that date.
        var page = Read(
            B("Td", 192, 375, 248, 425),
            B("14.5.84", 59, 380, 171, 434),
            B("Revaxis", 200, 480, 290, 520),
            B("16.03.2010", 70, 680, 198, 724),
            B("dT-IPV", 210, 677, 261, 706));
        Assert.Equal([("14.5.84", "Td"), (null, "Revaxis"), ("16.03.2010", "dT-IPV")], page.Rows.Select(r => (r.DateRaw, r.ProductRaw)));
    }

    [Fact]
    public void Low_confidence_marks_the_row_partly_illegible_and_bbox_is_a_fraction()
    {
        var row = Assert.Single(Read(B("SiTePer + Potio", 199, 260, 378, 302, conf: 0.2), B("16.6.92", 64, 275, 150, 323)).Rows);
        Assert.Equal(Legibility.Partial, row.Legibility);
        Assert.All(row.Bbox!, v => Assert.InRange(v, 0, 1));
    }

    [Fact]
    public void Personal_page_gives_the_birthdate_and_no_rows()
    {
        var page = OcrLayout.ToTranscript(
        [
            B("Impfausweis · Certificat de vaccination", 163, 151, 794, 216),
            B("Hardstrasse 117", 351, 542, 551, 589),
            B("14.03.1992", 350, 418, 492, 467),
            B("Geburtsdatum", 167, 430, 267, 467),
        ], 835, 1200);
        Assert.Equal("14.03.1992", page.BirthdateRaw);
        Assert.Empty(page.Rows);
    }

    [Fact]
    public void Dates_without_a_table_header_make_the_page_unreadable_not_empty() =>
        Assert.Throws<OcrLayoutException>(() => OcrLayout.ToTranscript(
            [B("DiTePer + Polio", 200, 371, 379, 410), B("20.8.92", 65, 382, 158, 431)], 852, 1200));
}
