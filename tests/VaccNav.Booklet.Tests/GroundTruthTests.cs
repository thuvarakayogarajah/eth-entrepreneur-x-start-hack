using VaccNav.Booklet.Analysis;
using VaccNav.Booklet.Evaluation;

namespace VaccNav.Booklet.Tests;

/// <summary>
/// The five data-pack booklets, transcribed perfectly by hand: the fixed logic must produce exactly the expected
/// dates, antigens, doses, flags and confidence for every row.
/// </summary>
public class GroundTruthTests
{
    internal static readonly DateOnly Today = new(2026, 12, 5);

    public static TheoryData<string> Booklets => new() { "B1", "B2", "B3", "B4", "B5" };

    internal static GroundTruthBooklet Load(string id) =>
        GroundTruthBooklet.Load(Path.Combine(AppContext.BaseDirectory, "GroundTruth", $"{id}.json"));

    internal static BookletAnalyzer Analyzer() =>
        new(ProductCatalogTests.Catalog, new CoreVaccineFingerprint(), new BookletOptions());

    [Theory]
    [MemberData(nameof(Booklets))]
    public void Perfect_transcription_gives_expected_entries(string id)
    {
        var truth = Load(id);
        var result = Analyzer().Analyze(truth.PerfectReads(), Today, secondPassEnabled: true, model: "perfect");

        Assert.Equal(truth.Birthdate, result.Birthdate.Value);
        Assert.Equal("high", result.Birthdate.Confidence);
        Assert.Equal(truth.MissingVaccines, result.MissingVaccines);

        var byId = result.Entries.ToDictionary(e => e.Id);
        Assert.Equal(truth.Rows.Count(), result.Entries.Count);
        foreach (var (page, row) in truth.Rows)
        {
            var id2 = $"p{page.Page}r{row.Row}";
            var e = byId[id2];
            var x = row.Expect;
            Assert.True(x.Dates.SequenceEqual(e.Date.Candidates.Select(c => c.Date)), $"{id} {id2} dates: {string.Join('|', e.Date.Candidates.Select(c => c.Date))}");
            if (x.Dates.Count > 0) Assert.All(e.Date.Candidates, c => Assert.Equal(x.Precision, c.Precision));
            Assert.True(x.Antigens.SequenceEqual(e.Antigens), $"{id} {id2} antigens: {string.Join(',', e.Antigens)}");
            Assert.True(x.Dose == e.DoseNumber, $"{id} {id2} dose: {e.DoseNumber}");
            Assert.True(x.DoseTotal == e.DoseTotal, $"{id} {id2} dose total: {e.DoseTotal}");
            Assert.True(x.Booster == e.Booster, $"{id} {id2} booster: {e.Booster}");
            Assert.True(x.Provenance == e.Provenance, $"{id} {id2} provenance: {e.Provenance}");
            Assert.True(x.Flags.SequenceEqual(e.Flags), $"{id} {id2} flags: {string.Join(',', e.Flags)}");
            Assert.True(x.Confidence == e.Confidence, $"{id} {id2} confidence: {e.Confidence}");
        }

        // A perfect reading must score perfectly: nothing wrong is auto-accepted.
        var score = BookletScore.Compare(truth, result);
        Assert.Equal(score.AutoAccepted, score.AutoAcceptedCorrect);
        Assert.Equal(0, score.Extra);
    }
}
