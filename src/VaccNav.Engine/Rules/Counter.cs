namespace VaccNav.Engine.Rules;

/// <summary>Risk checks are true / false, or null while not asked yet (never assumed).</summary>
public sealed record AssessRequest(
    int Age,
    string Canton,
    bool? Pregnant,
    bool? Immunodeficient,
    bool? Chronic,
    /// <summary>Primary diphtheria/tetanus series complete? Null until asked (only asked when it matters).</summary>
    bool? DtpPrimary,
    bool NoRecord,
    IReadOnlyList<HistoryEntry> Entries,
    IReadOnlyList<string> None,
    /// <summary>Birth date from the confirmed booklet, if known. Must match <see cref="Age"/>.</summary>
    DateOnly? Birthdate = null,
    /// <summary>Autoimmune disease? Null until asked; only asked in cantons that exclude it (R6.3).</summary>
    bool? Autoimmune = null,
    /// <summary>Special situations ticked by the pharmacist (<see cref="Situation"/>), e.g. tetanus after an injury.</summary>
    IReadOnlyList<string>? Situations = null);

public sealed record AssessResponse(
    DateOnly ReferenceDate,
    IReadOnlyList<Assessment> Results,
    IReadOnlyList<string> Questions,
    IReadOnlyList<Msg> Stops,
    /// <summary>Pharmacy or doctor for each special situation of the request (R6.1), in the order of <see cref="Situation.All"/>.</summary>
    IReadOnlyList<SituationResult> Situations,
    /// <summary>General notes with their passages (<see cref="NoteKey"/>): given together, side effects.</summary>
    IReadOnlyList<Note> Notes);

/// <summary>
/// The counter assessment of one person, from request to response. Shared by the in-browser engine (WebAssembly,
/// what the UI uses: patient data never leaves the browser) and the local API, so both give the same answer.
/// </summary>
public static class Counter
{
    /// <summary>Input errors per field; empty when the request is valid.</summary>
    public static Dictionary<string, string[]> Validate(AssessRequest req, DateOnly today)
    {
        var errors = new Dictionary<string, string[]>();
        if (req.Age is < 1 or > 120) errors["age"] = ["Age must be 1-120."];
        if (req.Birthdate is { } b && (b > today || RulesEngine.AgeOn(b, today) != req.Age))
            errors["birthdate"] = ["Birth date does not match the age."];
        var unknown = (req.Entries ?? []).Select(e => e.Vaccine).Concat(req.None ?? [])
            .Where(v => !RulesEngine.Vaccines.Contains(v)).Distinct().ToArray();
        if (unknown.Length > 0) errors["vaccine"] = [$"Unknown vaccine: {string.Join(", ", unknown)}"];
        var situations = (req.Situations ?? []).Where(s => !Situation.All.Contains(s)).Distinct().ToArray();
        if (situations.Length > 0) errors["situations"] = [$"Unknown situation: {string.Join(", ", situations)}"];
        return errors;
    }

    /// <summary>Assess a valid request (see <see cref="Validate"/>). Unanswered risk checks are kept open, never assumed.</summary>
    public static AssessResponse Assess(RulesEngine engine, AssessRequest req, DateOnly today)
    {
        var person = new Person(req.Age, req.Canton ?? "", req.Pregnant == true, req.Immunodeficient == true, req.Chronic == true,
            req.DtpPrimary == true, req.Birthdate, req.Autoimmune == true);
        string?[] open =
        [
            req.Pregnant is null ? RiskFlags.Pregnant : null,
            req.Immunodeficient is null ? RiskFlags.Immunodeficient : null,
            req.Chronic is null ? RiskFlags.Chronic : null,
            req.DtpPrimary is null ? RiskFlags.DtpPrimary : null,
            // Only where it can change anything: the cantons whose conditions exclude autoimmune disease.
            req.Autoimmune is null && engine.CantonExclusions(person.Canton).Contains(RuleData.Exclusion.Autoimmune)
                ? RiskFlags.Autoimmune : null,
        ];
        var situations = Situation.All.Where((req.Situations ?? []).Contains).ToList();
        var result = engine.Assess(person, open.OfType<string>().ToList(), req.Entries ?? [], req.None ?? [], req.NoRecord, today, situations);
        return new AssessResponse(today, result.Results, result.Questions, result.Stops, result.Situations, result.Notes);
    }
}
