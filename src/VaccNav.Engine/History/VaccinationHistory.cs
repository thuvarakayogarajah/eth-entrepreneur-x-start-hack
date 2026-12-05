using System.Text.Json.Serialization;

namespace VaccNav.Engine.History;

/// <summary>How exactly a dose date is known. A year-only entry ("1977") has precision Year and Date = 1 Jan.</summary>
[JsonConverter(typeof(JsonStringEnumConverter<DatePrecision>))]
public enum DatePrecision { Day, Month, Year }

/// <summary>Where a dose record comes from. Only <see cref="Original"/> is a documented dose at the time of vaccination.</summary>
[JsonConverter(typeof(JsonStringEnumConverter<Provenance>))]
public enum Provenance
{
    /// <summary>Entered at the time of vaccination (stamp/signature or label).</summary>
    Original,
    /// <summary>Copied from another document ("recopié", "abgeschrieben").</summary>
    Copied,
    /// <summary>Written down from what the patient said ("lt. Pat.", "selon patient").</summary>
    PatientReported,
}

/// <summary>One documented dose of one antigen. A combination vaccine gives one dose per antigen.</summary>
public sealed record HistoryDose(
    string Antigen,
    DateOnly Date,
    DatePrecision Precision,
    string? Product,
    int? DoseNumber,
    bool Booster,
    Provenance Provenance,
    string? SourceEntryId);

/// <summary>Confirmed vaccination history, the input the rules engine evaluates.</summary>
public sealed record VaccinationHistory(DateOnly? Birthdate, IReadOnlyList<HistoryDose> Doses);

/// <summary>
/// Evaluates a history and returns a comparable fingerprint of the outcome (e.g. status + next date per vaccine).
/// The booklet reader runs it with every reading of an uncertain entry: same fingerprint = the entry does not change the answer.
/// The rules engine should provide the real implementation.
/// </summary>
public interface IHistoryEvaluator
{
    string Fingerprint(VaccinationHistory history, DateOnly today);
}
