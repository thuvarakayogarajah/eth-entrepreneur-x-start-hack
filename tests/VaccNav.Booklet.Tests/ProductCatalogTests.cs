using VaccNav.Booklet.Normalize;

namespace VaccNav.Booklet.Tests;

public class ProductCatalogTests
{
    internal static readonly ProductCatalog Catalog = ProductCatalog.Load(Path.Combine(AppContext.BaseDirectory, "data", "booklet", "products.csv"));

    [Theory]
    [InlineData("Td-pur", "diphtheria tetanus")]
    [InlineData("Td", "diphtheria tetanus")]
    [InlineData("dT", "diphtheria tetanus")]
    [InlineData("Di-Te", "diphtheria tetanus")]
    [InlineData("Boostrix Polio", "diphtheria pertussis polio tetanus")]
    [InlineData("dTpa-IPV", "diphtheria pertussis polio tetanus")]
    [InlineData("DiTe Per Polio", "diphtheria pertussis polio tetanus")]
    [InlineData("DiTePer + Polio", "diphtheria pertussis polio tetanus")]
    [InlineData("DTP-Polio", "diphtheria pertussis polio tetanus")]
    [InlineData("DiTe Polio", "diphtheria polio tetanus")]
    [InlineData("Infanrix hexa", "diphtheria hepatitis_b hib pertussis polio tetanus")]
    [InlineData("Vaxigrip", "influenza")]
    [InlineData("Vaxigrip Tetra®", "influenza")]
    [InlineData("Spikevax LP.8.1 lot 3008471", "covid19")]
    [InlineData("Covid Comirnaty Booster", "covid19")]
    [InlineData("Shingrix", "herpes_zoster")]
    [InlineData("FSME-Immun 0,5 ml", "tbe")]
    [InlineData("Encepur N", "tbe")]
    [InlineData("MMR", "measles mumps rubella")]
    [InlineData("rappel Tétanos (recopié)", "tetanus")]
    [InlineData("Tetanus lt. Pat", "tetanus")]
    [InlineData("Mencevax ACWY (Reise)", "meningococcal_acwy")]
    [InlineData("Twinrix 720/20", "hepatitis_a hepatitis_b")]
    [InlineData("Pneumovax® 23", "pneumococcal")]
    public void Exact(string written, string antigens)
    {
        var m = Catalog.Match(written);
        Assert.Equal(MatchKind.Exact, m.Kind);
        Assert.Equal(antigens.Split(' '), m.Antigens);
    }

    [Fact]
    public void Handwriting_slip_is_fuzzy_and_must_be_confirmed()
    {
        var m = Catalog.Match("Spikevac");
        Assert.Equal(MatchKind.Fuzzy, m.Kind);
        Assert.Equal(["covid19"], m.Antigens);
    }

    [Theory]
    [InlineData("Dukor.. 2x")]
    [InlineData("xyz")]
    [InlineData("")]
    [InlineData(null)]
    public void Unknown_is_never_guessed(string? written) => Assert.Equal(MatchKind.None, Catalog.Match(written).Kind);

    [Fact]
    public void Unknown_extra_word_makes_match_partial()
    {
        // "lPV" could be IPV (polio): never silently drop it.
        var m = Catalog.Match("DTPa-lPV");
        Assert.Equal(MatchKind.Partial, m.Kind);
    }

    [Fact]
    public void Nirsevimab_is_not_a_vaccine() => Assert.Equal(MatchKind.None, Catalog.Match("Beyfortus").Kind);

    [Fact]
    public void Table_loads_and_uses_known_antigens() => Assert.True(Catalog.Count > 100);
}
