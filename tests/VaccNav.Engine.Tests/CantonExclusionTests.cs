using VaccNav.Engine.Rules;

namespace VaccNav.Engine.Tests;

/// <summary>
/// R6.3: the exclusions read from the cantonal table's general conditions. Checked by hand against the table for all
/// 26 cantons: only ZH, AR and SG exclude anything beyond the national rules.
/// </summary>
public class CantonExclusionTests
{
    public static TheoryData<string, string[]> Expected => new()
    {
        { "ZH", [RuleData.Exclusion.Autoimmune, RuleData.Exclusion.Live] },
        { "AR", [RuleData.Exclusion.Autoimmune, RuleData.Exclusion.Live] },
        { "SG", [RuleData.Exclusion.Autoimmune] },
    };

    [Theory]
    [MemberData(nameof(Expected))]
    public void Canton_with_exclusions(string canton, string[] expected) =>
        Assert.Equal(expected.Order(), TestData.Engine.CantonExclusions(canton).Order());

    [Fact]
    public void No_other_canton_excludes_anything()
    {
        string[] all = ["AG", "AI", "AR", "BE", "BL", "BS", "FR", "GE", "GL", "GR", "JU", "LU", "NE", "NW", "OW", "SG", "SH", "SO", "SZ", "TG", "TI", "UR", "VD", "VS", "ZG", "ZH"];
        foreach (var c in all)
        {
            Assert.NotNull(TestData.Rules.Canton(c));
            if (c is "ZH" or "AR" or "SG") continue;
            Assert.True(TestData.Engine.CantonExclusions(c).Count == 0, $"{c}: {string.Join(", ", TestData.Engine.CantonExclusions(c))}");
        }
    }
}
