using System.Text;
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

/// <summary>How far the text had to be repaired before it gave a date. Anything but <see cref="None"/> is flagged.</summary>
public enum DateRepair
{
    /// <summary>Read as written.</summary>
    None,
    /// <summary>Letters or signs inside the date read as the digits they resemble ("22.6.OS" → 22.6.05, "20%5" → "20?5").</summary>
    Characters,
    /// <summary>Dots and ones lost or swapped, rebuilt with the fewest edits ("2910.24" → 29.10.24, "51.93" → 5.1. or 5.11.93).</summary>
    Regrouped,
}

/// <summary>Parsed handwritten date: value only when exactly one reading is possible.</summary>
public sealed record DateReading(
    DateOnly? Value,
    DatePrecision? Precision,
    IReadOnlyList<DateCandidate> Candidates,
    DateStatus Status,
    string? Raw,
    string? Remainder,
    DateRepair Repair = DateRepair.None,
    bool Approximate = false)
{
    public static DateReading Missing(string? raw) => new(null, null, [], DateStatus.Missing, raw, raw);
}

/// <summary>
/// Deterministic parser for dates as written in Swiss booklets (always day before month) and as a text reader returns
/// them. No guessing: every rule below either reads the date as written, or lists all the dates the text can mean.
/// <list type="number">
/// <item>As written: d.m.y with any of . / - , : ; space (repeated or spaced), Roman months ("14.V.84"), ISO
/// "2015-05-14", month names (de/fr/it/en), month.year, year, flu season "2015/16" (both years). Two-digit years get
/// their century from birthdate &lt;= date &lt;= today; when both fit, yy up to this year is 20yy, above it 19yy. "?" marks an illegible character: illegible day → month
/// precision, illegible month → year precision, one illegible year digit → every year that fits.</item>
/// <item>Characters: a word with digits whose short letter runs or signs make it unreadable is read again with
/// look-alikes as digits (O/o/D/Q→0, I/l/i/|/!→1, Z/z→2, S/s/$→5, G/b→6, T→7, B/&amp;→8, g/q→9; %, #, * → "?").</item>
/// <item>Dots and ones: digits and separators that are no date. A dot and a "1" are both a short stroke and get lost or
/// swapped; every date reachable with the fewest such edits (at most two) between birth (or 110 years ago) and today is
/// offered ("2910.24" → 29.10.24, "51.93" → 5.1.93 or 5.11.93). Four digits alone are d.m.yy ("2586" → 2.5.86) unless
/// they are a year of the person's life ("1977").</item>
/// </list>
/// Digits glued to a date that fits ("03.11.20%5") mean part of it was not understood: the part that fits is never
/// taken alone. "ca."/"env."/"~" mark the date approximate; "vor/avant/before 2000" is no date.
/// </summary>
public static partial class DateParser
{
    /// <summary>Oldest plausible date when the birthdate is unknown.</summary>
    private const int MaxAgeYears = 110;

    /// <summary>More readings than this from one illegible year digit are no help: the date counts as missing.</summary>
    private const int MaxCandidates = 6;

    private static readonly Dictionary<string, int> Months = BuildMonths();

    private static readonly Dictionary<char, char> LookAlikes = new()
    {
        ['O'] = '0', ['o'] = '0', ['D'] = '0', ['Q'] = '0',
        ['I'] = '1', ['l'] = '1', ['i'] = '1', ['|'] = '1', ['!'] = '1',
        ['Z'] = '2', ['z'] = '2',
        ['S'] = '5', ['s'] = '5', ['$'] = '5',
        ['G'] = '6', ['b'] = '6',
        ['T'] = '7',
        ['B'] = '8', ['&'] = '8',
        ['g'] = '9', ['q'] = '9',
        ['%'] = '?', ['#'] = '?', ['*'] = '?',
    };

