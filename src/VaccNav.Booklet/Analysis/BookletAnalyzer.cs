using System.Text.RegularExpressions;
using VaccNav.Booklet.Normalize;
using VaccNav.Booklet.Reading;
using VaccNav.Engine.Catalog;
using VaccNav.Engine.History;

namespace VaccNav.Booklet.Analysis;

/// <summary>A row as read: first pass (page), optional second pass (enlarged crop) and the crop for the review screen.</summary>
public sealed record RowRead(RowTranscript First, RowTranscript? Second, string? Crop);

/// <summary>A page as read.</summary>
public sealed record PageRead(int Page, int Photo, string Side, PageTranscript Transcript, IReadOnlyList<RowRead> Rows,
    PageStatus Status = PageStatus.Read)
{
    /// <summary>A page that could not be read: no transcript, no rows.</summary>
    public static PageRead NotRead(int page, int photo, string side, PageStatus status) =>
        new(page, photo, side, new PageTranscript(null, null, []), [], status);
}

/// <summary>
/// Everything after the model: normalise, compare the two readings, check plausibility, run the impact analysis.
/// Fixed logic only, no model calls, so it is fully testable.
/// </summary>
public sealed partial class BookletAnalyzer(ProductCatalog catalog, IHistoryEvaluator evaluator, BookletOptions options)
{
    public BookletResult Analyze(IReadOnlyList<PageRead> pages, DateOnly today, bool secondPassEnabled, string model, long elapsedMs = 0)
    {
        var warnings = new List<string>();
        var birth = ReadBirthdate(pages, today);

        // 1) Normalise both readings of every row and merge them.
        var drafts = new List<Draft>();
        foreach (var page in pages)
        {
            var hint = HeaderAntigens(page.Transcript.PageHeader);
            foreach (var row in page.Rows)
            {
                if (row.First.IsEmpty && (row.Second?.IsEmpty ?? true)) continue;
                var first = RowInterpreter.Interpret("page", row.First, catalog, birth.Value, today);
                var second = row.Second is null || row.Second.IsEmpty
                    ? null
                    : RowInterpreter.Interpret("row", row.Second, catalog, birth.Value, today);
                drafts.Add(Merge(page, row, first, second, hint));
            }
        }

        // 2) Plausibility across entries.
        Plausibility(drafts, birth.Value, today);

        // 3) Confidence and impact.
        var entries = new List<BookletEntry>();
        foreach (var d in drafts)
        {
            var uncertain = d.Flags.Any(f => !Flags.InfoOnly.Contains(f));
            var impact = uncertain ? ImpactOf(d, drafts, birth.Value, today) : Impact.None;
            entries.Add(d.ToEntry(uncertain ? EntryConfidence.NeedsReview : EntryConfidence.High, impact, Suggestions(d)));
        }

        var queue = entries.Where(e => e.Impact == Impact.ImpactsResult).Select(e => e.Id).ToList();
        if (birth.Confidence != "high") warnings.Add("BIRTHDATE_UNCERTAIN");

        if (pages.Any(p => p.Status == PageStatus.Unreadable)) warnings.Add("PAGE_UNREADABLE");
        if (pages.Any(p => p.Status == PageStatus.TimedOut)) warnings.Add("READ_TIMEOUT");

        var covered = entries
            .SelectMany(e => e.Antigens.Concat(e.Alternatives.SelectMany(a => a.Antigens)))
            .ToHashSet(StringComparer.Ordinal);
        // With a page not read, "no entry for X" cannot be said: X may be on that page.
        var missing = pages.All(p => p.Status == PageStatus.Read)
            ? CoreVaccines.All.Where(v => !CoreVaccines.AntigensByVaccine[v].Overlaps(covered)).ToList()
            : [];

        return new BookletResult(
            birth,
            pages.Select(p => new BookletPage(p.Page, p.Photo, p.Side, p.Transcript.PageHeader, p.Rows.Count, p.Status)).ToList(),
            entries, queue, missing, model, secondPassEnabled, warnings, elapsedMs);
    }

    // ------------------------------------------------------------------ birthdate

