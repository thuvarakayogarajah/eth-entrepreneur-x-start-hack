using Microsoft.AspNetCore.Http.HttpResults;
using VaccNav.Engine.Rules;

namespace VaccNav.Api;

/// <summary>Counter assessment: the rules engine on one person. Stateless; nothing is stored or logged.</summary>
public static class AssessEndpoints
{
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
        IReadOnlyList<string> None);

    public sealed record AssessResponse(
        DateOnly ReferenceDate,
        IReadOnlyList<Assessment> Results,
        IReadOnlyList<string> Questions,
        IReadOnlyList<Msg> Stops);

    public static RouteGroupBuilder MapAssessEndpoints(this RouteGroupBuilder api)
    {
        api.MapPost("/assess", Assess)
            .WithName("Assess")
            .WithTags("Rules")
            .WithSummary("Status, pharmacy permission, coverage and sources for all core vaccines of one person.");
        return api;
    }

    private static Results<Ok<AssessResponse>, ValidationProblem> Assess(AssessRequest req, RulesEngine engine, RulesOptions options)
    {
        var errors = new Dictionary<string, string[]>();
        if (req.Age is < 1 or > 120) errors["age"] = ["Age must be 1-120."];
        var unknown = (req.Entries ?? []).Select(e => e.Vaccine).Concat(req.None ?? [])
            .Where(v => !RulesEngine.Vaccines.Contains(v)).Distinct().ToArray();
        if (unknown.Length > 0) errors["vaccine"] = [$"Unknown vaccine: {string.Join(", ", unknown)}"];
        if (errors.Count > 0) return TypedResults.ValidationProblem(errors);

        var person = new Person(req.Age, req.Canton ?? "", req.Pregnant == true, req.Immunodeficient == true, req.Chronic == true,
            req.DtpPrimary == true);
        string?[] open =
        [
            req.Pregnant is null ? RiskFlags.Pregnant : null,
            req.Immunodeficient is null ? RiskFlags.Immunodeficient : null,
            req.Chronic is null ? RiskFlags.Chronic : null,
            req.DtpPrimary is null ? RiskFlags.DtpPrimary : null,
        ];
        var today = options.Today;
        var result = engine.Assess(person, open.OfType<string>().ToList(), req.Entries ?? [], req.None ?? [], req.NoRecord, today);
        return TypedResults.Ok(new AssessResponse(today, result.Results, result.Questions, result.Stops));
    }
}