    public static DateReading Parse(string? raw, DateOnly? birthdate, DateOnly today)
    {
        if (string.IsNullOrWhiteSpace(raw)) return DateReading.Missing(raw);
        // Dash-like signs (en dash, minus) are a dash; other dot-like signs are a dot.
        var text = Separators().Replace(Regex.Replace(raw.Trim(), "[‐-―−－]", "-"), ".");
        var lower = TextNorm.Fold(text);
        var min = birthdate ?? today.AddYears(-MaxAgeYears);

        // "vor 2000", "avant 1990": a bound, not a date.
        if (Relative().IsMatch(lower)) return DateReading.Missing(raw);
        var approximate = Approximate().IsMatch(lower);

        var reading = ParseWritten(text, raw, min, today);
        var repairedText = text;
        if (reading.Status == DateStatus.Missing)
        {
            repairedText = RepairCharacters(text);
            if (repairedText != text && ParseWritten(repairedText, raw, min, today) is { Status: not DateStatus.Missing } repaired)
                reading = repaired with { Repair = DateRepair.Characters };
        }
        if (reading.Status == DateStatus.Missing && Reconstruct(repairedText, raw, min, today) is { } rebuilt)
            reading = rebuilt;

        return approximate && reading.Status != DateStatus.Missing ? reading with { Approximate = true } : reading;
    }

    // ------------------------------------------------------------------ 1) as written

    private static DateReading ParseWritten(string text, string raw, DateOnly min, DateOnly today)
    {
        var lower = TextNorm.Fold(text);

        // ISO "2015-05-14" (year first, four digits): printed certificates and copies.
        var iso = IsoRegex().Match(text);
        if (iso.Success && !Glued(text, iso))
        {
            var date = TryDate(int.Parse(iso.Groups["y"].Value), int.Parse(iso.Groups["m"].Value), int.Parse(iso.Groups["d"].Value));
            return Result(date is { } d ? [new DateCandidate(d, DatePrecision.Day)] : [], raw, Remainder(text, iso));
        }

        // Day.month.year (digits or Roman month, "?" for an illegible character). Two different dates in one field: both.
        var dmys = DmyRegex().Matches(text).Where(m => !Glued(text, m)).ToList();
        if (dmys.Count > 0)
        {
            var readings = dmys.Select(m => Dmy(m, text, raw, min, today)).ToList();
            if (readings.Count == 1 || readings.All(r => r.Status == DateStatus.Missing)) return readings[0];
            var all = readings.SelectMany(r => r.Candidates).Distinct().ToList();
            return Result(all, raw, readings[0].Remainder, forceAmbiguous: all.Count > 1);
        }
        if (DmyRegex().IsMatch(text)) return DateReading.Missing(raw); // only glued matches: not understood

        // Month name + year ("Mai 2015", "14 mai 2015", "1er mai 2015").
        var mn = MonthNameRegex().Match(lower);
        if (mn.Success && !Glued(lower, mn) && Months.TryGetValue(mn.Groups["mon"].Value.TrimEnd('.'), out var month))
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

        // Flu season "2015/16", "2015-2016": either year.
        var season = SeasonRegex().Match(text);
        if (season.Success && !Glued(text, season))
        {
            var y1 = int.Parse(season.Groups["y1"].Value);
            var y2Raw = season.Groups["y2"].Value;
            var y2 = y2Raw.Length == 2 ? y1 / 100 * 100 + int.Parse(y2Raw) : int.Parse(y2Raw);
            if (y2 == y1 + 1)
                return Result([new(new DateOnly(y1, 1, 1), DatePrecision.Year), new(new DateOnly(y2, 1, 1), DatePrecision.Year)],
                    raw, Remainder(text, season));
        }

        // Month.year ("05.2015").
        var my = MonthYearRegex().Match(text);
        if (my.Success && !Glued(text, my))
        {
            var mo = int.Parse(my.Groups["m"].Value);
            var candidates = mo is >= 1 and <= 12
                ? [new DateCandidate(new DateOnly(int.Parse(my.Groups["y"].Value), mo, 1), DatePrecision.Month)]
                : new List<DateCandidate>();
            return Result(candidates, raw, Remainder(text, my));
        }

        // Year only ("1977"). Four digits alone that cannot be a year of this person's life ("2586") are d.m.yy instead
        // (stage 3).
        var yo = YearRegex().Match(text);
        var bareDigits = FourDigits().IsMatch(text.Trim());
        if (yo.Success && !Glued(text, yo) && (!bareDigits || int.Parse(yo.Value) is var y && y >= min.Year && y <= today.Year))
            return Result([new DateCandidate(new DateOnly(int.Parse(yo.Value), 1, 1), DatePrecision.Year)], raw, Remainder(text, yo));

        return DateReading.Missing(raw);
    }