    private static BirthdateReading ReadBirthdate(IReadOnlyList<PageRead> pages, DateOnly today)
    {
        var raws = pages.Select(p => p.Transcript.BirthdateRaw).Where(r => !string.IsNullOrWhiteSpace(r)).Distinct().ToList();
        if (raws.Count == 0) return new BirthdateReading(null, "missing", null);
        var parsed = raws.Select(r => DateParser.Parse(r, null, today)).ToList();
        var values = parsed.Where(p => p.Value is not null).Select(p => p.Value!.Value).Distinct().ToList();
        var first = parsed[0];
        var ok = values.Count == 1
            && parsed.All(p => p.Status == DateStatus.Ok && p.Precision == DatePrecision.Day && p.Repair == DateRepair.None && !p.Approximate)
            && values[0] <= today && values[0] > today.AddYears(-120) && !raws.Any(r => r!.Contains('?'));
        return new BirthdateReading(values.Count == 1 ? values[0] : null, ok ? "high" : "needs_review", first.Raw);
    }

    // ------------------------------------------------------------------ consensus

    private sealed class Draft
    {
        public required string Id;
        public required int Page;
        public required int Row;
        public required RowReading Primary;
        public RowReading? Other;
        public required RowTranscript Transcript;
        public required string? Crop;
        public required HashSet<string> Flags;
        public required List<DateCandidate> Candidates;
        public required IReadOnlySet<string>? HeaderHint;

        public DateOnly? Date => Candidates.Count == 1 ? Candidates[0].Date : null;
        public DatePrecision? Precision => Candidates.Count == 1 ? Candidates[0].Precision : null;

        public IEnumerable<IReadOnlyList<string>> AntigenVariants()
        {
            yield return Primary.Product.Antigens;
            if (Other is not null && !Other.Product.Antigens.SequenceEqual(Primary.Product.Antigens))
                yield return Other.Product.Antigens;
        }

        public BookletEntry ToEntry(EntryConfidence confidence, Impact impact, IReadOnlyList<ProductSuggestion> suggestions)
        {
            var alternatives = new List<EntryAlternative>();
            if (Other is not null && !SameReading(Primary, Other))
                alternatives.Add(new EntryAlternative(Other.Pass, ToDate(Other), Other.Product.Product, Other.Product.Antigens));
            return new BookletEntry(
                Id, Page, Row,
                new EntryDate(Date, Precision, Candidates, Primary.Date.Raw),
                Primary.Product.Product,
                Transcript.ProductRaw,
                Transcript.Label,
                Primary.Product.Antigens,
                Primary.Product.Kind,
                Primary.Source,
                Primary.Notes.DoseNumber ?? Other?.Notes.DoseNumber,
                Primary.Notes.DoseTotal ?? Other?.Notes.DoseTotal,
                Primary.Notes.Booster || (Other?.Notes.Booster ?? false),
                Primary.Notes.Provenance != Provenance.Original ? Primary.Notes.Provenance : Other?.Notes.Provenance ?? Provenance.Original,
                confidence,
                Flags.Order(StringComparer.Ordinal).ToList(),
                impact,
                alternatives,
                suggestions,
                Crop);
        }
    }

    /// <summary>Suggestions only when neither reading recognised the product; from the handwriting, else the label.</summary>
    private IReadOnlyList<ProductSuggestion> Suggestions(Draft d)
    {
        if (d.Primary.Product.Kind != MatchKind.None || (d.Other is { } o && o.Product.Kind != MatchKind.None)) return [];
        var label = d.Transcript.Label is { } l ? $"{l.Brand} {l.Subtitle}" : null;
        var fromHand = catalog.Suggest(d.Transcript.ProductRaw);
        return fromHand.Count > 0 ? fromHand : catalog.Suggest(label);
    }

    private static EntryDate ToDate(RowReading r) => new(r.Date.Value, r.Date.Precision, r.Date.Candidates, r.Date.Raw);

    private static bool SameReading(RowReading a, RowReading b) =>
        a.DateCandidates.Select(c => c.Date).Order().SequenceEqual(b.DateCandidates.Select(c => c.Date).Order())
        && a.Product.Antigens.SequenceEqual(b.Product.Antigens)
        && (a.Notes.DoseNumber is null || b.Notes.DoseNumber is null || a.Notes.DoseNumber == b.Notes.DoseNumber);

