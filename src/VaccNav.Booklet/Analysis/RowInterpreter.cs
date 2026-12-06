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
        if (date.Repair == DateRepair.Characters) flags.Add(Flags.DateCorrected);
        if (date.Repair == DateRepair.Regrouped) flags.Add(Flags.DateRegrouped);
        if (date.Approximate) flags.Add(Flags.DateApproximate);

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

            // A "label" that names no known product while the handwriting does is most likely not a vaccine sticker
            // (models sometimes report the doctor's stamp as a label): the handwriting counts, with the same checks as
            // any handwritten entry (read twice, no trust after one reading).
            if (product.Kind == MatchKind.None && hand.Kind != MatchKind.None)
            {
                source = EntrySource.Handwriting;
                product = hand;
            }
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

    private static bool HasQuestionMark(RowTranscript row) =>
        (row.DateRaw?.Contains('?') ?? false) || (row.ProductRaw?.Contains('?') ?? false) ||
        (row.Label?.Brand?.Contains('?') ?? false);
}
