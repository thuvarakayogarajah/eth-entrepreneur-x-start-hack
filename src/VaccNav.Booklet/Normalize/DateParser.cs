using System.Text.RegularExpressions;
using VaccNav.Engine.History;

namespace VaccNav.Booklet.Normalize;

public sealed record DateCandidate(DateOnly Date, DatePrecision Precision);

public enum DateStatus
{
    /// <summary>Exactly one reading.</summary>
    Ok,
    /// <summary>Several readings possible (e.g. "19/1.16", two-digit year with no birthdate).</summary>
    Ambiguous,
    /// <summary>Partly illegible ("?.06.2013"): known only to the month or year.</summary>
    Partial,
    /// <summary>No date written or nothing readable.</summary>
    Missing,
}

/// <summary>Parsed handwritten date: value only when exactly one reading is possible.</summary>
public sealed record DateReading(
    DateOnly? Value,
    DatePrecision? Precision,
    IReadOnlyList<DateCandidate> Candidates,
    DateStatus Status,
    string? Raw,
    string? Remainder)
{
    public static DateReading Missing(string? raw) => new(null, null, [], DateStatus.Missing, raw, raw);
}

/// <summary>
/// Deterministic parser for dates as written in Swiss booklets (always day before month).
/// Two-digit years get their century from the rule birthdate &lt;= date &lt;= today.
/// </summary>
public static partial class DateParser
{
    /// <summary>Oldest plausible date when the birthdate is unknown.</summary>
    private const int MaxAgeYears = 110;

    private static readonly Dictionary<string, int> Months = BuildMonths();

    public static DateReading Parse(string? raw, DateOnly? birthdate, DateOnly today)
    {
        if (string.IsNullOrWhiteSpace(raw)) return DateReading.Missing(raw);
        var text = raw.Trim();
        var lower = TextNorm.Fold(text);

        var min = birthdate ?? today.AddYears(-MaxAgeYears);

        // 1) Day.month.year (digits, or "?" for an illegible day/month).
        var m = DmyRegex().Match(text);
        if (m.Success && GluedDigits(text, m)) return DateReading.Missing(raw);
        if (m.Success)
        {
            var remainder = Remainder(text, m);
            var dayRaw = m.Groups["d"].Value;
            var monthRaw = m.Groups["m"].Value;
            var yearRaw = m.Groups["y"].Value;
            if (monthRaw.Contains('?') || yearRaw.Contains('?'))
                return new DateReading(null, null, [], DateStatus.Missing, raw, remainder);

            var years = Years(yearRaw, min, today);
            if (dayRaw.Contains('?'))
            {
                var partial = years
                    .Select(y => TryDate(y, int.Parse(monthRaw), 1))
                    .OfType<DateOnly>()
                    .Select(d => new DateCandidate(d, DatePrecision.Month))
                    .Distinct().ToList();
                return Result(partial, raw, remainder, partialStatus: true);
            }

            var candidates = new List<DateCandidate>();
            foreach (var (d, mo) in DayMonthReadings(m))
                foreach (var y in years)
                    if (TryDate(y, mo, d) is { } date) candidates.Add(new DateCandidate(date, DatePrecision.Day));
            return Result(candidates.Distinct().ToList(), raw, remainder);
        }

        // 2) Month name + year ("Mai 2015", "mai 2015", "14 mai 2015").
        var mn = MonthNameRegex().Match(lower);
        if (mn.Success && GluedDigits(lower, mn)) return DateReading.Missing(raw);
        if (mn.Success &&Months.TryGetValue(mn.Groups["mon"].Value.TrimEnd('.'), out var month))
        {
            var years = Years(mn.Groups["y"].Value, min, today);
            var dayGroup = mn.Groups["d"];
            var candidates = years
                .Select(y => dayGroup.Success
                    ? TryDate(y, month, int.Parse(dayGroup.Value)) is { } d ? new DateCandidate(d, DatePrecision.Day) : null
                    : new DateCandidate(new DateOnly(y, month, 1), DatePrecision.Month))
                .OfType<DateCandidate>().Distinct().ToList();
            return Result(candidates, raw, Remainder(lower, mn));
        }

        // 3) Month.year ("05.2015").
        var my = MonthYearRegex().Match(text);
        if (my.Success && GluedDigits(text, my)) return DateReading.Missing(raw);
        if (my.Success)
        {
            var mo = int.Parse(my.Groups["m"].Value);
            var candidates = mo is >= 1 and <= 12
                ? [new DateCandidate(new DateOnly(int.Parse(my.Groups["y"].Value), mo, 1), DatePrecision.Month)]
                : new List<DateCandidate>();
            return Result(candidates, raw, Remainder(text, my));
        }

        // 4) Year only ("1977").
        var yo = YearRegex().Match(text);
        if (yo.Success && GluedDigits(text, yo)) return DateReading.Missing(raw);
        if (yo.Success)
            return Result([new DateCandidate(new DateOnly(int.Parse(yo.Value), 1, 1), DatePrecision.Year)], raw, Remainder(text, yo));

        return DateReading.Missing(raw);
    }