    private static Draft Merge(PageRead page, RowRead row, RowReading first, RowReading? second, IReadOnlySet<string>? hint)
    {
        var flags = new HashSet<string>(first.Flags);
        RowReading primary = first;
        RowReading? other = second;
        var candidates = new List<DateCandidate>(first.DateCandidates);

        if (second is null)
        {
            // Read once: never trusted as it is, not even next to a printed label. The date beside a label is usually
            // handwritten (B3: Encepur N label, "12.4.99" read as "12.9.99" and accepted).
            flags.Add(Flags.SinglePass);
        }
        else if (SameReading(first, second))
        {
            flags.UnionWith(second.Flags.Where(f => f is Flags.Illegible or Flags.PartlyIllegible));
        }
        else
        {
            flags.Add(Flags.ReadingsDiffer);
            // Prefer a printed label, then the reading with fewer problems, then the enlarged crop.
            primary = Rank(second) < Rank(first) ? second : first;
            other = ReferenceEquals(primary, first) ? second : first;
            flags = new HashSet<string>(primary.Flags) { Flags.ReadingsDiffer };
            candidates = first.DateCandidates.Concat(second.DateCandidates).Distinct().OrderBy(c => c.Date).ToList();
            if (candidates.Count > 1) flags.Add(Flags.DateAmbiguous);
        }

        return new Draft
        {
            Id = $"p{page.Page}r{row.First.Row}",
            Page = page.Page,
            Row = row.First.Row,
            Primary = primary,
            Other = other,
            Transcript = ReferenceEquals(primary, second) && row.Second is not null ? Combine(row.First, row.Second) : row.First,
            Crop = row.Crop,
            Flags = flags,
            Candidates = candidates,
            HeaderHint = hint,
        };

        static int Rank(RowReading r) =>
            (r.Source == EntrySource.Label ? 0 : 100) + r.Flags.Count(f => !Flags.InfoOnly.Contains(f)) * 10 + (r.Pass == "row" ? 0 : 1);
    }

    /// <summary>Second-pass text with first-pass position (the crop has no page coordinates).</summary>
    private static RowTranscript Combine(RowTranscript first, RowTranscript second) =>
        second with { Row = first.Row, Bbox = first.Bbox };

    // ------------------------------------------------------------------ plausibility

    private void Plausibility(List<Draft> drafts, DateOnly? birth, DateOnly today)
    {
        foreach (var d in drafts)
        {
            if (d.Candidates.Count > 0)
            {
                if (d.Candidates.All(c => c.Date > today)) d.Flags.Add(Flags.DateInFuture);
                if (birth is { } b && d.Candidates.All(c => EndOf(c) < b)) d.Flags.Add(Flags.DateBeforeBirth);
            }

            if (d.Transcript.Label?.Exp is { } exp && ParseExp(exp) is { } expMonth && d.Date is { } date)
            {
                if (date.Year == expMonth.Year && date.Month == expMonth.Month) d.Flags.Add(Flags.DateEqualsLabelExp);
                else if (date > expMonth.AddMonths(1).AddDays(-1)) d.Flags.Add(Flags.DateAfterLabelExp);
            }

            if (d.HeaderHint is { } hint && d.Primary.Product.Antigens.Count > 0 && !d.Primary.Product.Antigens.Any(hint.Contains))
                d.Flags.Add(Flags.PageHeaderMismatch);
        }

        // Same antigen again within a few days (day-precise dates only).
        var doses = drafts
            .Where(d => d.Date is not null && d.Precision == DatePrecision.Day)
            .SelectMany(d => d.Primary.Product.Antigens.Select(a => (Antigen: a, Draft: d, Date: d.Date!.Value)));
        foreach (var group in doses.GroupBy(x => x.Antigen))
        {
            var sorted = group.OrderBy(x => x.Date).ToList();
            for (var i = 1; i < sorted.Count; i++)
            {
                if (ReferenceEquals(sorted[i].Draft, sorted[i - 1].Draft)) continue;
                if (sorted[i].Date.DayNumber - sorted[i - 1].Date.DayNumber < options.ShortIntervalDays)
                {
                    sorted[i].Draft.Flags.Add(Flags.ShortInterval);
                    sorted[i - 1].Draft.Flags.Add(Flags.ShortInterval);
                }
            }
        }

        // Same lot on different dates: plausible (several doses from one pack), information only.
        foreach (var group in drafts
                     .Where(d => !string.IsNullOrWhiteSpace(d.Transcript.Label?.Lot))
                     .GroupBy(d => TextNorm.Compact(d.Transcript.Label!.Lot!)))
        {
            if (group.Select(d => d.Date).Distinct().Count() > 1)
                foreach (var d in group) d.Flags.Add(Flags.SameLotDifferentDates);
        }
    }

    private static DateOnly EndOf(DateCandidate c) => c.Precision switch
    {
        DatePrecision.Year => new DateOnly(c.Date.Year, 12, 31),
        DatePrecision.Month => c.Date.AddMonths(1).AddDays(-1),
        _ => c.Date,
    };