    private static DateReading Dmy(Match m, string text, string raw, DateOnly min, DateOnly today)
    {
        var remainder = Remainder(text, m);
        var dayRaw = m.Groups["d"].Value;
        var monthRaw = m.Groups["m"].Value;
        var yearRaw = m.Groups["y"].Value;
        var years = YearsWithIllegible(yearRaw, min, today);
        if (years.Count == 0) return new DateReading(null, null, [], DateStatus.Missing, raw, remainder);

        // Illegible month: only the year is known.
        if (monthRaw.Contains('?'))
            return Result(years.Select(y => new DateCandidate(new DateOnly(y, 1, 1), DatePrecision.Year)).ToList(), raw, remainder,
                partialStatus: true);
        var month = Month(monthRaw);
        if (month is null) return new DateReading(null, null, [], DateStatus.Missing, raw, remainder);

        // Illegible day: only month and year are known.
        if (dayRaw.Contains('?'))
            return Result(years.Select(y => TryDate(y, month.Value, 1)).OfType<DateOnly>()
                .Select(d => new DateCandidate(d, DatePrecision.Month)).Distinct().ToList(), raw, remainder, partialStatus: true);

        var candidates = new List<DateCandidate>();
        foreach (var (d, mo) in DayMonthReadings(m, month.Value))
            foreach (var y in years)
                if (TryDate(y, mo, d) is { } date) candidates.Add(new DateCandidate(date, DatePrecision.Day));
        // A year rebuilt from an illegible digit only counts where it is a real date in range.
        if (yearRaw.Contains('?')) candidates = candidates.Where(c => c.Date >= min && c.Date <= today).ToList();
        return Result(candidates.Distinct().ToList(), raw, remainder);
    }

    // ------------------------------------------------------------------ 2) look-alike characters

    /// <summary>
    /// In words that hold a digit, letter runs of at most two letters and signs are read as the digits they resemble.
    /// Longer letter runs are words ("Boostrix", "Mai") and stay. Text without such a word is returned unchanged.
    /// </summary>
    private static string RepairCharacters(string text)
    {
        var sb = new StringBuilder(text.Length);
        foreach (var word in Regex.Split(text, @"(\s+)"))
        {
            if (!word.Any(char.IsDigit)) { sb.Append(word); continue; }
            var i = 0;
            while (i < word.Length)
            {
                if (!IsRunChar(word[i])) { sb.Append(word[i++]); continue; }
                var start = i;
                while (i < word.Length && IsRunChar(word[i])) i++;
                var run = word[start..i];
                sb.Append(run.Length <= 2 && run.All(LookAlikes.ContainsKey) ? string.Concat(run.Select(c => LookAlikes[c])) : run);
            }
        }
        return sb.ToString();

        static bool IsRunChar(char c) => char.IsLetter(c) || LookAlikes.ContainsKey(c);
    }

    // ------------------------------------------------------------------ 3) best fit for digits and separators

    // Costs of the slips a hand or a text reader makes in a date (whole numbers, so a half step can break ties).
    /// <summary>A dot lost: the most common slip ("2910.24").</summary>
    private const int CostLostDot = 4;
    /// <summary>A dot lost together with a "1" beside it ("5.11.93" read as "51.93").</summary>
    private const int CostLostDotAndOne = 5;
    /// <summary>A "1" lost beside a dot, or a "1" read as a dot or a dot as a "1".</summary>
    private const int CostOneOrSwap = 6;
    /// <summary>A digit read as one that looks alike (<see cref="LookAlikeDigits"/>): "2030.25" for 20.10.25.</summary>
    private const int CostDigit = 6;
    /// <summary>Tie-break: one field zero-padded and the other not ("1.08.81") is an unusual way to write.</summary>
    private const int CostOddPadding = 1;
    /// <summary>Most a rebuilt date may cost: two lost dots, or a lost dot and one other slip.</summary>
    private const int MaxCost = 10;

    /// <summary>Digits a text reader confuses; a "1" (one short stroke) most of all.</summary>
    private static readonly (char A, char B)[] LookAlikeDigits =
        [('1', '7'), ('1', '4'), ('1', '3'), ('3', '8'), ('5', '6'), ('6', '8'), ('0', '8'), ('0', '6'), ('4', '9'), ('2', '7')];

