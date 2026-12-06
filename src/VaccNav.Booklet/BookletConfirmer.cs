using VaccNav.Engine.Catalog;
using VaccNav.Engine.History;

namespace VaccNav.Booklet;

/// <summary>An entry as the pharmacist confirmed or corrected it in the review screen.</summary>
public sealed record ConfirmedEntry(
    string Id,
    /// <summary>False: the pharmacist removed the entry (e.g. an illegible row that is not a vaccination).</summary>
    bool Include,
    DateOnly? Date,
    DatePrecision? Precision,
    IReadOnlyList<string> Antigens,
    string? Product,
    int? DoseNumber,
    bool Booster,
    Provenance Provenance);

public sealed record ConfirmRequest(DateOnly? Birthdate, IReadOnlyList<ConfirmedEntry> Entries);

public sealed record ConfirmProblem(string EntryId, string Code);

/// <summary>One confirmed entry as a dose of one of the 8 core vaccines, in the shape of the counter's history.</summary>
public sealed record CounterDose(string Vaccine, DateOnly Date, DatePrecision Precision, int? DoseNumber, string EntryId,
    string? Serogroup = null);

/// <summary>
/// Clean history for the rules engine, the same doses per core vaccine (for the counter assessment), and the entries
/// that could not be used (and why). Entries for other vaccines (e.g. cholera) are in the history but not in Counter.
/// </summary>
public sealed record ConfirmResult(VaccinationHistory History, IReadOnlyList<CounterDose> Counter, IReadOnlyList<ConfirmProblem> Problems);

/// <summary>Turns the reviewed booklet into a <see cref="VaccinationHistory"/>. Stateless; fixed checks only.</summary>
public static class BookletConfirmer
{
    public const string DateMissing = "DATE_MISSING";
    public const string AntigensMissing = "ANTIGENS_MISSING";
    public const string AntigenUnknown = "ANTIGEN_UNKNOWN";
    public const string DateInFuture = "DATE_IN_FUTURE";
    public const string DateBeforeBirth = "DATE_BEFORE_BIRTH";

    public static ConfirmResult Confirm(ConfirmRequest request, DateOnly today)
    {
        var doses = new List<HistoryDose>();
        var counter = new List<CounterDose>();
        var problems = new List<ConfirmProblem>();
        foreach (var e in request.Entries.Where(e => e.Include))
        {
            var before = problems.Count;
            if (e.Date is null) problems.Add(new(e.Id, DateMissing));
            if (e.Antigens.Count == 0) problems.Add(new(e.Id, AntigensMissing));
            if (e.Antigens.Any(a => !Antigens.IsKnown(a))) problems.Add(new(e.Id, AntigenUnknown));
            if (e.Date > today) problems.Add(new(e.Id, DateInFuture));
            if (e.Date is { } d && request.Birthdate is { } b && d < b && e.Precision == DatePrecision.Day) problems.Add(new(e.Id, DateBeforeBirth));
            if (problems.Count > before) continue;

            doses.AddRange(e.Antigens.Distinct().Select(a => new HistoryDose(
                a, e.Date!.Value, e.Precision ?? DatePrecision.Day, e.Product, e.DoseNumber, e.Booster, e.Provenance, e.Id)));
            counter.AddRange(CoreVaccines.For(e.Antigens).Select(v =>
                new CounterDose(v, e.Date!.Value, e.Precision ?? DatePrecision.Day, e.DoseNumber, e.Id,
                    v == CoreVaccines.Meningococcal ? Serogroups.For(e.Antigens) : null)));
        }

        var ordered = doses.OrderBy(d => d.Antigen, StringComparer.Ordinal).ThenBy(d => d.Date).ToList();
        return new ConfirmResult(new VaccinationHistory(request.Birthdate, ordered),
            counter.OrderBy(d => d.Vaccine, StringComparer.Ordinal).ThenBy(d => d.Date).ToList(), problems);
    }
}
