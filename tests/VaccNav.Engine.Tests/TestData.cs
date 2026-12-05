using VaccNav.Engine.Rules;

namespace VaccNav.Engine.Tests;

internal static class TestData
{
    public static string DataDir => Path.Combine(AppContext.BaseDirectory, "data");

    public static readonly RuleData Rules = RuleData.Load(DataDir);

    public static readonly RulesEngine Engine = new(Rules);

    /// <summary>"Today" of the data pack.</summary>
    public static readonly DateOnly Today = new(2026, 12, 5);
}