    /// <summary>
    /// Text of digits and separators that is no date as written: the best fit is taken. Each way the text can be put
    /// right costs the slips it assumes (<see cref="CostLostDot"/> … <see cref="CostDigit"/>, at most
    /// <see cref="MaxCost"/>); the cheapest date between <paramref name="min"/> and today wins, and only dates that cost
    /// exactly as little are offered as choices. "2910.24" → 29.10.24; "201025" → 20.10.25 (six digits: dd.mm.yy);
    /// "2030.25" → 20.10.25 (no month 30: a "1" read as "3"); "1312-2004" → 13.12.2004; "10881" → 10.8.81 (not 1.08.81);
    /// "191.6" → 19.1. or 19.11.16 (a real tie). Four digits alone are d.m.yy. A trailing separator ("13.02.") says the
    /// year is missing: not rebuilt.
    /// </summary>
    private static DateReading? Reconstruct(string text, string raw, DateOnly min, DateOnly today)
    {
        var t = text.Trim();
        if (!DigitsAndSeparators().IsMatch(t)) return null;
        t = Regex.Replace(t, @"[./\-\s]+", ".");
        var digitCount = t.Count(char.IsDigit);
        // A dot after a whole date ("2030.25.") is the writer's full stop; after "13.02." the year is missing.
        if (t.EndsWith('.') && digitCount >= 6) t = t.TrimEnd('.');
        if (t.StartsWith('.') || t.EndsWith('.')) return null;
        // d.m.yy has at least four digits: fewer would mean inventing one.
        if (digitCount is < 4 or > 8) return null;

        // Four digits alone: day, month, two-digit year ("2586" → 2.5.86).
        if (t.Length == 4 && digitCount == 4)
            return Rebuilt(Dotted($"{t[0]}.{t[1]}.{t[2..]}", min, today).Select(c => c.Candidate).ToList(), raw);

        // Cheapest first. A date found at some cost may still be beaten by a tie-break, so look one step further.
        var byCost = new List<List<string>> { new() { t } };
        var seen = new HashSet<string>(StringComparer.Ordinal) { t };
        var found = new List<(DateCandidate Candidate, int Cost)>();
        for (var cost = 1; cost <= MaxCost; cost++)
        {
            if (found.Count > 0 && cost > found.Min(f => f.Cost)) break;
            var level = new List<string>();
            for (var from = 0; from < cost; from++)
                foreach (var s in byCost[from])
                    foreach (var (edited, w) in OneEdit(s))
                        if (from + w == cost && seen.Add(edited)) level.Add(edited);
            byCost.Add(level);
            found.AddRange(level.SelectMany(v => Dotted(v, min, today)).Select(d => (d.Candidate, cost + d.Penalty)));
        }
        if (found.Count == 0) return null;
        var best = found.Min(f => f.Cost);
        return Rebuilt(found.Where(f => f.Cost == best).Select(f => f.Candidate).Distinct().ToList(), raw);

        static DateReading? Rebuilt(List<DateCandidate> candidates, string raw) =>
            candidates.Count is 0 or > MaxCandidates ? null : Result(candidates, raw, null) with { Repair = DateRepair.Regrouped };
    }

    /// <summary>Every text one slip away, with its cost.</summary>
    private static IEnumerable<(string Text, int Cost)> OneEdit(string s)
    {
        for (var i = 0; i <= s.Length; i++)
        {
            yield return (s.Insert(i, "."), CostLostDot);
            yield return (s.Insert(i, ".1"), CostLostDotAndOne);
            yield return (s.Insert(i, "1."), CostLostDotAndOne);
        }
        for (var i = 0; i < s.Length; i++)
        {
            if (s[i] == '.')
            {
                yield return (s.Insert(i, "1"), CostOneOrSwap);
                yield return (s.Insert(i + 1, "1"), CostOneOrSwap);
                yield return (s[..i] + "1" + s[(i + 1)..], CostOneOrSwap);
                continue;
            }
            if (s[i] == '1') yield return (s[..i] + "." + s[(i + 1)..], CostOneOrSwap);
            foreach (var (a, b) in LookAlikeDigits)
            {
                if (s[i] == a) yield return (s[..i] + b + s[(i + 1)..], CostDigit);
                else if (s[i] == b) yield return (s[..i] + a + s[(i + 1)..], CostDigit);
            }
        }
    }

