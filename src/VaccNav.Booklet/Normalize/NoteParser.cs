using System.Text.RegularExpressions;
using VaccNav.Engine.History;

namespace VaccNav.Booklet.Normalize;

public sealed record NoteReading(int? DoseNumber, int? DoseTotal, bool Booster, Provenance Provenance);

/// <summary>Reads dose numbers, booster marks and provenance from the free text of a row (DE/FR/IT).</summary>
public static partial class NoteParser
{
    public static NoteReading Parse(params string?[] texts)
    {
        int? dose = null, total = null;
        var booster = false;
        var provenance = Provenance.Original;

        foreach (var raw in texts)
        {
            if (string.IsNullOrWhiteSpace(raw)) continue;
            var t = TextNorm.Fold(raw);

            if (PatientRegex().IsMatch(t)) provenance = Provenance.PatientReported;
            else if (CopiedRegex().IsMatch(t) && provenance == Provenance.Original) provenance = Provenance.Copied;

            if (BoosterRegex().IsMatch(t)) booster = true;

            if (dose is null)
            {
                var m = OrdinalDoseRegex().Match(t);
                if (m.Success) dose = int.Parse(m.Groups["n"].Value);
                else if ((m = DoseOrdinalRegex().Match(t)).Success) dose = int.Parse(m.Groups["n"].Value);
                else if ((m = FractionRegex().Match(t)).Success)
                {
                    var n = int.Parse(m.Groups["n"].Value);
                    var of = int.Parse(m.Groups["of"].Value);
                    if (n >= 1 && n <= of && of <= 5) { dose = n; total = of; }
                }
                else if ((m = LoneOrdinalRegex().Match(t)).Success) dose = int.Parse(m.Groups["n"].Value);
            }
        }
        return new NoteReading(dose, total, booster, provenance);
    }

    // "1re dose", "1ère dose", "2e dose", "2ème dose", "1. Dosis", "2. Impfung", "1a dose"
    [GeneratedRegex(@"(?<!\d)(?<n>[1-5])\s*(?:\.|re|ere|er|e|eme|nd|a|°)?\s*(?:dose|dosis|impfung|injection|dosi)\b")]
    private static partial Regex OrdinalDoseRegex();

    // "Dosis 2", "dose 1"
    [GeneratedRegex(@"\b(?:dose|dosis|dosi)\s*(?:nr\.?|no\.?|n°)?\s*(?<n>[1-5])(?!\d)")]
    private static partial Regex DoseOrdinalRegex();

    // "1/2", "2/3" (dose n of m), standing alone
    [GeneratedRegex(@"(?<![\d./])(?<n>[1-5])\s*/\s*(?<of>[1-5])(?![\d./])")]
    private static partial Regex FractionRegex();

    // "1." or "2." alone on a line (handwritten under the product name)
    [GeneratedRegex(@"(?:^|\n|\s)(?<n>[1-5])\.(?:\s|$)")]
    private static partial Regex LoneOrdinalRegex();

    [GeneratedRegex(@"\b(?:booster|rappel|auffrischung|richiamo)\b")]
    private static partial Regex BoosterRegex();

    [GeneratedRegex(@"\b(?:recopie|recopiee|abgeschrieben|kopie|copie|copiato|nachgetragen|transcrit)\b")]
    private static partial Regex CopiedRegex();

    [GeneratedRegex(@"(?:\blt\.?\s*pat|\blaut\s+pat|\bselon\s+(?:le\s+|la\s+)?patient|\banamnest|\bsec\.\s*paz|\bsecondo\s+(?:il\s+)?paziente|\bgemass\s+pat)")]
    private static partial Regex PatientRegex();
}
