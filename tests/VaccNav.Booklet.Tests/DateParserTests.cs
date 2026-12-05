using VaccNav.Booklet.Normalize;
using VaccNav.Engine.History;

namespace VaccNav.Booklet.Tests;

public class DateParserTests
{
    private static readonly DateOnly Today = new(2026, 12, 5);
    private static readonly DateOnly Born1959 = new(1959, 8, 2);
    private static readonly DateOnly Born1992 = new(1992, 3, 14);

    [Theory]
    [InlineData("07.09.2004", "2004-09-07")]
    [InlineData("3.4.15", "2015-04-03")]
    [InlineData("14.5.84", "1984-05-14")]
    [InlineData("14 5 84", "1984-05-14")]
    [InlineData("12.06.21", "2021-06-12")]
    [InlineData("2.7.1990", "1990-07-02")]
    [InlineData("14/05/2015", "2015-05-14")]
    public void Day_precision(string raw, string expected)
    {
        var r = DateParser.Parse(raw, Born1959, Today);
        Assert.Equal(DateStatus.Ok, r.Status);
        Assert.Equal(DateOnly.Parse(expected), r.Value);
        Assert.Equal(DatePrecision.Day, r.Precision);
    }

    [Fact]
    public void Two_digit_year_gets_century_from_birthdate_and_today()
    {
        Assert.Equal(new DateOnly(1993, 5, 28), DateParser.Parse("28.5.93", Born1992, Today).Value);
        // Born 2007: "08" can only be 2008.
        Assert.Equal(new DateOnly(2008, 1, 31), DateParser.Parse("31.01.08", new DateOnly(2007, 9, 30), Today).Value);
    }

    [Fact]
    public void Two_digit_year_without_birthdate_can_be_ambiguous()
    {
        var r = DateParser.Parse("12.06.21", null, Today);
        Assert.Equal(DateStatus.Ambiguous, r.Status);
        Assert.Null(r.Value);
        Assert.Equal([new DateOnly(1921, 6, 12), new DateOnly(2021, 6, 12)], r.Candidates.Select(c => c.Date));
    }

    [Fact]
    public void Year_only()
    {
        var r = DateParser.Parse("1977", Born1959, Today);
        Assert.Equal(new DateOnly(1977, 1, 1), r.Value);
        Assert.Equal(DatePrecision.Year, r.Precision);
    }

    [Theory]
    [InlineData("Mai 2015")]
    [InlineData("mai 2015")]
    [InlineData("05.2015")]
    public void Month_precision(string raw)
    {
        var r = DateParser.Parse(raw, Born1959, Today);
        Assert.Equal(new DateOnly(2015, 5, 1), r.Value);
        Assert.Equal(DatePrecision.Month, r.Precision);
    }

    [Fact]
    public void Mixed_slash_is_ambiguous_19_1_16()
    {
        var r = DateParser.Parse("19/1.16", Born1992, Today);
        Assert.Equal(DateStatus.Ambiguous, r.Status);
        Assert.Null(r.Value);
        Assert.Equal([new DateOnly(2016, 1, 19), new DateOnly(2016, 11, 19)], r.Candidates.Select(c => c.Date));
    }

    [Fact]
    public void Illegible_day_keeps_month()
    {
        var r = DateParser.Parse("?.06.2013", null, Today);
        Assert.Equal(DateStatus.Partial, r.Status);
        Assert.Equal(new DateOnly(2013, 6, 1), r.Value);
        Assert.Equal(DatePrecision.Month, r.Precision);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("?")]
    [InlineData("??.??.????")]
    [InlineData("12.?.2013")]
    public void Nothing_readable_is_missing(string? raw) =>
        Assert.Equal(DateStatus.Missing, DateParser.Parse(raw, Born1959, Today).Status);

    [Fact]
    public void Remainder_keeps_dose_note() =>
        Assert.Equal("1/2", DateParser.Parse("12.09.2026 1/2", Born1959, Today).Remainder);

    [Fact]
    public void Impossible_date_is_missing() =>
        Assert.Equal(DateStatus.Missing, DateParser.Parse("31.02.2010", Born1959, Today).Status);

    [Theory]
    // Misread by OCR (B2, B1): digits glued to the date mean part of it was not understood. Never take the part that fits.
    [InlineData("03.11.20%5")]  // 03.11.2025, not 03.11.2020
    [InlineData("1312-2004")]   // 13.12-2004, not "2004"
    [InlineData("511.93")]      // 5.11.93
    [InlineData("2910.24")]     // 29.10.24
    public void Digits_glued_to_a_date_make_it_missing(string raw) =>
        Assert.Equal(DateStatus.Missing, DateParser.Parse(raw, Born1959, Today).Status);
}
