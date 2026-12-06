using VaccNav.Engine.Catalog;
using VaccNav.Engine.History;

namespace VaccNav.Engine.Rules;

/// <summary>
/// Lets the booklet reader ask the real rules whether an uncertain entry changes the answer: the fingerprint is the
/// status and (future) next date per core vaccine. Pharmacy permission and risk checks are left out (they do not depend on the
/// booklet). Without a birth date the age is unknown, so it falls back to comparing every core dose date (cautious).
/// </summary>
public sealed class RulesHistoryEvaluator(RulesEngine engine) : IHistoryEvaluator
{
    public string Fingerprint(VaccinationHistory history, DateOnly today)
    {
        if (history.Birthdate is not { } birth) return DoseDates(history);
        var age = RulesEngine.AgeOn(birth, today);
        // Primary series assumed complete so that the dose dates (what the reader is unsure about) decide.
        var person = new Person(age, Canton: "", Pregnant: false, Immunodeficient: false, Chronic: false, DtpPrimaryComplete: true,
            Birthdate: birth);
        var results = engine.AssessAll(person, ToEntries(history), none: [], noRecord: false, today);
        // A next date in the past only says "due"; two different past dates give the same answer.
        return string.Join(';', results.Select(r => $"{r.V}={r.Label}/{r.Group}/{(r.Next > today ? r.Next : null):yyyy-MM-dd}"));
    }

    /// <summary>
    /// One entry per core vaccine and date (a combination vaccine gives several antigens on the same day). A
    /// meningococcal entry keeps its serogroup, from the antigens of its booklet entry ("Meningo" alone names both: not known).
    /// </summary>
    public static IReadOnlyList<HistoryEntry> ToEntries(VaccinationHistory history) =>
        history.Doses
            .GroupBy(d => (d.SourceEntryId, d.Date))
            .SelectMany(entry => CoreVaccines.For(entry.Select(d => d.Antigen)).Select(v => (Vaccine: v, entry.Key.Date,
                DoseNumber: entry.Max(d => d.DoseNumber),
                Serogroup: v == CoreVaccines.Meningococcal ? Serogroups.For(entry.Select(d => d.Antigen)) : null)))
            .GroupBy(x => (x.Vaccine, x.Date, x.Serogroup))
            .Select(g => new HistoryEntry(g.Key.Vaccine, g.Key.Date, g.Max(x => x.DoseNumber), g.Key.Serogroup))
            .ToList();

    private static string DoseDates(VaccinationHistory history) =>
        string.Join(';', CoreVaccines.AntigensByVaccine.Select(kv =>
            $"{kv.Key}=[{string.Join(',', history.Doses.Where(d => kv.Value.Contains(d.Antigen)).Select(d => $"{d.Date:yyyy-MM-dd}/{d.Precision}/{d.Provenance}").Distinct().Order(StringComparer.Ordinal))}]"));
}