    private static DateReading Result(List<DateCandidate> candidates, string raw, string? remainder, bool partialStatus = false)
    {
        if (candidates.Count == 0) return new DateReading(null, null, [], DateStatus.Missing, raw, remainder);
        if (candidates.Count == 1)
        {
            var c = candidates[0];
            return new DateReading(c.Date, c.Precision, candidates, partialStatus ? DateStatus.Partial : DateStatus.Ok, raw, remainder);
        }
        return new DateReading(null, null, candidates.OrderBy(c => c.Date).ToList(), DateStatus.Ambiguous, raw, remainder);
    }

    /// <summary>
    /// Day/month readings. A "/" between consistent "/" separators is a separator. A "/" mixed with other separators
    /// ("19/1.16") may also be a "1" with a missing dot, so both readings are kept: 19.1.16 and 19.11.16.
    /// </summary>
    private static IEnumerable<(int Day, int Month)> DayMonthReadings(Match m)
    {
        var d = int.Parse(m.Groups["d"].Value);
        var mo = int.Parse(m.Groups["m"].Value);
        yield return (d, mo);

        var s1 = m.Groups["s1"].Value.Trim();
        var s2 = m.Groups["s2"].Value.Trim();
        var mixed = s1 != s2;
        if (!mixed) yield break;
        if (s1 == "/" && m.Groups["m"].Value.Length == 1) yield return (d, int.Parse("1" + m.Groups["m"].Value));
        if (s1 == "/" && m.Groups["d"].Value.Length == 1) yield return (int.Parse(m.Groups["d"].Value + "1"), mo);
        if (s2 == "/" && m.Groups["m"].Value.Length == 1) yield return (d, int.Parse(m.Groups["m"].Value + "1"));
    }

    private static IEnumerable<int> Years(string yearRaw, DateOnly min, DateOnly today)
    {
        var y = int.Parse(yearRaw);
        if (yearRaw.Length == 4) return [y];
        var options = new[] { 1900 + y, 2000 + y };
        var inRange = options.Where(c => c >= min.Year && c <= today.Year).ToArray();
        // Nothing in range: keep both, plausibility flags the problem instead of us picking a century.
        return inRange.Length > 0 ? inRange : options;
    }

    private static DateOnly? TryDate(int y, int m, int d) =>
        m is >= 1 and <= 12 && d >= 1 && d <= DateTime.DaysInMonth(y, m) && y is >= 1800 and <= 2200
            ? new DateOnly(y, m, d)
            : null;

    /// <summary>
    /// True if the word holding the match has other digits glued to it ("03.11.20%5", "1312-2004"): part of the date
    /// was not understood, so the part that fits is not taken (it would be 03.11.2020 and "2004"). Text reading (OCR)
    /// often drops a dot or misreads a digit as a sign. A note after a space ("12.09.2026 1/2") is not glued.
    /// </summary>
    private static bool GluedDigits(string text, Match m)
    {
        var start = m.Index;
        while (start > 0 && !char.IsWhiteSpace(text[start - 1])) start--;
        var end = m.Index + m.Length;
        while (end < text.Length && !char.IsWhiteSpace(text[end])) end++;
        return text[start..m.Index].Any(char.IsDigit) || text[(m.Index + m.Length)..end].Any(char.IsDigit);
    }

    private static string? Remainder(string text, Match m)
    {
        var rest = (text[..m.Index] + " " + text[(m.Index + m.Length)..]).Trim();
        return rest.Length == 0 ? null : rest;
    }

    private static Dictionary<string, int> BuildMonths()
    {
        var names = new[]
        {
            "januar jan janvier janv gennaio january",
            "februar feb fevrier fevr fev febbraio february",
            "marz maerz mars marzo march mar",
            "april apr avril avr aprile",
            "mai maggio may",
            "juni jun juin giugno june",
            "juli jul juillet juil luglio july",
            "august aug aout agosto",
            "september sept sep septembre settembre",
            "oktober okt octobre oct ottobre october",
            "november nov novembre",
            "dezember dez decembre dec dicembre december",
        };
        var map = new Dictionary<string, int>(StringComparer.Ordinal);
        for (var i = 0; i < names.Length; i++)
            foreach (var n in names[i].Split(' '))
                map[n] = i + 1;
        return map;
    }

    [GeneratedRegex(@"(?<![\d?])(?<d>[\d?]{1,2})\s*(?<s1>[./\-]|\s)\s*(?<m>[\d?]{1,2})\s*(?<s2>[./\-]|\s)\s*(?<y>\d{4}|\d{2})(?!\d)")]
    private static partial Regex DmyRegex();

    [GeneratedRegex(@"(?:(?<d>\d{1,2})\.?\s+)?(?<mon>[a-z]{3,9}\.?)\s+(?<y>\d{4}|\d{2})(?!\d)")]
    private static partial Regex MonthNameRegex();

    [GeneratedRegex(@"(?<!\d)(?<m>\d{1,2})\s*[./]\s*(?<y>(?:19|20)\d{2})(?!\d)")]
    private static partial Regex MonthYearRegex();

    [GeneratedRegex(@"(?<!\d)(?:18|19|20)\d{2}(?!\d)")]
    private static partial Regex YearRegex();
}
