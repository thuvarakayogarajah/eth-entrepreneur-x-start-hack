using VaccNav.Engine.Catalog;
using VaccNav.Engine.History;
using VaccNav.Engine.Rules;

namespace VaccNav.Engine.Tests;

/// <summary>The booklet reader asks the rules whether an uncertain reading changes the answer.</summary>
public class HistoryEvaluatorTests
{
    private static readonly RulesHistoryEvaluator Evaluator = new(TestData.Engine);

    private static VaccinationHistory History(DateOnly? birth, params (string Antigen, DateOnly Date)[] doses) =>
        new(birth, doses.Select(d => new HistoryDose(d.Antigen, d.Date, DatePrecision.Day, null, null, false, Provenance.Original, null)).ToList());

    private static readonly (string, DateOnly)[] TbeSeries =
        [(Antigens.Tbe, new(2010, 1, 15)), (Antigens.Tbe, new(2010, 2, 15)), (Antigens.Tbe, new(2010, 9, 15))];

    [Fact]
    public void Two_readings_that_are_both_due_do_not_matter()
    {
        // "19/1.16": 19.01.2016 or 19.11.2016. TBE booster due 2026 either way.
        var a = History(new(1960, 3, 1), [.. TbeSeries, (Antigens.Tbe, new(2016, 1, 19))]);
        var b = History(new(1960, 3, 1), [.. TbeSeries, (Antigens.Tbe, new(2016, 11, 19))]);
        Assert.Equal(Evaluator.Fingerprint(a, TestData.Today), Evaluator.Fingerprint(b, TestData.Today));
    }

    [Fact]
    public void A_reading_that_changes_the_status_matters()
    {
        // dT at 2014 (age 54/55: next 2034) versus 2004 (age 44/45: next 2024, due).
        var a = History(new(1960, 3, 1), (Antigens.Tetanus, new(2014, 5, 10)));
        var b = History(new(1960, 3, 1), (Antigens.Tetanus, new(2004, 5, 10)));
        Assert.NotEqual(Evaluator.Fingerprint(a, TestData.Today), Evaluator.Fingerprint(b, TestData.Today));
    }

    [Fact]
    public void A_combination_vaccine_counts_as_one_dose()
    {
        var history = History(null, (Antigens.Diphtheria, new(2014, 5, 10)), (Antigens.Tetanus, new(2014, 5, 10)), (Antigens.Pertussis, new(2014, 5, 10)));
        var entries = RulesHistoryEvaluator.ToEntries(history);
        Assert.Single(entries, e => e.Vaccine == CoreVaccines.DtpBooster);
    }
}
