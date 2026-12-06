using VaccNav.Booklet.Normalize;
using VaccNav.Engine.History;

namespace VaccNav.Booklet.Tests;

public class DateParserTests
{
    private static readonly DateOnly Today = new(2026, 12, 5);
    private static readonly DateOnly Born1959 = new(1959, 8, 2);
    private static readonly DateOnly Born1981 = new(1981, 1, 23);
    private static readonly DateOnly Born1992 = new(1992, 3, 14);

    private static DateOnly D(string iso) => DateOnly.Parse(iso);

    // ------------------------------------------------------------------ as written

    [Theory]
    [InlineData("07.09.2004", "2004-09-07")]
    [InlineData("3.4.15", "2015-04-03")]
    [InlineData("14.5.84", "1984-05-14")]
    [InlineData("14 5 84", "1984-05-14")]
    [InlineData("12.06.21", "2021-06-12")]
    [InlineData("2.7.1990", "1990-07-02")]
    [InlineData("14/05/2015", "2015-05-14")]
    // Other separators and spacing a hand or a text reader produces.
    [InlineData("14-05-2015", "2015-05-14")]
    [InlineData("14,5,84", "1984-05-14")]
    [InlineData("14:5:84", "1984-05-14")]
    [InlineData("14. 5. 84", "1984-05-14")]
    [InlineData("14..5.84", "1984-05-14")]
    [InlineData("12.06.21.", "2021-06-12")]
    [InlineData("3.4.'15", "2015-04-03")]
    // Roman month (older German-Swiss booklets).
    [InlineData("14.V.84", "1984-05-14")]
    [InlineData("3.iv.2015", "2015-04-03")]
    [InlineData("1 XII 1999", "1999-12-01")]
    // ISO, year first (printed certificates).
    [InlineData("2015-05-14", "2015-05-14")]
    // Day with a month name.
    [InlineData("14. Mai 2015", "2015-05-14")]
    [InlineData("1er mai 2015", "2015-05-01")]
    [InlineData("14 mars 84", "1984-03-14")]
    public void Day_precision(string raw, string expected)
    {
        var r = DateParser.Parse(raw, Born1959, Today);
        Assert.Equal(DateStatus.Ok, r.Status);
        Assert.Equal(D(expected), r.Value);
        Assert.Equal(DatePrecision.Day, r.Precision);
        Assert.Equal(DateRepair.None, r.Repair);
    }

    [Fact]
    public void Two_digit_year_gets_century_from_birthdate_and_today()
    {
        Assert.Equal(new DateOnly(1993, 5, 28), DateParser.Parse("28.5.93", Born1992, Today).Value);
        // Born 2007: "08" can only be 2008.
        Assert.Equal(new DateOnly(2008, 1, 31), DateParser.Parse("31.01.08", new DateOnly(2007, 9, 30), Today).Value);
    }

