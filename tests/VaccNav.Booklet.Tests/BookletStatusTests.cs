using VaccNav.Booklet.Analysis;
using VaccNav.Engine.Rules;
using YamlDotNet.Serialization;
using YamlDotNet.Serialization.NamingConventions;

namespace VaccNav.Booklet.Tests;

/// <summary>
/// R3 end to end: the five data-pack booklets, read perfectly, reviewed as a pharmacist would (uncertain rows confirmed
/// with the right reading, "Dukor.." taken from its suggestion), confirmed, then assessed by the rules engine. The status
/// of all 8 vaccines must match the hand-worked answers in Engine.Tests/GoldenCases/booklets.yaml.
/// </summary>
public class BookletStatusTests
{
    private static readonly RulesEngine Engine = new(RuleData.Load(Path.Combine(AppContext.BaseDirectory, "data")));

    public sealed class Case
    {
        public string Name { get; set; } = "";
        public Dictionary<string, object> Person { get; set; } = [];
        public List<Dictionary<string, object>> Entries { get; set; } = [];
        public Dictionary<string, Dictionary<string, string>> Expect { get; set; } = [];
    }

    private static readonly Dictionary<string, Case> Golden = new DeserializerBuilder()
        .WithNamingConvention(CamelCaseNamingConvention.Instance).IgnoreUnmatchedProperties().Build()
        .Deserialize<List<Case>>(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "GoldenCases", "booklets.yaml")))
        .Where(c => c.Name.Length > 3 && c.Name[2] == ' ' && char.IsUpper(c.Name[3]) && !c.Name.Contains(" with") && !c.Name.Contains(" without"))
        .ToDictionary(c => c.Name[..2]);

    [Theory]
    [MemberData(nameof(GroundTruthTests.Booklets), MemberType = typeof(GroundTruthTests))]
    public void Reviewed_booklet_gives_the_hand_worked_status(string id)
    {
        var truth = GroundTruthTests.Load(id);
        var golden = Golden[id];
        var read = new BookletAnalyzer(ProductCatalogTests.Catalog, new RulesHistoryEvaluator(Engine), new BookletOptions())
            .Analyze(truth.PerfectReads(), GroundTruthTests.Today, secondPassEnabled: true, model: "perfect");

        // Review: certain rows as read; uncertain rows as the pharmacist confirms them (first reading of an ambiguous
        // date, the suggestion for an unknown name).
        var confirmed = read.Entries.Select(e =>
        {
            var date = e.Date.Value ?? e.Date.Candidates.FirstOrDefault()?.Date;
            var precision = e.Date.Precision ?? e.Date.Candidates.FirstOrDefault()?.Precision;
            var (antigens, product) = e.Antigens.Count > 0 || e.Suggestions.Count == 0
                ? (e.Antigens, e.Product)
                : (e.Suggestions[0].Antigens, e.Suggestions[0].Product);
            return new ConfirmedEntry(e.Id, true, date, precision, antigens, product, e.DoseNumber, e.Booster, e.Provenance);
        }).ToList();
        var result = BookletConfirmer.Confirm(new ConfirmRequest(read.Birthdate.Value, confirmed), GroundTruthTests.Today);
        Assert.Empty(result.Problems);

        // The doses for the counter are exactly the hand-listed ones.
        var expected = golden.Entries.Select(e => $"{e["vaccine"]} {e["date"]}").Order();
        var actual = result.Counter.Select(d => $"{d.Vaccine} {d.Date:yyyy-MM-dd}").Distinct().Order();
        Assert.Equal(expected, actual);

        // Status per vaccine from the rules engine, with the booklet's birth date; no risk factors.
        var birth = read.Birthdate.Value!.Value;
        var person = new Person(RulesEngine.AgeOn(birth, GroundTruthTests.Today), truth.Canton, false, false, false, false, birth);
        Assert.Equal(int.Parse((string)golden.Person["age"]), person.Age);
        var entries = result.Counter
            .GroupBy(d => (d.Vaccine, d.Date))
            .Select(g => new HistoryEntry(g.Key.Vaccine, g.Key.Date, g.Max(d => d.DoseNumber)))
            .ToList();
        var assessed = Engine.Assess(person, [RiskFlags.DtpPrimary], entries, [], false, GroundTruthTests.Today).Results;

        Assert.Equal(8, assessed.Count);
        foreach (var a in assessed)
        {
            var x = golden.Expect[a.V];
            Assert.True(x["label"] == a.Label, $"{id} {a.V}: {a.Label}, expected {x["label"]}");
            if (x.TryGetValue("next", out var next)) Assert.Equal(next, a.Next?.ToString("yyyy-MM-dd"));
        }
    }
}