    /// <summary>
    /// Dates from exactly "d.m.y" (1–2, 1–2, 2 or 4 digits) between <paramref name="min"/> and today, with the tie-break
    /// cost of how it is written.
    /// </summary>
    private static IEnumerable<(DateCandidate Candidate, int Penalty)> Dotted(string s, DateOnly min, DateOnly today)
    {
        var parts = s.Split('.');
        if (parts.Length != 3 || parts.Any(p => p.Length == 0)) yield break;
        var (d, m, y) = (parts[0], parts[1], parts[2]);
        if (d.Length > 2 || m.Length > 2 || y.Length is not (2 or 4)) yield break;
        var padded = (string f) => f.Length == 2 && f[0] == '0';
        var penalty = (padded(d) && m.Length == 1) || (padded(m) && d.Length == 1) ? CostOddPadding : 0;
        foreach (var year in Years(y, min, today))
            if (TryDate(year, int.Parse(m), int.Parse(d)) is { } date && date >= min && date <= today)
                yield return (new DateCandidate(date, DatePrecision.Day), penalty);
    }

    // ------------------------------------------------------------------ helpers

    private static DateReading Result(List<DateCandidate> candidates, string raw, string? remainder, bool partialStatus = false,
        bool forceAmbiguous = false)
    {
        if (candidates.Count == 0) return new DateReading(null, null, [], DateStatus.Missing, raw, remainder);
        if (candidates.Count == 1 && !forceAmbiguous)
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
    private static IEnumerable<(int Day, int Month)> DayMonthReadings(Match m, int month)
    {
        var dRaw = m.Groups["d"].Value;
        var mRaw = m.Groups["m"].Value;
        var d = int.Parse(dRaw);
        yield return (d, month);

        var s1 = m.Groups["s1"].Value.Trim();
        var s2 = m.Groups["s2"].Value.Trim();
        if (s1 == s2 || !mRaw.All(char.IsDigit)) yield break;
        if (s1 == "/" && mRaw.Length == 1) yield return (d, int.Parse("1" + mRaw));
        if (s1 == "/" && dRaw.Length == 1) yield return (int.Parse(dRaw + "1"), month);
        if (s2 == "/" && mRaw.Length == 1) yield return (d, int.Parse(mRaw + "1"));
    }

    private static int? Month(string raw)
    {
        if (raw.All(char.IsDigit)) return int.Parse(raw) is var n and >= 1 and <= 12 ? n : null;
        return raw.ToUpperInvariant() switch
        {
            "I" => 1, "II" => 2, "III" => 3, "IV" => 4, "V" => 5, "VI" => 6,
            "VII" => 7, "VIII" => 8, "IX" => 9, "X" => 10, "XI" => 11, "XII" => 12,
            _ => null,
        };
    }

    private static IEnumerable<int> Years(string yearRaw, DateOnly min, DateOnly today)
    {
        var y = int.Parse(yearRaw);
        if (yearRaw.Length == 4) return [y];
        var options = new[] { 1900 + y, 2000 + y };
        var inRange = options.Where(c => c >= min.Year && c <= today.Year).ToArray();
        // Both fit (birthdate unknown, or 100+ years old): up to this year's two digits it is 20yy, above that 19yy.
        if (inRange.Length == 2) return [y <= today.Year % 100 ? 2000 + y : 1900 + y];
        // Nothing in range: keep both, plausibility flags the problem instead of us picking a century.
        return inRange.Length > 0 ? inRange : options;
    }

    /// <summary>Years for a year field; one "?" gives every year in range with that digit filled in, two or more none.</summary>
    private static List<int> YearsWithIllegible(string yearRaw, DateOnly min, DateOnly today)
    {
        var unknown = yearRaw.Count(c => c == '?');
        if (unknown == 0) return Years(yearRaw, min, today).ToList();
        if (unknown > 1) return [];
        var years = Enumerable.Range(0, 10)
            .SelectMany(digit => Years(yearRaw.Replace('?', (char)('0' + digit)), min, today))
            .Where(y => y >= min.Year && y <= today.Year)
            .Distinct().Order().ToList();
        return years.Count <= MaxCandidates ? years : [];
    }

    private static DateOnly? TryDate(int y, int m, int d) =>
        m is >= 1 and <= 12 && d >= 1 && y is >= 1800 and <= 2200 && d <= DateTime.DaysInMonth(y, m)
            ? new DateOnly(y, m, d)
            : null;

    /// <summary>
    /// True if the word holding the match has more digits, look-alike letters or signs glued to it ("03.11.20%5",
    /// "1312-2004", "22.6.OS"): part of the date was not understood, so the part that fits is not taken alone. A note
    /// after a space ("12.09.2026 1/2"), punctuation, or a whole word stuck to it ("14.5.84Boostrix") is not glued.
    /// </summary>
    private static bool Glued(string text, Match m)
    {
        var start = m.Index;
        while (start > 0 && !char.IsWhiteSpace(text[start - 1])) start--;
        var end = m.Index + m.Length;
        while (end < text.Length && !char.IsWhiteSpace(text[end])) end++;
        return Suspicious(text[start..m.Index], atEnd: false) || Suspicious(text[(m.Index + m.Length)..end], atEnd: true);

        static bool Suspicious(string rest, bool atEnd)
        {
            if (rest.Any(char.IsDigit) || rest.Any(c => c is '%' or '#' or '*' or '&' or '$' or '?' or '|' or '!')) return true;
            // A run of one or two letters touching the date is a misread digit; a word of three or more letters is text.
            var touching = atEnd
                ? new string(rest.TakeWhile(char.IsLetter).ToArray())
                : new string(rest.Reverse().TakeWhile(char.IsLetter).ToArray());
            return touching.Length is 1 or 2;
        }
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

    /// <summary>Other separators a hand or a text reader produces, read as a dot.</summary>
    [GeneratedRegex(@"[,;:·•_'’`․‧˙¸‚．，：／]")]
    private static partial Regex Separators();

    /// <summary>
    /// Day, month (digits or Roman), year. Both separators are signs ("14. 5. 84") or both are spaces ("14 5 84"); a
    /// mix would read a dose note as a date ("1/2 12.09.2026" is not 1.2.2012).
    /// </summary>
    [GeneratedRegex(@"(?<![\d?])(?<d>[\d?]{1,2})(?:\s*(?<s1>[./\-]+)\s*(?<m>[\d?]{1,2}|(?i:[ivx]{1,4}))\s*(?<s2>[./\-]+)\s*|\s+(?<m>[\d?]{1,2}|(?i:[ivx]{1,4}))\s+)(?<y>[\d?]{4}|[\d?]{2})(?![\d?])")]
    private static partial Regex DmyRegex();

    [GeneratedRegex(@"(?<!\d)(?<y>(?:18|19|20)\d{2})\s*[-./]\s*(?<m>\d{1,2})\s*[-./]\s*(?<d>\d{1,2})(?!\d)")]
    private static partial Regex IsoRegex();

    [GeneratedRegex(@"(?:(?<d>\d{1,2})(?:er|re)?\.?\s*)?(?<![a-z])(?<mon>[a-z]{3,9}\.?)\s*(?<y>\d{4}|\d{2})(?!\d)")]
    private static partial Regex MonthNameRegex();

    [GeneratedRegex(@"(?<!\d)(?<y1>(?:19|20)\d{2})\s*[/\-]\s*(?<y2>(?:19|20)\d{2}|\d{2})(?!\d)")]
    private static partial Regex SeasonRegex();

    [GeneratedRegex(@"(?<!\d)(?<m>\d{1,2})\s*[./]\s*(?<y>(?:19|20)\d{2})(?!\d)")]
    private static partial Regex MonthYearRegex();

    [GeneratedRegex(@"(?<!\d)(?:18|19|20)\d{2}(?!\d)")]
    private static partial Regex YearRegex();

    [GeneratedRegex(@"^[\d./\-\s]+$")]
    private static partial Regex DigitsAndSeparators();

    [GeneratedRegex(@"^\d{4}$")]
    private static partial Regex FourDigits();

    [GeneratedRegex(@"(?<![a-z])(?:vor|avant|prima|before|bis|jusqu|nach|apres|dopo|after|seit|depuis|since)\s+\d")]
    private static partial Regex Relative();

    [GeneratedRegex(@"(?:(?<![a-z])(?:ca|circa|env|environ|etwa|ungef[a-z]*|approx[a-z]*|vers|verso)\b\.?)|~|±")]
    private static partial Regex Approximate();
}
