using Microsoft.AspNetCore.Http.HttpResults;
using VaccNav.Engine.Rules;

namespace VaccNav.Api;

/// <summary>
/// Counter assessment over HTTP (localhost). The UI does not use it: it runs the same engine in the browser
/// (src/VaccNav.Wasm), so patient data never leaves the browser. Kept for scripts, the .http file and checks that both agree.
/// Stateless; nothing is stored or logged.
/// </summary>
public static class AssessEndpoints
{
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
        var errors = Counter.Validate(req, options.Today);
        if (errors.Count > 0) return TypedResults.ValidationProblem(errors);
        return TypedResults.Ok(Counter.Assess(engine, req, options.Today));
    }
}
