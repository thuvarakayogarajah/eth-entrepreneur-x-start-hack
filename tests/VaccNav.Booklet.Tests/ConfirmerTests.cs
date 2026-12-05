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
