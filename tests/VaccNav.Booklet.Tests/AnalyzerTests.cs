using VaccNav.Booklet.Analysis;
using VaccNav.Booklet.Reading;
using VaccNav.Engine.History;

namespace VaccNav.Booklet.Tests;

public class AnalyzerTests
{
    private static readonly DateOnly Today = GroundTruthTests.Today;

    private static RowTranscript Row(int n, string? date, string? product, LabelTranscript? label = null, string? notes = null,
        Legibility legibility = Legibility.Clear) =>
        new(n, [0.05, 0.1 * n, 0.95, 0.1 * n + 0.08], date, product, label, notes, legibility);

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
    public void Read_once_clean_rows_are_sure_but_any_doubt_is_still_asked()
    {
        // Decided by the team: a clean row read once by the phone counts as sure (read once is information only).
        // Accepted risk: a clear-looking but misread date (B3 "12.4.99" read as "12.9.99") is not checked.
        var hand = Row(1, "3.4.15", "FSME Immun");
        var label = Row(2, "08.05.2015", null, new LabelTranscript("FSME-Immun 0,5 ml", "Erwachsene", "VR2Q41", "08.2016"));
        // Decided by the team: "partly illegible" alone is information only. Whatever was hard to read and matters has
        // its own flag; a row whose date and vaccine came out clean is not asked again.
        var partly = Row(3, "12.4.21", "FSME Immun", legibility: Legibility.Partial);
        var unclear = Row(4, "12.?.21", "FSME Immun", legibility: Legibility.Partial);
        var r = Analyze(null, false, Personal("14.03.1992"), Page(4, "FSME", (hand, null), (label, null), (partly, null), (unclear, null)));
        Assert.All(r.Entries.Take(3), e =>
        {
            Assert.Contains(Flags.SinglePass, e.Flags);
            Assert.Equal(EntryConfidence.High, e.Confidence);
            Assert.Equal(Impact.None, e.Impact);
        });
        Assert.Contains(Flags.PartlyIllegible, r.Entries[2].Flags);
        var asked = r.Entries[3];
        Assert.Contains(Flags.DatePartial, asked.Flags);
        Assert.Equal(EntryConfidence.NeedsReview, asked.Confidence);
        Assert.Equal(Impact.ImpactsResult, asked.Impact); // TBE is a core vaccine: the pharmacist must confirm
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
    public void A_stamp_read_as_a_label_does_not_hide_the_handwritten_vaccine()
    {
        // Seen with qwen3-vl:4b-instruct on B1: the doctor's stamp reported as a label, next to handwritten "MMR".
        var stamp = new LabelTranscript("Dr. med. R. Hohlweg", "Kinder- und Jugendmedizin FMH", "?", "?");
        var row = Row(2, "12.9.97", "MMR", stamp);
        var e = Assert.Single(Analyze(null, true, Personal("14.03.1992"), Page(3, "Masern · Mumps · Röteln", (row, row))).Entries);
        Assert.Equal(["measles", "mumps", "rubella"], e.Antigens.Order());
        Assert.Equal(EntrySource.Handwriting, e.Source);
        Assert.DoesNotContain(Flags.ProductUnknown, e.Flags);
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
        // "Encé.." starts both Encepur (TBE) and Encéphalite japonaise: really unsure, so the pharmacist is asked.
        var row = Row(5, "?.06.2013", "Encé..", legibility: Legibility.Partial);
        var r = Analyze(null, true, Personal("23.01.1981"), Page(4, "Andere Impfungen", (row, row)));
        var e = Assert.Single(r.Entries);
        Assert.Empty(e.Antigens);
        Assert.Contains(Flags.ProductUnknown, e.Flags);
        Assert.Equal(Impact.ImpactsResult, e.Impact);
        // Offered as one-click choices in the review, never applied.
        Assert.Equal(2, e.Suggestions.Count);
    }

    [Fact]
    public void A_close_name_alone_does_not_make_an_entry_uncertain()
    {
        // "tetans" is Tetanus: shown as the closest known name, but nothing to check when the rest is clear.
        var row = Row(1, "3.5.2020", "tetans");
        var e = Assert.Single(Analyze(null, true, Personal("14.03.1959"), Page(2, "Tetanus", (row, row))).Entries);
        Assert.Equal(["tetanus"], e.Antigens);
        Assert.Contains(Flags.ProductFuzzy, e.Flags);
        Assert.Equal(EntryConfidence.High, e.Confidence);
        Assert.Equal(Impact.None, e.Impact);
    }

    [Fact]
    public void Small_inconsistencies_are_not_asked()
    {
        // A tidy booklet: an extra word, a label subtitle that disagrees, an entry on another vaccine's page.
        var extra = Row(1, "03.11.2025", "Vaxigrip Xyzzq");
        var subtitle = Row(2, "04.11.2024", null, new LabelTranscript("Vaxigrip Tetra", "Diphtérie-Tétanos", "AB123", "06.2025"));
        var page = Row(3, "05.11.2023", "Spikevax");
        var r = Analyze(null, true, Personal("02.08.1959"), Page(3, "Grippe", (extra, extra), (subtitle, subtitle), (page, page)));
        Assert.All(r.Entries, e => Assert.Equal(EntryConfidence.High, e.Confidence));
        Assert.Empty(r.ReviewQueue);
    }

    [Fact]
    public void Repaired_dates_are_flagged()
    {
        var r = Analyze(null, true, Personal("14.03.1992"), Page(4, "FSME",
            (Row(1, "22.6.OS", "FSME Immun"), null), (Row(2, "ca. 2010", "FSME Immun"), null)));
        Assert.Contains(Flags.DateCorrected, r.Entries[0].Flags);
        Assert.Equal(new DateOnly(2005, 6, 22), r.Entries[0].Date.Value);
        Assert.Contains(Flags.DateApproximate, r.Entries[1].Flags);
    }

    [Fact]
    public void A_rebuilt_date_is_information_and_a_real_tie_is_offered_as_choices()
    {
        // "2030.25": no 30th month, the closest real date is 20.10.2025. Shown, not asked.
        var fixedRow = Row(1, "2030.25", "FSME Immun");
        // "31.02.2010": 11.02. and 31.07. are equally close. Both offered, the pharmacist taps one.
        var tie = Row(2, "31.02.2010", "FSME Immun");
        var r = Analyze(null, true, Personal("14.03.1992"), Page(4, "FSME", (fixedRow, fixedRow), (tie, tie)));
        var e = r.Entries[0];
        Assert.Contains(Flags.DateRegrouped, e.Flags);
        Assert.Equal(new DateOnly(2025, 10, 20), e.Date.Value);
        Assert.Equal(EntryConfidence.High, e.Confidence);
        var asked = r.Entries[1];
        Assert.Contains(Flags.DateAmbiguous, asked.Flags);
        Assert.Equal(2, asked.Date.Candidates.Count);
        Assert.Equal(EntryConfidence.NeedsReview, asked.Confidence);
    }

    [Fact]
    public void A_repaired_birthdate_needs_review()
    {
        var r = Analyze(null, true, Personal("14.O3.1992"));
        Assert.Equal(new DateOnly(1992, 3, 14), r.Birthdate.Value);
        Assert.Equal("needs_review", r.Birthdate.Confidence);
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
}
