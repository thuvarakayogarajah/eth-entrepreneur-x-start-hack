using VaccNav.Engine.Catalog;
using VaccNav.Engine.History;

namespace VaccNav.Booklet.Analysis;

/// <summary>
/// Stand-in evaluator until the rules engine provides one: the fingerprint is every dose date of every core vaccine.
/// It errs on the safe side: any change to a core-vaccine dose counts as "impacts result"; only entries that touch
/// no core vaccine (e.g. hepatitis B, HPV, MMR) come out as "no impact".
/// </summary>
public sealed class CoreVaccineFingerprint : IHistoryEvaluator
{
    public string Fingerprint(VaccinationHistory history, DateOnly today)
    {
        var parts = CoreVaccines.AntigensByVaccine.Select(kv =>
        {
            var dates = history.Doses
                .Where(d => kv.Value.Contains(d.Antigen))
                .Select(d => $"{d.Date:yyyy-MM-dd}/{d.Precision}/{d.Provenance}")
                .Distinct().Order(StringComparer.Ordinal);
            return $"{kv.Key}=[{string.Join(',', dates)}]";
        });
        return string.Join(';', parts);
    }
}
