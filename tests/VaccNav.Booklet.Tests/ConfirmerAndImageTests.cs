using VaccNav.Booklet.Imaging;
using VaccNav.Booklet.Reading;
using VaccNav.Engine.History;

namespace VaccNav.Booklet.Tests;

public class ConfirmerTests
{
    private static readonly DateOnly Today = new(2026, 12, 5);

    private static ConfirmedEntry Entry(string id, DateOnly? date, params string[] antigens) =>
        new(id, true, date, DatePrecision.Day, antigens, "Test", null, false, Provenance.Original);

    [Fact]
    public void Combination_vaccine_gives_one_dose_per_antigen()
    {
        var r = BookletConfirmer.Confirm(new ConfirmRequest(new DateOnly(1981, 1, 23),
            [Entry("p2r6", new DateOnly(2006, 9, 14), "diphtheria", "tetanus", "pertussis", "polio")]), Today);
        Assert.Empty(r.Problems);
        Assert.Equal(4, r.History.Doses.Count);
        Assert.All(r.History.Doses, d => Assert.Equal("p2r6", d.SourceEntryId));
        // For the counter: one dTpa-IPV dose is one dose of the diphtheria-tetanus-pertussis booster.
        var c = Assert.Single(r.Counter);
        Assert.Equal(("dtp_booster", new DateOnly(2006, 9, 14), "p2r6"), (c.Vaccine, c.Date, c.EntryId));
    }

    [Fact]
    public void Non_core_vaccines_stay_in_the_history_but_not_on_the_counter()
    {
        var r = BookletConfirmer.Confirm(new ConfirmRequest(null,
        [
            Entry("cholera", new DateOnly(2013, 6, 1), "cholera") with { Precision = DatePrecision.Month },
            Entry("flu", new DateOnly(2025, 10, 20), "influenza"),
        ]), Today);
        Assert.Equal(2, r.History.Doses.Count);
        Assert.Equal(["flu"], r.Counter.Select(d => d.EntryId));
    }

    [Fact]
    public void Unusable_entries_are_reported_not_guessed()
    {
        var r = BookletConfirmer.Confirm(new ConfirmRequest(new DateOnly(1981, 1, 23),
        [
            Entry("a", null, "tetanus"),
            Entry("b", new DateOnly(2010, 1, 1)),
            Entry("c", new DateOnly(2010, 1, 1), "brandname"),
            Entry("d", new DateOnly(2027, 1, 1), "tetanus"),
            Entry("e", new DateOnly(1970, 1, 1), "tetanus"),
            Entry("f", new DateOnly(2010, 1, 1), "tetanus") with { Include = false },
        ]), Today);
        Assert.Empty(r.History.Doses);
        Assert.Equal(
            ["a:DATE_MISSING", "b:ANTIGENS_MISSING", "c:ANTIGEN_UNKNOWN", "d:DATE_IN_FUTURE", "e:DATE_BEFORE_BIRTH"],
            r.Problems.Select(p => $"{p.EntryId}:{p.Code}"));
    }
}

public class ImageTests
{
    private static string Photo(string name) => Path.Combine(AppContext.BaseDirectory, "booklets", name);

    public static TheoryData<string> Photos => new(
        Directory.Exists(Path.Combine(AppContext.BaseDirectory, "booklets"))
            ? Directory.GetFiles(Path.Combine(AppContext.BaseDirectory, "booklets"), "*.jpg").Select(Path.GetFileName).OfType<string>()
            : []);

    [Theory]
    [MemberData(nameof(Photos))]
    public void Spread_is_split_near_the_middle(string file)
    {
        using var stream = File.OpenRead(Photo(file));
        using var image = ImagePrep.Prepare(stream);
        Assert.InRange(image.Width, 1900, 2100); // within 5 % of the target width it is not rescaled

        var fold = ImagePrep.FindFold(image);
        Assert.NotNull(fold);
        Assert.InRange(fold!.Value / (double)image.Width, 0.42, 0.58);

        var pages = ImagePrep.SplitSpread(image, 1);
        try
        {
            Assert.Equal(["left", "right"], pages.Select(p => p.Side));
            Assert.All(pages, p => Assert.True(p.Image.Width < image.Width * 0.62));
        }
        finally
        {
            foreach (var p in pages) p.Dispose();
        }
    }