    [Theory]
    // Birthdate unknown and both centuries fit: up to this year's two digits (26) it is 20yy, above it 19yy.
    [InlineData("12.06.21", "2021-06-12")]
    [InlineData("12.06.26", "2026-06-12")]
    [InlineData("12.06.27", "1927-06-12")]
    [InlineData("12.06.84", "1984-06-12")]
    public void Two_digit_year_without_birthdate_uses_the_current_year_as_pivot(string raw, string expected)
    {
        var r = DateParser.Parse(raw, null, Today);
        Assert.Equal(DateStatus.Ok, r.Status);
        Assert.Equal(D(expected), r.Value);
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
    [InlineData("Mai2015")]
    [InlineData("maggio 2015")]
    public void Month_precision(string raw)
    {
        var r = DateParser.Parse(raw, Born1959, Today);
        Assert.Equal(new DateOnly(2015, 5, 1), r.Value);
        Assert.Equal(DatePrecision.Month, r.Precision);
    }

    [Theory]
    [InlineData("2015/16")]
    [InlineData("2015-2016")]
    public void Flu_season_gives_both_years(string raw)
    {
        var r = DateParser.Parse(raw, Born1959, Today);
        Assert.Equal(DateStatus.Ambiguous, r.Status);
        Assert.Equal([new DateOnly(2015, 1, 1), new DateOnly(2016, 1, 1)], r.Candidates.Select(c => c.Date));
        Assert.All(r.Candidates, c => Assert.Equal(DatePrecision.Year, c.Precision));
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
    public void Two_dates_in_one_field_are_both_offered()
    {
        var r = DateParser.Parse("12.4.99 / 12.5.99", Born1959, Today);
        Assert.Equal(DateStatus.Ambiguous, r.Status);
        Assert.Equal([new DateOnly(1999, 4, 12), new DateOnly(1999, 5, 12)], r.Candidates.Select(c => c.Date));
    }

    // ------------------------------------------------------------------ illegible characters ("?")

    [Fact]
    public void Illegible_day_keeps_month()
    {
        var r = DateParser.Parse("?.06.2013", null, Today);
        Assert.Equal(DateStatus.Partial, r.Status);
        Assert.Equal(new DateOnly(2013, 6, 1), r.Value);
        Assert.Equal(DatePrecision.Month, r.Precision);
    }

    [Fact]
    public void Illegible_month_keeps_year()
    {
        var r = DateParser.Parse("12.?.2013", null, Today);
        Assert.Equal(DateStatus.Partial, r.Status);
        Assert.Equal(new DateOnly(2013, 1, 1), r.Value);
        Assert.Equal(DatePrecision.Year, r.Precision);
    }

    [Fact]
    public void One_illegible_year_digit_lists_every_year_in_range()
    {
        var r = DateParser.Parse("03.11.20?5", Born1959, Today);
        Assert.Equal(DateStatus.Ambiguous, r.Status);
        Assert.Equal([new DateOnly(2005, 11, 3), new DateOnly(2015, 11, 3), new DateOnly(2025, 11, 3)], r.Candidates.Select(c => c.Date));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("?")]
    [InlineData("??.??.????")]
    [InlineData("12.06.2???")]
    [InlineData("12.06.????")]
    public void Nothing_readable_is_missing(string? raw) =>
        Assert.Equal(DateStatus.Missing, DateParser.Parse(raw, Born1959, Today).Status);

    // ------------------------------------------------------------------ notes, bounds, approximate

    [Fact]
    public void Remainder_keeps_dose_note() =>
        Assert.Equal("1/2", DateParser.Parse("12.09.2026 1/2", Born1959, Today).Remainder);

    [Fact]
    public void Dose_note_before_the_date_is_not_read_as_a_date()
    {
        var r = DateParser.Parse("1/2 12.09.2026", Born1959, Today);
        Assert.Equal(new DateOnly(2026, 9, 12), r.Value);
        Assert.Equal("1/2", r.Remainder);
    }

    [Fact]
    public void Impossible_date_is_missing() =>
        Assert.Equal(DateStatus.Missing, DateParser.Parse("31.02.2010", Born1959, Today).Status);

    [Theory]
    [InlineData("ca. 1990")]
    [InlineData("env. 1990")]
    [InlineData("~1990")]
    [InlineData("etwa 1990")]
    public void Approximate_dates_are_marked(string raw)
    {
        var r = DateParser.Parse(raw, Born1959, Today);
        Assert.Equal(new DateOnly(1990, 1, 1), r.Value);
        Assert.True(r.Approximate);
    }

    [Theory]
    [InlineData("vor 2000")]
    [InlineData("avant 1990")]
    [InlineData("before 2000")]
    public void A_bound_is_not_a_date(string raw) =>
        Assert.Equal(DateStatus.Missing, DateParser.Parse(raw, Born1959, Today).Status);

    [Fact]
    public void Clean_date_is_not_marked_repaired_or_approximate()
    {
        var r = DateParser.Parse("12.06.2021", Born1959, Today);
        Assert.Equal(DateRepair.None, r.Repair);
        Assert.False(r.Approximate);
    }

    // ------------------------------------------------------------------ look-alike characters

    [Theory]
    [InlineData("22.6.OS", "2005-06-22")]  // B4 with the text reader
    [InlineData("l4.5.84", "1984-05-14")]
    [InlineData("14.5.B4", "1984-05-14")]
    [InlineData("I2.O6.2021", "2021-06-12")]
    [InlineData("14.5.8|", "1981-05-14")]
    public void Look_alike_letters_are_read_as_digits_and_marked(string raw, string expected)
    {
        var r = DateParser.Parse(raw, Born1959, Today);
        Assert.Equal(DateStatus.Ok, r.Status);
        Assert.Equal(D(expected), r.Value);
        Assert.Equal(DateRepair.Characters, r.Repair);
    }

    [Fact]
    public void A_sign_inside_a_digit_becomes_illegible_not_dropped()
    {
        // B2 with the text reader: 03.11.2025 read as "03.11.20%5". Never 03.11.2020 (the part that fits).
        var r = DateParser.Parse("03.11.20%5", Born1959, Today);
        Assert.Equal(DateStatus.Ambiguous, r.Status);
        Assert.Equal(DateRepair.Characters, r.Repair);
        Assert.Contains(r.Candidates, c => c.Date == new DateOnly(2025, 11, 3));
        Assert.DoesNotContain(r.Candidates, c => c.Date == new DateOnly(2020, 11, 3));
    }

    [Fact]
    public void A_word_next_to_the_date_is_not_a_misread_digit()
    {
        var r = DateParser.Parse("14.5.84Boostrix", Born1959, Today);
        Assert.Equal(new DateOnly(1984, 5, 14), r.Value);
        Assert.Equal(DateRepair.None, r.Repair);
    }

    // ------------------------------------------------------------------ regrouped digits (separators lost)

    [Theory]
    // Real readings of B1-B4 by the text reader, with the date in the booklet.
    [InlineData("2910.24", "2024-10-29", "1959-08-02")]
    [InlineData("2010.25", "2025-10-20", "1948-06-11")]
    [InlineData("3.415", "2015-04-03", "1992-03-14")]
    [InlineData("2.71990", "1990-07-02", "1948-06-11")]
    [InlineData("3.481", "1981-04-03", "1981-01-23")]
    [InlineData("2586", "1986-05-02", "1981-01-23")]
    // Written without separators.
    [InlineData("16061992", "1992-06-16", "1992-03-14")]
    [InlineData("160692", "1992-06-16", "1992-03-14")]
    public void Lost_separators_are_regrouped_and_marked(string raw, string expected, string born)
    {
        var r = DateParser.Parse(raw, D(born), Today);
        Assert.Equal(DateStatus.Ok, r.Status);
        Assert.Equal(D(expected), r.Value);
        Assert.Equal(DateRepair.Regrouped, r.Repair);
    }

    [Fact]
    public void Regrouping_lists_every_date_at_the_lowest_cost()
    {
        // B4 "10.8.81" read as "10881": two dots lost (1.8.81, 10.8.81) or a dot and a "1." lost (11.8.81), never one silently.
        var r = DateParser.Parse("10881", Born1981, Today);
        Assert.Equal(DateStatus.Ambiguous, r.Status);
        Assert.Equal(DateRepair.Regrouped, r.Repair);
        Assert.Equal([new DateOnly(1981, 8, 1), new DateOnly(1981, 8, 10), new DateOnly(1981, 8, 11)], r.Candidates.Select(c => c.Date));
    }

    [Theory]
    // A dot and a "1" are both a short stroke. Real readings of B1/B3 by the text reader, with the date in the booklet.
    [InlineData("51.93", "1992-03-14", new[] { "1993-01-05", "1993-11-05" })]    // 5.11.93: ".1" lost (or only a dot)
    [InlineData("210.25", "1948-06-11", new[] { "2025-10-02", "2025-10-21" })]   // 21.10.25: "1." lost (or only a dot)
    [InlineData("191.6", "1992-03-14", new[] { "2016-01-19", "2016-11-19" })]    // 19/1.16: same two readings as written
    [InlineData("12106.21", "1959-08-02", new[] { "2021-06-12" })]               // 12.06.21 with a dot read as "1"
    public void Dots_and_ones_lost_or_swapped_are_put_back(string raw, string born, string[] expected)
    {
        var r = DateParser.Parse(raw, D(born), Today);
        Assert.Equal(DateRepair.Regrouped, r.Repair);
        Assert.Equal(expected.Select(D), r.Candidates.Select(c => c.Date));
    }

    [Theory]
    // Four digits alone are d.m.yy; the century follows the pivot (and the birthdate when known).
    [InlineData("2586", null, "1986-05-02")]
    [InlineData("1286", null, "1986-02-01")]
    [InlineData("3415", null, "2015-04-03")]
    [InlineData("1912", "1959-08-02", "2012-09-01")]   // not a year of this life: 1.9.12
    public void Four_digits_alone_are_d_m_yy(string raw, string? born, string expected)
    {
        var r = DateParser.Parse(raw, born is null ? null : D(born), Today);
        Assert.Equal(D(expected), r.Value);
        Assert.Equal(DatePrecision.Day, r.Precision);
    }

    [Fact]
    public void Regrouping_keeps_written_separators_as_boundaries()
    {
        // "1312-2004" (B1, 13.12.2004 read with a lost dot): the dash stays a boundary, so the year is 2004.
        var r = DateParser.Parse("1312-2004", Born1992, Today);
        Assert.Equal(new DateOnly(2004, 12, 13), r.Value);
        Assert.Equal(DateRepair.Regrouped, r.Repair);
    }

    [Theory]
    [InlineData("13.02.")]   // trailing separator: the year is missing, not glued (B4, was 11.3.02)
    [InlineData("51.93.")]
    [InlineData("123")]
    [InlineData("123456789")]
    public void Not_regrouped(string raw) =>
        Assert.Equal(DateStatus.Missing, DateParser.Parse(raw, Born1959, Today).Status);

    [Fact]
    public void A_four_digit_year_stays_a_year()
    {
        var r = DateParser.Parse("1996", Born1981, Today);
        Assert.Equal(DatePrecision.Year, r.Precision);
        Assert.Equal(DateRepair.None, r.Repair);
    }
}
