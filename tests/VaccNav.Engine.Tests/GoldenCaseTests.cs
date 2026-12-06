using VaccNav.Engine.Rules;
using YamlDotNet.Serialization;
using YamlDotNet.Serialization.NamingConventions;

namespace VaccNav.Engine.Tests;

/// <summary>
/// Golden cases: fictional patients with the answer worked out by hand from the documents (GoldenCases/*.yaml),
/// independently of the engine code. Only the fields listed in a case are checked.
/// </summary>
public class GoldenCaseTests
{
    public sealed class Case
    {
        public string Name { get; set; } = "";
        public CasePerson Person { get; set; } = new();
        public bool NoRecord { get; set; }
        public List<CaseEntry> Entries { get; set; } = [];
        public List<string> None { get; set; } = [];
        public Dictionary<string, Expect> Expect { get; set; } = [];
        public Expect? ExpectAll { get; set; }
        public List<string>? Questions { get; set; }
        public List<string>? Stops { get; set; }
        /// <summary>General notes the engine must send, in order (e.g. n.together, n.sideEffects).</summary>
        public List<string>? Notes { get; set; }
        /// <summary>Special situations ticked at the counter (R6.1) and the expected answer per situation.</summary>
        public List<string> Situations { get; set; } = [];
        public Dictionary<string, ExpectSituation> ExpectSituations { get; set; } = [];
        public override string ToString() => Name;
    }

    public sealed class CasePerson
    {
        public int Age { get; set; }
        public DateOnly? Birthdate { get; set; }
        public string Canton { get; set; } = "";
        public bool? Pregnant { get; set; }
        public bool? Immunodeficient { get; set; }
        public bool? Chronic { get; set; }
        public bool? DtpPrimary { get; set; }
        /// <summary>Absent = answered "no" (the cases written before R6 assume no risk factors); "null" = not asked yet.</summary>
        public bool? Autoimmune { get; set; } = false;
    }

    public sealed class ExpectSituation
    {
        /// <summary>pharmacy, doctor or ask.</summary>
        public string Answer { get; set; } = "";
        public string? Reason { get; set; }
        public string? Source { get; set; }
    }

    public sealed class CaseEntry
    {
        public string Vaccine { get; set; } = "";
        public DateOnly Date { get; set; }
        public int? Dose { get; set; }
        public string? Serogroup { get; set; }
    }

    public sealed class Expect
    {
        public string? Label { get; set; }
        public string? Group { get; set; }
        public DateOnly? Next { get; set; }
        public DateOnly? Latest { get; set; }
        public string? Reason { get; set; }
        public bool? Pharmacy { get; set; }
        public string? PharmacyReason { get; set; }
        public string? PharmacyFlag { get; set; }
        public string? Coverage { get; set; }
    }

    public static TheoryData<string, Case> Cases()
    {
        var yaml = new DeserializerBuilder().WithNamingConvention(CamelCaseNamingConvention.Instance).Build();
        var data = new TheoryData<string, Case>();
        foreach (var file in Directory.GetFiles(Path.Combine(AppContext.BaseDirectory, "GoldenCases"), "*.yaml").Order())
        {
            foreach (var c in yaml.Deserialize<List<Case>>(File.ReadAllText(file)))
            {
                data.Add($"{Path.GetFileNameWithoutExtension(file)}: {c.Name}", c);
            }
        }
        return data;
    }

