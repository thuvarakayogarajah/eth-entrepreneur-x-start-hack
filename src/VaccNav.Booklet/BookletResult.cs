using System.Text.Json.Serialization;
using VaccNav.Booklet.Normalize;
using VaccNav.Booklet.Reading;
using VaccNav.Engine.History;

namespace VaccNav.Booklet;

[JsonConverter(typeof(JsonStringEnumConverter<EntryConfidence>))]
public enum EntryConfidence
{
    /// <summary>Both readings agree, everything maps to known antigens, no plausibility problem.</summary>
    High,
    /// <summary>The pharmacist should look at it (see flags); whether it blocks depends on <see cref="Impact"/>.</summary>
    NeedsReview,
}

[JsonConverter(typeof(JsonStringEnumConverter<Impact>))]
public enum Impact
{
    /// <summary>Not analysed: the entry is certain.</summary>
    None,
    /// <summary>Every possible reading (and leaving the entry out) gives the same result: shown, does not block.</summary>
    NoImpact,
    /// <summary>The result depends on this entry: the pharmacist must confirm it.</summary>
    ImpactsResult,
}

[JsonConverter(typeof(JsonStringEnumConverter<EntrySource>))]
public enum EntrySource { Label, Handwriting }

/// <summary>Why an entry needs review. Info flags (SameLotDifferentDates) do not by themselves.</summary>
public static class Flags
{
    public const string ReadingsDiffer = "READINGS_DIFFER";
    public const string SinglePass = "SINGLE_PASS";
    public const string Illegible = "ILLEGIBLE";
    public const string PartlyIllegible = "PARTLY_ILLEGIBLE";
    public const string DateMissing = "DATE_MISSING";
    public const string DateAmbiguous = "DATE_AMBIGUOUS";
    public const string DatePartial = "DATE_PARTIAL";
    public const string DateCorrected = "DATE_CORRECTED";
    public const string DateRegrouped = "DATE_REGROUPED";
    public const string DateApproximate = "DATE_APPROXIMATE";
    public const string DateInFuture = "DATE_IN_FUTURE";
    public const string DateBeforeBirth = "DATE_BEFORE_BIRTH";
    public const string DateEqualsLabelExp = "DATE_EQUALS_LABEL_EXP";
    public const string DateAfterLabelExp = "DATE_AFTER_LABEL_EXP";
    public const string ProductUnknown = "PRODUCT_UNKNOWN";
    public const string ProductFuzzy = "PRODUCT_FUZZY";
    public const string ProductPartial = "PRODUCT_PARTIAL";
    public const string LabelSubtitleMismatch = "LABEL_SUBTITLE_MISMATCH";
    public const string LabelHandwritingMismatch = "LABEL_HANDWRITING_MISMATCH";
    public const string PageHeaderMismatch = "PAGE_HEADER_MISMATCH";
    public const string ShortInterval = "SHORT_INTERVAL";
    public const string SameLotDifferentDates = "SAME_LOT_DIFFERENT_DATES";
    public const string Copied = "COPIED";
    public const string PatientReported = "PATIENT_REPORTED";

    /// <summary>
    /// Flags that are only information and never make an entry uncertain. A close name (<see cref="ProductFuzzy"/>) is
    /// one: the reader is usually right about names, only really unsure ones (unmapped) are asked. Read once
    /// (<see cref="SinglePass"/>, every phone entry) is one too: a clean row (legible, date as written, known name, nothing
    /// implausible) counts as sure; every doubt about a row has its own flag. A date put right by the best fit
    /// (<see cref="DateCorrected"/>, <see cref="DateRegrouped"/>) is shown, not asked; a real tie is DATE_AMBIGUOUS (choices).
    /// Small inconsistencies in a tidy booklet are not asked either: an extra unknown word next to a known name
    /// (<see cref="ProductPartial"/>), a label subtitle that names other antigens than the brand (the brand counts,
    /// <see cref="LabelSubtitleMismatch"/>), an entry on another vaccine's page (<see cref="PageHeaderMismatch"/>).
    /// "Partly illegible" (<see cref="PartlyIllegible"/>) is one too: whatever in the row was hard to read and matters
    /// already has its own flag (date missing, ambiguous or partial; vaccine unknown or partial), so a row whose date and
    /// vaccine came out clean is not asked again. A row that could not be read at all (<see cref="Illegible"/>) is.
    /// </summary>
    public static readonly IReadOnlySet<string> InfoOnly = new HashSet<string> { SameLotDifferentDates, Copied, DateAfterLabelExp, ProductFuzzy, SinglePass,
        DateCorrected, DateRegrouped, ProductPartial, LabelSubtitleMismatch, PageHeaderMismatch, PartlyIllegible };
}

public sealed record EntryDate(DateOnly? Value, DatePrecision? Precision, IReadOnlyList<DateCandidate> Candidates, string? Raw);

/// <summary>Another reading of the same row (from the second pass), offered to the pharmacist as a choice.</summary>
public sealed record EntryAlternative(string Pass, EntryDate Date, string? Product, IReadOnlyList<string> Antigens);

public sealed record BookletEntry(
    string Id,
    int Page,
    int Row,
    EntryDate Date,
    string? Product,
    string? ProductRaw,
    LabelTranscript? Label,
    IReadOnlyList<string> Antigens,
    MatchKind Match,
    EntrySource Source,
    int? DoseNumber,
    int? DoseTotal,
    bool Booster,
    Provenance Provenance,
    EntryConfidence Confidence,
    IReadOnlyList<string> Flags,
    Impact Impact,
    IReadOnlyList<EntryAlternative> Alternatives,
    /// <summary>For an unrecognised product only: what it might be ("Dukor.." -> Dukoral). The pharmacist picks one or not.</summary>
    IReadOnlyList<ProductSuggestion> Suggestions,
    string? Crop);

public sealed record BirthdateReading(DateOnly? Value, string Confidence, string? Raw);

[JsonConverter(typeof(JsonStringEnumConverter<PageStatus>))]
public enum PageStatus
{
    Read,
    /// <summary>The model gave no usable answer for this page; the other pages are not affected (R9.5).</summary>
    Unreadable,
    /// <summary>Not read within the time limit (R7.5).</summary>
    TimedOut,
}

/// <summary>A page that was not read: nothing on it is known, so "no entry" cannot be concluded from it.</summary>
public sealed record BookletPage(int Page, int Photo, string Side, string? Header, int Rows, PageStatus Status = PageStatus.Read);

public sealed record BookletResult(
    BirthdateReading Birthdate,
    IReadOnlyList<BookletPage> Pages,
    IReadOnlyList<BookletEntry> Entries,
    /// <summary>Entries the pharmacist must confirm, most important first.</summary>
    IReadOnlyList<string> ReviewQueue,
    /// <summary>Core vaccines with no entry at all in the booklet.</summary>
    IReadOnlyList<string> MissingVaccines,
    string Model,
    bool SecondPass,
    IReadOnlyList<string> Warnings,
    long ElapsedMs);
