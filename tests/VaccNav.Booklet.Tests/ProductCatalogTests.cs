using VaccNav.Booklet.Normalize;

namespace VaccNav.Booklet.Tests;

public class ProductCatalogTests
{
    internal static readonly ProductCatalog Catalog = ProductCatalog.Load(Path.Combine(AppContext.BaseDirectory, "data", "booklet", "products.csv"));

    [Theory]
    [InlineData("Td-pur", "diphtheria tetanus")]
    [InlineData("dT pur", "diphtheria tetanus")]          // filler words ("pur", "erw") are no unknown vaccine
    [InlineData("dt erw", "diphtheria tetanus")]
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
    [InlineData("xyz")]
    [InlineData("")]
    [InlineData(null)]
    public void Unknown_is_never_guessed(string? written) => Assert.Equal(MatchKind.None, Catalog.Match(written).Kind);

    [Theory]
    // The reader is usually right about names: the closest vaccine is taken when no other comes near (flagged, shown).
    [InlineData("Dukor.. 2x", "Dukoral", "cholera")]   // B4 p4 r5: cut-off name, only one vaccine starts with it
    [InlineData("Vovotof", "Vivotif", "typhoid")]      // two letters off in seven
    [InlineData("Comixaty", "Comirnaty", "covid19")]   // one wrong and one missing letter in nine
    public void Clear_closest_name_is_taken_as_fuzzy(string written, string product, string antigen)
    {
        var m = Catalog.Match(written);
        Assert.Equal(MatchKind.Fuzzy, m.Kind);
        Assert.Equal(product, m.Product);
        Assert.Equal([antigen], m.Antigens);
        Assert.Empty(Catalog.Suggest(written));
    }

    [Fact]
    public void Two_close_vaccines_are_only_suggested()
    {
        Assert.Equal(MatchKind.None, Catalog.Match("Encé..").Kind);
        Assert.Equal(2, Catalog.Suggest("Encé..").Count);
    }

    [Theory]
    [InlineData("Vaxigrip")]   // recognised: the mapping stands, nothing to suggest
    [InlineData("Spikevac")]   // fuzzy match already carries the product
    [InlineData("xyz")]
    [InlineData("2x 0,5 ml")]
    [InlineData(null)]
    public void No_suggestion_when_recognised_or_nothing_close(string? written) => Assert.Empty(Catalog.Suggest(written));

    [Fact]
    public void Suggestions_are_one_per_antigen_set_and_at_most_three()
    {
        // "Encé.." could be Encepur (TBE) or Encéphalite japonaise: both offered, neither chosen.
        var s = Catalog.Suggest("Encé..");
        Assert.Equal(["japanese_encephalitis", "tbe"], s.SelectMany(x => x.Antigens).Order());
        Assert.InRange(s.Count, 1, 3);
        Assert.Equal(s.Count, s.Select(x => string.Join(' ', x.Antigens)).Distinct().Count());
    }

    [Fact]
    public void Choices_cover_every_antigen_set_once()
    {
        var c = Catalog.Choices();
        Assert.Contains(c, x => x.Product == "Cholera" && x.Antigens.SequenceEqual(["cholera"]));
        Assert.Equal(c.Count, c.Select(x => string.Join(' ', x.Antigens)).Distinct().Count());
    }

    [Fact]
    public void Unknown_extra_word_makes_match_partial()
    {
        // A word that is no known spelling, not even misread: it could be another product, never silently dropped.
        var m = Catalog.Match("DTPa Xylophan");
        Assert.Equal(MatchKind.Partial, m.Kind);
        Assert.Equal(["diphtheria", "pertussis", "tetanus"], m.Antigens);
    }

    [Fact]
    public void Misread_ipv_next_to_an_exact_match_adds_polio_to_be_confirmed()
    {
        // B1 "DTPa-lPV" (handwritten DTPa-IPV): l and I look alike. Polio is added, as a misreading to confirm.
        var m = Catalog.Match("DTPa-lPV");
        Assert.Equal(MatchKind.Fuzzy, m.Kind);
        Assert.Equal(["diphtheria", "pertussis", "polio", "tetanus"], m.Antigens);
    }

    [Theory]
    // Read by qwen3-vl:4b-instruct on B1 (written / read):
    [InlineData("DiTePer + Poto", new[] { "diphtheria", "pertussis", "polio", "tetanus" })]  // DiTePer + Polio: "li" read as "t"
    [InlineData("DTePer + Poto", new[] { "diphtheria", "pertussis", "polio", "tetanus" })]   // both words misread: each matched on its own
    [InlineData("STP-Poto", new[] { "diphtheria", "pertussis", "polio", "tetanus" })]        // DTP-Polio: handwritten D read as S
    [InlineData("STPa-dPV", new[] { "diphtheria", "pertussis", "polio", "tetanus" })]        // DTPa-IPV: the whole group, not just DTPa
    [InlineData("Comimaty Ch. FE2083", new[] { "covid19" })]                                // Comirnaty: "rn" read as "m"
    public void Known_letter_confusions_are_matched_but_must_be_confirmed(string read, string[] antigens)
    {
        var m = Catalog.Match(read);
        Assert.Equal(MatchKind.Fuzzy, m.Kind);
        Assert.Equal(antigens, m.Antigens);
    }

    [Theory]
    [InlineData("Pxto")]     // one full edit in four letters: too far for a short word
    [InlineData("Xyz")]
    public void Other_misspellings_of_short_or_far_words_are_not_matched(string read) =>
        Assert.Equal(MatchKind.None, Catalog.Match(read).Kind);

    [Fact]
    public void Nirsevimab_is_not_a_vaccine() => Assert.Equal(MatchKind.None, Catalog.Match("Beyfortus").Kind);

    [Fact]
    public void Table_loads_and_uses_known_antigens() => Assert.True(Catalog.Count > 100);
}
