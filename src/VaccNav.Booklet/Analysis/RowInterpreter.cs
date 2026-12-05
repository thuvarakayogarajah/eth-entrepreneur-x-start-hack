using VaccNav.Booklet.Normalize;
using VaccNav.Booklet.Reading;
using VaccNav.Engine.History;

namespace VaccNav.Booklet.Analysis;

/// <summary>One transcript of a row, normalised by fixed logic.</summary>
public sealed record RowReading(
    string Pass,
    DateReading Date,
    ProductMatch Product,
    EntrySource Source,
    NoteReading Notes,
    Legibility Legibility,
    IReadOnlySet<string> Flags)
{
    public IReadOnlyList<DateCandidate> DateCandidates => Date.Candidates;
}

public static class RowInterpreter
{
    public static RowReading Interpret(string pass, RowTranscript row, ProductCatalog catalog, DateOnly? birthdate, DateOnly today)
    {
        var flags = new HashSet<string>();
        var date = DateParser.Parse(row.DateRaw, birthdate, today);
        switch (date.Status)
        {
            case DateStatus.Missing: flags.Add(Flags.DateMissing); break;
            case DateStatus.Ambiguous: flags.Add(Flags.DateAmbiguous); break;
            case DateStatus.Partial: flags.Add(Flags.DatePartial); break;
        }

        var notes = NoteParser.Parse(row.NotesRaw, row.ProductRaw, date.Remainder, row.Label?.Subtitle);
        if (notes.Provenance == Provenance.Copied) flags.Add(Flags.Copied);
        if (notes.Provenance == Provenance.PatientReported) flags.Add(Flags.PatientReported);

        // Printed labels win over handwriting.
        ProductMatch product;
        EntrySource source;
        if (row.Label is { } label && !string.IsNullOrWhiteSpace(label.Brand))
        {
            source = EntrySource.Label;
            var brand = catalog.Match(label.Brand);
            var subtitle = catalog.Match(label.Subtitle);
            product = brand.Kind == MatchKind.None ? catalog.Match($"{label.Brand} {label.Subtitle}") : brand;
            if (brand.Kind != MatchKind.None && subtitle.Kind is MatchKind.Exact or MatchKind.Partial
                && !brand.Antigens.SequenceEqual(subtitle.Antigens))
                flags.Add(Flags.LabelSubtitleMismatch);

            var hand = catalog.Match(row.ProductRaw);
            if (hand.Kind != MatchKind.None && product.Kind != MatchKind.None && !hand.Antigens.Intersect(product.Antigens).Any())
                flags.Add(Flags.LabelHandwritingMismatch);
        }
        else
        {
            source = EntrySource.Handwriting;
            product = catalog.Match(row.ProductRaw);
        }

        switch (product.Kind)
        {
            case MatchKind.None: flags.Add(Flags.ProductUnknown); break;
            case MatchKind.Fuzzy: flags.Add(Flags.ProductFuzzy); break;
            case MatchKind.Partial: flags.Add(Flags.ProductPartial); break;
        }

        if (row.Legibility == Legibility.Illegible) flags.Add(Flags.Illegible);
        else if (row.Legibility == Legibility.Partial || HasQuestionMark(row)) flags.Add(Flags.PartlyIllegible);

        return new RowReading(pass, date, product, source, notes, row.Legibility, flags);
    }

    /// <summary>
    /// True if the row is skipped in the second pass: the product comes from a printed label, the date is day-precise and
    /// the first reading raises no flag that makes it uncertain. These are the rows the analyzer already accepts after one
    /// reading (labels never get <see cref="Flags.SinglePass"/>), and the plausibility checks (label EXP, future date,
    /// short interval…) still run on them. Handwriting, month- or year-only dates and any date, product or legibility
    /// problem are still read twice. The birthdate is not known yet at this point.
    /// </summary>
    public static bool TrustedAfterOneReading(RowTranscript row, ProductCatalog catalog, DateOnly today)
    {
        var reading = Interpret("page", row, catalog, null, today);
        return reading.Source == EntrySource.Label
            && reading.Date.Precision == DatePrecision.Day
            && reading.Flags.All(Flags.InfoOnly.Contains);
    }

    private static bool HasQuestionMark(RowTranscript row) =>
        (row.DateRaw?.Contains('?') ?? false) || (row.ProductRaw?.Contains('?') ?? false) ||
        (row.Label?.Brand?.Contains('?') ?? false);
}
