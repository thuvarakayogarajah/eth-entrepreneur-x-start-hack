using VaccNav.Engine.Catalog;
using VaccNav.Engine.Rules;

namespace VaccNav.Engine.Tests;

/// <summary>R6 at the request level: when the autoimmune question is open, and the situations in the response.</summary>
public class CounterSituationTests
{
    // 50, one dT dose in 2000 and the primary series confirmed: a booster is due today.
    private static AssessRequest Request(string canton, bool? autoimmune = null, IReadOnlyList<string>? situations = null) =>
        new(50, canton, false, false, false, true, false, [new HistoryEntry(CoreVaccines.DtpBooster, new DateOnly(2000, 9, 14))], [],
            Autoimmune: autoimmune, Situations: situations);

    [Theory]
    [InlineData("ZH", true)]
    [InlineData("AR", true)]
    [InlineData("SG", true)]
    [InlineData("BE", false)]
    [InlineData("VD", false)]
    public void Autoimmune_is_asked_only_where_the_canton_excludes_it(string canton, bool asked) =>
        Assert.Equal(asked, Counter.Assess(TestData.Engine, Request(canton), TestData.Today).Questions.Contains(RiskFlags.Autoimmune));

    [Fact]
    public void Situations_come_back_in_a_fixed_order()
    {
        var response = Counter.Assess(TestData.Engine, Request("BE", situations: [Situation.Mpox, Situation.TetanusInjury]), TestData.Today);
        Assert.Equal([Situation.TetanusInjury, Situation.Mpox], response.Situations.Select(s => s.Id));
        // Tetanus after an injury: sources differ (D03 vs D02) -> doctor; mpox -> doctor.
        Assert.Equal([false, false], response.Situations.Select(s => s.Ok));
        Assert.Equal("s.tetanusDiffers", response.Situations[0].Reasons[0].Key);
    }

    [Fact]
    public void Unknown_situation_is_rejected() =>
        Assert.Contains("situations", Counter.Validate(Request("BE", situations: ["yellowFever"]), TestData.Today).Keys);
}
