using VaccNav.Booklet.Analysis;
using VaccNav.Booklet.Reading;
using VaccNav.Engine.History;

namespace VaccNav.Booklet.Tests;

public class AnalyzerTests
{
    private static readonly DateOnly Today = GroundTruthTests.Today;

    private static RowTranscript Row(int n, string? date, string? product, LabelTranscript? label = null, string? notes = null,
        Legibility legibility = Legibility.Clear) =>
        new(n, [0.05, 0.1 * n, 0.95, 0.1 * n + 0.08], date, product, label, notes, true, true, legibility);

    private static PageRead Page(int page, string? header, params (RowTranscript First, RowTranscript? Second)[] rows) =>
        new(page, 1, "right", new PageTranscript(header, null, rows.Select(r => r.First).ToList()),
            rows.Select(r => new RowRead(r.First, r.Second, null)).ToList());

    private static PageRead Personal(string birth) => new(1, 1, "left", new PageTranscript("Impfausweis", birth, []), []);

    private static BookletResult Analyze(IHistoryEvaluator? evaluator = null, bool secondPass = true, params PageRead[] pages) =>
        new BookletAnalyzer(ProductCatalogTests.Catalog, evaluator ?? new CoreVaccineFingerprint(), new BookletOptions())
            .Analyze(pages, Today, secondPass, "test");

    [Fact]
    public void Readings_that_differ_need_review_and_offer_both()
    {
        var first = Row(1, "3.4.15", "FSME Immun");
        var second = Row(1, "8.4.15", "FSME Immun");
        var r = Analyze(null, true, Personal("14.03.1992"), Page(4, "FSME", (first, second)));
        var e = Assert.Single(r.Entries);

        Assert.Equal(EntryConfidence.NeedsReview, e.Confidence);
        Assert.Contains(Flags.ReadingsDiffer, e.Flags);
        Assert.Contains(Flags.DateAmbiguous, e.Flags);
        Assert.Null(e.Date.Value);
        Assert.Equal([new DateOnly(2015, 4, 3), new DateOnly(2015, 4, 8)], e.Date.Candidates.Select(c => c.Date));
        Assert.Single(e.Alternatives);
        Assert.Equal(Impact.ImpactsResult, e.Impact);
        Assert.Equal(["p4r1"], r.ReviewQueue);
    }

    [Fact]
    public void Same_reading_twice_is_high_confidence()
    {
        var row = Row(1, "3.4.15", "FSME Immun");
        var e = Assert.Single(Analyze(null, true, Personal("14.03.1992"), Page(4, "FSME", (row, row))).Entries);
        Assert.Equal(EntryConfidence.High, e.Confidence);
        Assert.Equal(Impact.None, e.Impact);
        Assert.Empty(e.Flags);
    }

    [Fact]
    public void Handwriting_read_once_is_not_trusted_but_a_label_is()
    {
        var hand = Row(1, "3.4.15", "FSME Immun");
        var label = Row(2, "08.05.2015", null, new LabelTranscript("FSME-Immun 0,5 ml", "Erwachsene", "VR2Q41", "08.2016"));
        var r = Analyze(null, false, Personal("14.03.1992"), Page(4, "FSME", (hand, null), (label, null)));
        Assert.Contains(Flags.SinglePass, r.Entries[0].Flags);
        Assert.Equal(EntryConfidence.NeedsReview, r.Entries[0].Confidence);
        Assert.Equal(EntryConfidence.High, r.Entries[1].Confidence);
    }

    [Fact]
    public void Uncertain_entry_that_touches_no_core_vaccine_does_not_block()
    {
        var first = Row(1, "14.6.2004", "Engerix-B");
        var second = Row(1, "14.8.2004", "Engerix-B");
        var r = Analyze(null, true, Personal("14.03.1992"), Page(5, "Andere Impfungen", (first, second)));
        var e = Assert.Single(r.Entries);
        Assert.Equal(EntryConfidence.NeedsReview, e.Confidence);
        Assert.Equal(Impact.NoImpact, e.Impact);
        Assert.Empty(r.ReviewQueue);
    }

    /// <summary>An engine that says "TBE booster due" whatever the TBE dates (as for Meier's "19/1.16").</summary>
    private sealed class TbeAlwaysDue : IHistoryEvaluator
    {
        public string Fingerprint(VaccinationHistory history, DateOnly today) => "tbe=due";
    }

    [Fact]
    public void With_a_real_evaluator_an_ambiguous_date_that_changes_nothing_does_not_block()
    {
        var row = Row(3, "19/1.16", "FSME Immun");
        var r = Analyze(new TbeAlwaysDue(), true, Personal("14.03.1992"), Page(4, "FSME", (row, row)));
        var e = Assert.Single(r.Entries);
        Assert.Contains(Flags.DateAmbiguous, e.Flags);
        Assert.Equal(Impact.NoImpact, e.Impact);
        Assert.Empty(r.ReviewQueue);
    }

