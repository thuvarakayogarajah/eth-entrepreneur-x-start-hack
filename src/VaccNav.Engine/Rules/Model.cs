using System.Text.Json.Serialization;

namespace VaccNav.Engine.Rules;

/// <summary>Result codes. Strings (not enums) so the JSON matches the UI's translation keys one to one.</summary>
public static class Status
{
    public const string Due = "DUE";
    public const string NotDue = "NOT_DUE";
    public const string Doctor = "DOCTOR";
    public const string Unknown = "UNKNOWN";
}

/// <summary>Booklet-style status per vaccine (Part B wording).</summary>
public static class Label
{
    public const string UpToDate = "uptodate";
    public const string Booster = "booster";
    public const string Seasonal = "seasonal";
    public const string CatchUp = "catchup";
    public const string Missing = "missing";
    public const string NoRule = "norule";
    public const string NotApplicable = "notapp";
    public const string Doctor = "DOCTOR";
}

/// <summary>What the pharmacist should do, used to group the results.</summary>
public static class Group
{
    public const string Today = "today";
    public const string Doctor = "doctor";
    public const string Missing = "missing";
    public const string Done = "done";

    public static IReadOnlyList<string> Order { get; } = [Today, Doctor, Missing, Done];
}

public static class RiskFlags
{
    public const string Pregnant = "pregnant";
    public const string Immunodeficient = "immunodeficient";
    public const string Chronic = "chronic";
    /// <summary>Primary series against diphtheria and tetanus complete (at least 3 doses)? Asked only when fewer are documented.</summary>
    public const string DtpPrimary = "dtpPrimary";
    /// <summary>Autoimmune disease? Asked only in cantons whose conditions exclude it (ZH, AR, SG).</summary>
    public const string Autoimmune = "autoimmune";

    public static IReadOnlyList<string> All { get; } = [Pregnant, Immunodeficient, Chronic, DtpPrimary, Autoimmune];
}

/// <summary>
/// Special situations at the counter that are not a vaccine of the plan (R6.1). The pharmacist ticks them; the engine
/// says whether the pharmacy may act or a doctor is needed, with the passage (KLV commentary D03 p. 4).
/// </summary>
public static class Situation
{
    /// <summary>A live vaccine (e.g. measles-mumps-rubella, varicella, yellow fever).</summary>
    public const string Live = "live";
    /// <summary>Vaccination after contact with an infectious person.</summary>
    public const string PostExposure = "postExposure";
    /// <summary>Tetanus prophylaxis after an injury (wound care at the pharmacy).</summary>
    public const string TetanusInjury = "tetanusInjury";
    /// <summary>Mpox vaccination.</summary>
    public const string Mpox = "mpox";

    public static IReadOnlyList<string> All { get; } = [TetanusInjury, PostExposure, Live, Mpox];
}

/// <summary>
/// Pharmacy or doctor for a special situation: <see cref="Ok"/> true = the pharmacy may give it, false = a doctor is
/// needed, null = an open question decides (<see cref="Reasons"/> then names it).
/// </summary>
public sealed record SituationResult(
    string Id, bool? Ok, IReadOnlyList<Msg> Reasons, IReadOnlyList<SourceRef> Sources, IReadOnlyList<CantonSource> Canton);

/// <summary>A translatable message: i18n key plus parameters. Dates are ISO strings; values starting with "k." are keys.</summary>
public sealed record Msg(
    string Key,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyDictionary<string, object>? Params = null);

/// <summary>Exact passage from an official document of the data pack, or a "where to check" pointer (no passage).</summary>
public sealed record SourceRef(
    string Doc,
    string Title,
    string Version,
    string? Url,
    int Page,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Passage = null);

/// <summary>The facts the rules use. Risk flags are already answered here; open questions are handled by the caller.</summary>
/// <param name="Birthdate">From the confirmed booklet, when known: gives the exact age at each dose.</param>
public sealed record Person(int Age, string Canton, bool Pregnant, bool Immunodeficient, bool Chronic, bool DtpPrimaryComplete = false,
    DateOnly? Birthdate = null, bool Autoimmune = false)
{
    public Person With(string flag, bool value) => flag switch
    {
        RiskFlags.Pregnant => this with { Pregnant = value },
        RiskFlags.Immunodeficient => this with { Immunodeficient = value },
        RiskFlags.Chronic => this with { Chronic = value },
        RiskFlags.DtpPrimary => this with { DtpPrimaryComplete = value },
        RiskFlags.Autoimmune => this with { Autoimmune = value },
        _ => throw new ArgumentOutOfRangeException(nameof(flag), flag, null),
    };
}

/// <summary>
/// History of one vaccine: no record at all, the last dose, the number of doses, all dose dates (oldest first) and the
/// entries themselves (newest first; meningococcal needs their serogroups).
/// </summary>
public sealed record DoseHistory(bool Unknown, DateOnly? Last, int Doses, IReadOnlyList<DateOnly>? Dates = null,
    IReadOnlyList<HistoryEntry>? Entries = null);

/// <summary>One documented dose of a core vaccine, as entered at the counter or confirmed from the booklet.</summary>
/// <param name="Serogroup">Meningococcal only: <see cref="Catalog.Serogroups"/> ("acwy" or "b"); null when not known.</param>
public sealed record HistoryEntry(string Vaccine, DateOnly? Date, int? Dose = null, string? Serogroup = null);

/// <summary>
/// Result for one vaccine. Like the CDC's CDSi forecast, the next dose has an earliest date (<see cref="Next"/>) and,
/// where the source gives a window, a latest date (<see cref="Latest"/>).
/// </summary>
public sealed record Evaluation(
    string Status, IReadOnlyList<Msg> Reasons, IReadOnlyList<Msg> Calc, IReadOnlyList<SourceRef> Sources, DateOnly? Next, DateOnly? Latest = null);

public sealed record CantonSource(
    string Title, string Url, string Date, string? Note, string GeneralConditions, string PharmaSuisse, bool Differs);

public sealed record PharmacyDecision(bool? Ok, IReadOnlyList<Msg> Msgs, IReadOnlyList<CantonSource> Sources);

public sealed record Coverage(
    string Key,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] SourceRef? Source = null);

/// <summary>Everything the counter screen shows for one vaccine.</summary>
public sealed record Assessment(
    string V,
    Coverage Coverage,
    string Label,
    string Group,
    IReadOnlyList<Msg> Reasons,
    IReadOnlyList<Msg> Calc,
    IReadOnlyList<SourceRef> Sources,
    DateOnly? Next,
    DateOnly? Latest,
    PharmacyDecision Pharmacy,
    bool Actionable,
    int Doses,
    DateOnly? Last);

/// <summary>Results plus the unanswered risk checks that would change at least one result.</summary>
public sealed record AssessResult(
    IReadOnlyList<Assessment> Results, IReadOnlyList<string> Questions, IReadOnlyList<Msg> Stops, IReadOnlyList<SituationResult> Situations,
    IReadOnlyList<Note> Notes);

/// <summary>General information that applies to the whole visit, with its passages (<see cref="NoteKey"/>).</summary>
public sealed record Note(string Key, IReadOnlyList<SourceRef> Sources);

public static class NoteKey
{
    /// <summary>Two or more vaccines can be given today: they may be given together (D01 p. 43).</summary>
    public const string Together = "n.together";
    /// <summary>Vaccine side effects in general, for the patient sheet (D01 p. 43).</summary>
    public const string SideEffects = "n.sideEffects";
}