    private static DateOnly? ParseExp(string exp)
    {
        var m = ExpRegex().Match(exp);
        if (!m.Success) return null;
        var month = int.Parse(m.Groups["m"].Value);
        var year = int.Parse(m.Groups["y"].Value);
        if (year < 100) year += 2000;
        return month is >= 1 and <= 12 ? new DateOnly(year, month, 1) : null;
    }

    [GeneratedRegex(@"(?<m>\d{1,2})\s*[./\-]\s*(?<y>\d{4}|\d{2})")]
    private static partial Regex ExpRegex();

    /// <summary>Antigens a page is meant for, from its printed title. Null for "other vaccinations" pages (any antigen fits).</summary>
    public static IReadOnlySet<string>? HeaderAntigens(string? header)
    {
        if (string.IsNullOrWhiteSpace(header)) return null;
        var h = TextNorm.Fold(header);
        if (Regex.IsMatch(h, @"andere|autres|altre|other|weitere|divers")) return null;
        var set = new HashSet<string>(StringComparer.Ordinal);
        void Add(string pattern, params string[] antigens) { if (Regex.IsMatch(h, pattern)) set.UnionWith(antigens); }
        Add("diphth|diphter|difter", Antigens.Diphtheria);
        Add("tetan", Antigens.Tetanus);
        Add("pertuss|coqueluche|pertosse|keuchhusten", Antigens.Pertussis);
        Add("polio", Antigens.Polio);
        Add("masern|rougeole|morbill|measles", Antigens.Measles);
        Add("mumps|oreillons|orecchioni", Antigens.Mumps);
        Add("roteln|rubeole|rosolia|rubella", Antigens.Rubella);
        Add("fsme|tiques|zecche|zecken|meningoenzeph|tbe", Antigens.Tbe);
        Add("grippe|influenza", Antigens.Influenza);
        Add("covid|corona", Antigens.Covid19);
        Add("hepatit|hepatite|epatite", Antigens.HepatitisA, Antigens.HepatitisB);
        Add("zoster|zona|gurtelrose", Antigens.HerpesZoster);
        Add("pneumo", Antigens.Pneumococcal);
        Add("meningo(?!enz)|meningocoq", Antigens.MeningococcalAcwy, Antigens.MeningococcalB);
        Add("hpv|papilloma", Antigens.Hpv);
        return set.Count > 0 ? set : null;
    }

    // ------------------------------------------------------------------ impact analysis

    /// <summary>
    /// Runs the evaluator with every possible reading of the entry and once without it, all other entries
    /// at their primary reading. Same fingerprint everywhere = the entry does not change the answer.
    /// </summary>
    private Impact ImpactOf(Draft entry, List<Draft> all, DateOnly? birth, DateOnly today)
    {
        var variants = entry.AntigenVariants().ToList();
        var dates = entry.Candidates;
        if (variants.Any(v => v.Count == 0) || dates.Count == 0) return Impact.ImpactsResult; // unknown product or date: cannot enumerate
        // Digits split without separators may have lost one ("51.93" for 5.11.93): the true date need not be among the
        // candidates, so they cannot show that the entry does not matter.
        if (entry.Flags.Contains(Flags.DateRegrouped)) return Impact.ImpactsResult;

        var others = all.Where(d => !ReferenceEquals(d, entry)).SelectMany(Doses).ToList();
        var fingerprints = new HashSet<string>(StringComparer.Ordinal)
        {
            evaluator.Fingerprint(new VaccinationHistory(birth, others), today),
        };
        foreach (var antigens in variants)
            foreach (var date in dates)
            {
                var doses = new List<HistoryDose>(others);
                doses.AddRange(antigens.Select(a => Dose(entry, a, date)));
                fingerprints.Add(evaluator.Fingerprint(new VaccinationHistory(birth, doses), today));
                if (fingerprints.Count > 1) return Impact.ImpactsResult;
            }
        return Impact.NoImpact;
    }

    private static IEnumerable<HistoryDose> Doses(Draft d) =>
        d.Date is { } date && d.Precision is { } precision
            ? d.Primary.Product.Antigens.Select(a => Dose(d, a, new DateCandidate(date, precision)))
            : [];

    private static HistoryDose Dose(Draft d, string antigen, DateCandidate date) =>
        new(antigen, date.Date, date.Precision, d.Primary.Product.Product, d.Primary.Notes.DoseNumber, d.Primary.Notes.Booster,
            d.Primary.Notes.Provenance, d.Id);
}
