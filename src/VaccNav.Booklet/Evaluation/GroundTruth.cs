using System.Text.Json;
using VaccNav.Booklet.Analysis;
using VaccNav.Booklet.Reading;
using VaccNav.Engine.History;

namespace VaccNav.Booklet.Evaluation;

// Ground truth for the five fictional booklets (tests/VaccNav.Booklet.Tests/GroundTruth/B*.json).
// Used by the tests (perfect transcription -> fixed logic) and by the benchmark (real model -> score).

public sealed record GtExpect(
    IReadOnlyList<DateOnly> Dates, DatePrecision Precision, IReadOnlyList<string> Antigens, int? Dose, int? DoseTotal,
    bool Booster, Provenance Provenance, EntryConfidence Confidence, IReadOnlyList<string> Flags);

public sealed record GtRow(int Row, string? DateRaw, string? ProductRaw, LabelTranscript? Label, string? NotesRaw, Legibility Legibility, GtExpect Expect);

public sealed record GtPage(int Page, string Side, string? PageHeader, string? BirthdateRaw, IReadOnlyList<GtRow> Rows);

public sealed record GtPhoto(string File, IReadOnlyList<GtPage> Pages);

public sealed record GroundTruthBooklet(
    string Booklet, string Canton, DateOnly Birthdate, bool Holdout, IReadOnlyList<GtPhoto> Photos, IReadOnlyList<string> MissingVaccines)
{
    private static readonly JsonSerializerOptions Json = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower,
        PropertyNameCaseInsensitive = true,
    };

    public static GroundTruthBooklet Load(string path) =>
        JsonSerializer.Deserialize<GroundTruthBooklet>(File.ReadAllText(path), Json)
        ?? throw new InvalidDataException(path);

    public IEnumerable<(GtPage Page, GtRow Row)> Rows => Photos.SelectMany(p => p.Pages).SelectMany(p => p.Rows.Select(r => (p, r)));

    /// <summary>A perfect reader: both passes return exactly the ground-truth transcription.</summary>
    public IReadOnlyList<PageRead> PerfectReads() =>
        Photos.SelectMany((photo, i) => photo.Pages.Select(p =>
        {
            var rows = p.Rows.Select(r => new RowTranscript(r.Row, [0.05, 0.1, 0.95, 0.2], r.DateRaw, r.ProductRaw, r.Label, r.NotesRaw,
                true, true, r.Legibility)).ToList();
            return new PageRead(p.Page, i + 1, p.Side, new PageTranscript(p.PageHeader, p.BirthdateRaw, rows),
                rows.Select(r => new RowRead(r, r, null)).ToList());
        })).ToList();
}

/// <summary>How a reading of one booklet compares with the ground truth.</summary>
public sealed record BookletScore(
    string Booklet,
    int Expected,
    int Found,
    int Matched,
    int DateCorrect,
    int AntigensCorrect,
    int DoseCorrect,
    /// <summary>Entries not in the review queue (used without the pharmacist confirming them).</summary>
    int AutoAccepted,
    /// <summary>Auto-accepted entries whose date and antigens are both right. Target: equal to AutoAccepted.</summary>
    int AutoAcceptedCorrect,
    int InReview,
    /// <summary>Entries the reader invented (no row there in the ground truth).</summary>
    int Extra,
    IReadOnlyList<string> Errors)
{
    public double AutoPrecision => AutoAccepted == 0 ? 1 : (double)AutoAcceptedCorrect / AutoAccepted;
    public double ReviewShare => Found == 0 ? 0 : (double)InReview / Found;

    public static BookletScore Compare(GroundTruthBooklet truth, BookletResult result)
    {
        var errors = new List<string>();
        var byId = result.Entries.ToDictionary(e => e.Id);
        var queue = result.ReviewQueue.ToHashSet();
        int matched = 0, dateOk = 0, antigensOk = 0, doseOk = 0, autoOk = 0;
        var seen = new HashSet<string>();

        foreach (var (page, row) in truth.Rows)
        {
            var id = $"p{page.Page}r{row.Row}";
            if (!byId.TryGetValue(id, out var e)) { errors.Add($"{id}: missing"); continue; }
            seen.Add(id);
            matched++;
            var d = e.Date.Candidates.Select(c => c.Date).Order().SequenceEqual(row.Expect.Dates.Order())
                    && (row.Expect.Dates.Count == 0 || e.Date.Candidates.All(c => c.Precision == row.Expect.Precision));
            var a = e.Antigens.Order(StringComparer.Ordinal).SequenceEqual(row.Expect.Antigens.Order(StringComparer.Ordinal));
            var n = e.DoseNumber == row.Expect.Dose;
            if (d) dateOk++; else errors.Add($"{id}: date {string.Join('|', e.Date.Candidates.Select(c => c.Date))} (raw '{e.Date.Raw}'), expected {string.Join('|', row.Expect.Dates)}");
            if (a) antigensOk++; else errors.Add($"{id}: antigens [{string.Join(',', e.Antigens)}] (product '{e.Product ?? e.ProductRaw}'), expected [{string.Join(',', row.Expect.Antigens)}]");
            if (n) doseOk++;
            if (!queue.Contains(id) && d && a) autoOk++;
            else if (!queue.Contains(id)) errors.Add($"{id}: WRONG AND AUTO-ACCEPTED");
        }

        var auto = result.Entries.Count(e => !queue.Contains(e.Id));
        var extra = result.Entries.Count(e => !seen.Contains(e.Id));
        foreach (var e in result.Entries.Where(e => !seen.Contains(e.Id) && !queue.Contains(e.Id)))
            errors.Add($"{e.Id}: extra entry, AUTO-ACCEPTED");

        return new BookletScore(truth.Booklet, truth.Rows.Count(), result.Entries.Count, matched, dateOk, antigensOk, doseOk,
            auto, autoOk, queue.Count, extra, errors);
    }
}