    [Fact]
    public void Label_expiry_written_as_vaccination_date_is_flagged()
    {
        var row = Row(1, "15.06.2006", null, new LabelTranscript("Td-pur", "Diphtérie-Tétanos", "4402312C", "06.2006"));
        var e = Assert.Single(Analyze(null, true, Personal("02.08.1959"), Page(2, "Diphtérie · Tétanos", (row, row))).Entries);
        Assert.Contains(Flags.DateEqualsLabelExp, e.Flags);
        Assert.Equal(EntryConfidence.NeedsReview, e.Confidence);
    }

    [Fact]
    public void Future_and_before_birth_dates_are_flagged()
    {
        var future = Row(1, "03.11.2027", "Vaxigrip");
        var early = Row(2, "03.11.1950", "Vaxigrip");
        var r = Analyze(null, true, Personal("02.08.1959"), Page(3, "Grippe", (future, future), (early, early)));
        Assert.Contains(Flags.DateInFuture, r.Entries[0].Flags);
        Assert.Contains(Flags.DateBeforeBirth, r.Entries[1].Flags);
    }

    [Fact]
    public void Same_antigen_twice_within_days_is_flagged()
    {
        var a = Row(1, "03.11.2025", "Vaxigrip");
        var b = Row(2, "06.11.2025", "Vaxigrip Tetra");
        var r = Analyze(null, true, Personal("02.08.1959"), Page(3, "Grippe", (a, a), (b, b)));
        Assert.All(r.Entries, e => Assert.Contains(Flags.ShortInterval, e.Flags));
    }

    [Fact]
    public void Page_header_is_a_hint_never_the_mapping()
    {
        var spikevax = Row(3, "03.11.2025", "Spikevax");
        var e = Assert.Single(Analyze(null, true, Personal("02.08.1959"), Page(3, "Grippe saisonnière (influenza)", (spikevax, spikevax))).Entries);
        Assert.Equal(["covid19"], e.Antigens);
        Assert.Contains(Flags.PageHeaderMismatch, e.Flags);
    }

    [Fact]
    public void Unknown_product_has_no_antigens_and_blocks()
    {
        var row = Row(5, "?.06.2013", "Dukor.. 2x", legibility: Legibility.Partial);
        var r = Analyze(null, true, Personal("23.01.1981"), Page(4, "Andere Impfungen", (row, row)));
        var e = Assert.Single(r.Entries);
        Assert.Empty(e.Antigens);
        Assert.Contains(Flags.ProductUnknown, e.Flags);
        Assert.Equal(Impact.ImpactsResult, e.Impact);
        // Offered as a one-click choice in the review, never applied.
        Assert.Equal("Dukoral", Assert.Single(e.Suggestions).Product);
    }

    [Fact]
    public void Unreadable_birthdate_is_reported()
    {
        var r = Analyze(null, true, Personal("?3.01.1981"));
        Assert.Equal("needs_review", r.Birthdate.Confidence);
        Assert.Contains("BIRTHDATE_UNCERTAIN", r.Warnings);
    }

    [Fact]
    public void Empty_rows_are_skipped()
    {
        var empty = Row(8, null, null);
        Assert.Empty(Analyze(null, true, Personal("02.08.1959"), Page(3, "Grippe", (empty, empty))).Entries);
    }

    // ------------------------------------------------------------------ selective second pass

    private static readonly LabelTranscript FsmeLabel = new("FSME-Immun 0,5 ml", "Erwachsene", "VR2Q41", "08.2016");

    [Fact]
    public void Clear_label_row_is_trusted_after_one_reading()
    {
        var row = Row(2, "08.05.2015", null, FsmeLabel);
        Assert.True(RowInterpreter.TrustedAfterOneReading(row, ProductCatalogTests.Catalog, Today));

        // And the analyzer accepts it without a second reading, so skipping the call changes nothing.
        var e = Assert.Single(Analyze(null, true, Personal("14.03.1992"), Page(4, "FSME", (row, null))).Entries);
        Assert.Equal(EntryConfidence.High, e.Confidence);
    }

    [Theory]
    [InlineData("3.4.15", "FSME Immun", Legibility.Clear)]     // handwriting: always read twice
    [InlineData("08.05.2015", null, Legibility.Partial)]       // label, but partly illegible
    [InlineData("?.05.2015", null, Legibility.Clear)]          // label, but date has a question mark
    [InlineData(null, null, Legibility.Clear)]                 // label, but no date
    [InlineData("05.2015", null, Legibility.Clear)]            // label, but only month precision
    public void Uncertain_rows_are_read_twice(string? date, string? product, Legibility legibility)
    {
        var row = Row(1, date, product, product is null ? FsmeLabel : null, legibility: legibility);
        Assert.False(RowInterpreter.TrustedAfterOneReading(row, ProductCatalogTests.Catalog, Today));
    }

    [Fact]
    public void Patient_reported_label_row_is_read_twice()
    {
        var row = Row(1, "08.05.2015", null, FsmeLabel, notes: "lt. Pat");
        Assert.False(RowInterpreter.TrustedAfterOneReading(row, ProductCatalogTests.Catalog, Today));
    }
}