    [Fact]
    public void Row_crop_is_enlarged_and_bad_boxes_are_ignored()
    {
        using var stream = File.OpenRead(Photo("B2_Rochat_p1-2.jpg"));
        using var image = ImagePrep.Prepare(stream);
        using var crop = ImagePrep.CropRow(image, [0.5, 0.3, 0.9, 0.4]);
        Assert.NotNull(crop);
        Assert.True(crop!.Width > 0.4 * image.Width);
        Assert.Null(ImagePrep.CropRow(image, [0.5, 0.3]));
        Assert.Null(ImagePrep.CropRow(image, [0.5, 0.3, 0.5, 0.3]));
        Assert.NotEmpty(ImagePrep.ToJpeg(crop));
    }

    [Fact]
    public void Bbox_on_the_0_to_1000_scale_is_accepted()
    {
        // As qwen3-vl:4b-instruct answered for Meier's first row; before, every such crop was empty (no second reading).
        Assert.Equal([0.038, 0.154, 0.778, 0.278], ImagePrep.NormalizeBbox([38, 154, 778, 278])!, new ToleranceComparer());
        Assert.Equal([0.5, 0.3, 0.9, 0.4], ImagePrep.NormalizeBbox([0.5, 0.3, 0.9, 0.4])!);
        Assert.Equal(1.0, ImagePrep.NormalizeBbox([38, 883, 778, 1004])![3]);
        Assert.Null(ImagePrep.NormalizeBbox([38, 154, 1778, 278]));
        Assert.Null(ImagePrep.NormalizeBbox([-5, 154, 778, 278]));

        using var stream = File.OpenRead(Photo("B2_Rochat_p1-2.jpg"));
        using var image = ImagePrep.Prepare(stream);
        using var crop = ImagePrep.CropRow(image, [500, 300, 900, 400]);
        Assert.NotNull(crop);
        Assert.True(crop!.Width > 0.4 * image.Width);
    }

    [Fact]
    public void Review_box_is_widened_by_whole_box_heights_and_stays_on_the_page()
    {
        Assert.Equal([0.1, 0.3, 0.9, 0.7], ImagePrep.Widen([0.1, 0.4, 0.9, 0.6], 0.5), new ToleranceComparer());
        Assert.Equal([0.1, 0.0, 0.9, 1.0], ImagePrep.Widen([0.1, 0.1, 0.9, 0.9], 2));
    }

    private sealed class ToleranceComparer : IEqualityComparer<double>
    {
        public bool Equals(double a, double b) => Math.Abs(a - b) < 1e-9;
        public int GetHashCode(double d) => 0;
    }

    [Fact]
    public void Ollama_must_be_local()
    {
        OllamaVisionReader.EnsureLocal("http://localhost:11434");
        OllamaVisionReader.EnsureLocal("http://127.0.0.1:11434");
        OllamaVisionReader.EnsureLocal("http://host.docker.internal:11434");
        Assert.Throws<InvalidOperationException>(() => OllamaVisionReader.EnsureLocal("https://api.example.com"));
        Assert.Throws<InvalidOperationException>(() => OllamaVisionReader.EnsureLocal("http://192.168.1.20:11434"));
    }

    [Theory]
    [InlineData("%PDF-1.7\n", "pdf")]
    [InlineData("\0\0\0\u0018ftypheic\0\0\0\0", "heic")]
    [InlineData("\0\0\0\u0018ftypmif1\0\0\0\0", "heic")]
    [InlineData("\0\0\0\u0018ftypisom\0\0\0\0", null)]
    [InlineData("\xFF\xD8\xFF\xE0", null)]
    public void Pdf_and_heic_are_recognised_for_a_clear_message(string head, string? expected) =>
        Assert.Equal(expected, ImagePrep.UnsupportedFormat(head.Select(c => (byte)c).ToArray()));

    [Fact]
    public void Schemas_require_every_field() =>
        Assert.Contains("\"birthdate_raw\"", Prompts.PageSchema().ToJsonString());
}
