namespace VaccNav.Engine.Rules;

/// <summary>Section "Rules" in appsettings.json.</summary>
public sealed class RulesOptions
{
    /// <summary>Reference date for all calculations. The data pack uses 5 December 2026 as "today".</summary>
    public DateOnly Today { get; set; } = new(2026, 12, 5);

    /// <summary>Data folder (cantons.json, sources.json, rules/), relative to the app folder.</summary>
    public string DataPath { get; set; } = "data";
}
