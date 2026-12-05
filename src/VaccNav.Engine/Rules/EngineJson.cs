using System.Text.Json;
using System.Text.Json.Serialization;

namespace VaccNav.Engine.Rules;

/// <summary>
/// Compile-time JSON for the counter request and response (no reflection), so the engine also runs trimmed in
/// WebAssembly. Same shape as ASP.NET Core's web defaults: camelCase, case-insensitive reading.
/// Msg parameters are strings and ints.
/// </summary>
[JsonSourceGenerationOptions(JsonSerializerDefaults.Web)]
[JsonSerializable(typeof(AssessRequest))]
[JsonSerializable(typeof(AssessResponse))]
[JsonSerializable(typeof(Dictionary<string, string[]>))]
[JsonSerializable(typeof(string))]
[JsonSerializable(typeof(int))]
public sealed partial class CounterJson : JsonSerializerContext;

/// <summary>Compile-time JSON for the data files (cantons.json, sources.json, rules/passages.json).</summary>
[JsonSourceGenerationOptions(PropertyNameCaseInsensitive = true)]
[JsonSerializable(typeof(RuleData.CantonFile))]
[JsonSerializable(typeof(RuleData.SourceFile))]
[JsonSerializable(typeof(RuleData.PassageFile))]
internal sealed partial class RuleDataJson : JsonSerializerContext;
