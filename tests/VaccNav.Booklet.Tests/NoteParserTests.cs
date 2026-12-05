using VaccNav.Booklet.Normalize;
using VaccNav.Engine.History;

namespace VaccNav.Booklet.Tests;

public class NoteParserTests
{
    [Theory]
    [InlineData("1re dose", 1)]
    [InlineData("1ère dose", 1)]
    [InlineData("2e dose", 2)]
    [InlineData("2. Dosis", 2)]
    [InlineData("Dosis 3", 3)]
    [InlineData("1.", 1)]
    [InlineData("1/2", 1)]
    public void Dose_number(string text, int dose) => Assert.Equal(dose, NoteParser.Parse(text).DoseNumber);

    [Fact]
    public void Fraction_gives_total() => Assert.Equal(2, NoteParser.Parse("1/2").DoseTotal);

    [Theory]
    [InlineData("Spikevax LP.8.1 lot 3008471")]
    [InlineData("Twinrix 720/20")]
    [InlineData("FSME-Immun 0,5 ml")]
    public void Lot_numbers_and_strengths_are_not_doses(string text) => Assert.Null(NoteParser.Parse(text).DoseNumber);

    [Theory]
    [InlineData("rappel Tétanos (recopié)", Provenance.Copied)]
    [InlineData("abgeschrieben", Provenance.Copied)]
    [InlineData("Tetanus lt. Pat", Provenance.PatientReported)]
    [InlineData("selon patient", Provenance.PatientReported)]
    [InlineData("Td", Provenance.Original)]
    public void Provenance_of_entry(string text, Provenance expected) => Assert.Equal(expected, NoteParser.Parse(text).Provenance);

    [Theory]
    [InlineData("Covid Comirnaty Booster")]
    [InlineData("rappel Tétanos")]
    [InlineData("Auffrischung")]
    public void Booster(string text) => Assert.True(NoteParser.Parse(text).Booster);
}