    [Theory]
    [MemberData(nameof(Cases))]
    public void Golden_case(string id, Case c)
    {
        Assert.False(string.IsNullOrEmpty(id));
        var p = c.Person;
        var person = new Person(p.Age, p.Canton, p.Pregnant == true, p.Immunodeficient == true, p.Chronic == true, p.DtpPrimary == true,
            p.Birthdate, p.Autoimmune == true);
        var open = new[]
            {
                (RiskFlags.Pregnant, p.Pregnant), (RiskFlags.Immunodeficient, p.Immunodeficient), (RiskFlags.Chronic, p.Chronic),
                (RiskFlags.DtpPrimary, p.DtpPrimary), (RiskFlags.Autoimmune, p.Autoimmune),
            }
            .Where(x => x.Item2 is null).Select(x => x.Item1).ToList();
        var entries = c.Entries.Select(e => new HistoryEntry(e.Vaccine, e.Date, e.Dose, e.Serogroup)).ToList();

        var result = TestData.Engine.Assess(person, open, entries, c.None, c.NoRecord, TestData.Today, c.Situations);
        var byVaccine = result.Results.ToDictionary(r => r.V);

        if (c.Questions is not null) Assert.Equal(c.Questions, result.Questions);
        if (c.Stops is not null) Assert.Equal(c.Stops, result.Stops.Select(s => s.Key));
        if (c.Notes is not null) Assert.Equal(c.Notes, result.Notes.Select(n => n.Key));
        // Every note rests on quoted passages.
        foreach (var n in result.Notes) Assert.All(n.Sources, s => Assert.NotNull(s.Passage));
        if (c.ExpectAll is not null)
        {
            foreach (var a in result.Results) Check(a, c.ExpectAll);
        }
        foreach (var (vaccine, expect) in c.Expect) Check(byVaccine[vaccine], expect);
        Assert.Equal(c.Situations.Count, result.Situations.Count);
        foreach (var (sid, expect) in c.ExpectSituations)
        {
            var s = Assert.Single(result.Situations, s => s.Id == sid);
            var answer = s.Ok switch { true => "pharmacy", false => "doctor", null => "ask" };
            Assert.True(expect.Answer == answer, $"{sid}: {answer}, expected {expect.Answer}");
            if (expect.Reason is not null) Assert.True(expect.Reason == s.Reasons[0].Key, $"{sid}: reason {s.Reasons[0].Key}, expected {expect.Reason}");
            if (expect.Source is not null) Assert.Contains(s.Sources, x => x.Passage == TestData.Rules.Passage(expect.Source).Passage);
            // R6.4: every answer for a situation rests on a quoted passage, except a question still to answer.
            if (s.Ok is not null) Assert.Contains(s.Sources, x => x.Passage is not null);
        }

        // R4.5: every "I don't know" says where to check (except a question the person answers).
        foreach (var a in result.Results.Where(a => a.Label is Label.Missing or Label.NoRule && a.Reasons[0].Key != "r.ask"))
        {
            Assert.Equal("r.whereToCheck", a.Reasons[^1].Key);
            Assert.Contains(a.Sources, s => s.Doc == "L01");
        }

        // Every result must rest on a source (a quoted passage or a "where to check" pointer), except "no dose on record".
        foreach (var a in result.Results.Where(a => a.Reasons[0].Key is not ("r.noEntry" or "r.ask" or "r.nodate" or "r.z2")))
        {
            Assert.True(a.Sources.Count > 0, $"{a.V}: no source for {a.Reasons[0].Key}");
        }
    }

    private static void Check(Assessment a, Expect e)
    {
        var at = $"{a.V}: ";
        if (e.Label is not null) Assert.True(e.Label == a.Label, $"{at}label {a.Label}, expected {e.Label}");
        if (e.Group is not null) Assert.True(e.Group == a.Group, $"{at}group {a.Group}, expected {e.Group}");
        if (e.Next is not null) Assert.True(e.Next == a.Next, $"{at}next {a.Next}, expected {e.Next}");
        if (e.Latest is not null) Assert.True(e.Latest == a.Latest, $"{at}latest {a.Latest}, expected {e.Latest}");
        if (e.Reason is not null) Assert.True(e.Reason == a.Reasons[0].Key, $"{at}reason {a.Reasons[0].Key}, expected {e.Reason}");
        if (e.Pharmacy is not null) Assert.True(e.Pharmacy == a.Pharmacy.Ok, $"{at}pharmacy {a.Pharmacy.Ok}, expected {e.Pharmacy}");
        if (e.PharmacyReason is not null) Assert.Equal(e.PharmacyReason, a.Pharmacy.Msgs[0].Key);
        if (e.PharmacyFlag is not null) Assert.Contains(e.PharmacyFlag, a.Pharmacy.Msgs.Select(m => m.Key));
        if (e.Coverage is not null) Assert.Equal(e.Coverage, a.Coverage.Key);
    }
}
