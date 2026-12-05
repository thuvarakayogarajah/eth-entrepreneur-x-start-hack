using System.Text.Json;
using System.Text.Json.Nodes;
using VaccNav.Engine.Rules;

namespace VaccNav.Engine.Tests;

/// <summary>
/// The UI runs the engine in the browser (WebAssembly) with compile-time JSON; the local API uses ASP.NET Core's
/// reflection-based web defaults. Both must read and write exactly the same JSON.
/// </summary>
public class CounterJsonTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    private const string Request = """
        {"age":70,"canton":"VD","pregnant":false,"immunodeficient":false,"chronic":null,"dtpPrimary":null,"noRecord":false,
         "entries":[{"vaccine":"dtp_booster","date":"2010-03-01","dose":null},{"vaccine":"influenza","date":"2025-10-15","dose":2}],
         "none":["rsv"]}
        """;

    [Fact]
    public void Request_reads_the_same()
    {
        var generated = JsonSerializer.Deserialize(Request, CounterJson.Default.AssessRequest)!;
        var reflected = JsonSerializer.Deserialize<AssessRequest>(Request, Web)!;
        Assert.Equal(JsonSerializer.Serialize(reflected, Web), JsonSerializer.Serialize(generated, CounterJson.Default.AssessRequest));
        Assert.Equal(2, generated.Entries[1].Dose);
    }

    [Fact]
    public void Response_writes_the_same()
    {
        var req = JsonSerializer.Deserialize(Request, CounterJson.Default.AssessRequest)!;
        Assert.Empty(Counter.Validate(req, TestData.Today));
        var response = Counter.Assess(TestData.Engine, req, TestData.Today);

        var generated = JsonNode.Parse(JsonSerializer.Serialize(response, CounterJson.Default.AssessResponse));
        var reflected = JsonNode.Parse(JsonSerializer.Serialize(response, Web));
        Assert.True(JsonNode.DeepEquals(reflected, generated));
        Assert.Equal("2026-12-05", generated!["referenceDate"]!.GetValue<string>());
    }

    [Fact]
    public void Invalid_request_is_rejected()
    {
        var req = JsonSerializer.Deserialize(Request, CounterJson.Default.AssessRequest)! with { Age = 0, None = ["polio"] };
        var errors = Counter.Validate(req, TestData.Today);
        Assert.Contains("age", errors.Keys);
        Assert.Contains("vaccine", errors.Keys);
    }

    [Theory]
    [InlineData("1992-03-14", 34, true)]
    [InlineData("1992-12-06", 33, true)]  // birthday tomorrow
    [InlineData("1992-12-05", 34, true)]  // birthday today
    [InlineData("1992-03-14", 35, false)]
    [InlineData("2027-01-01", 1, false)]  // in the future
    public void Birthdate_must_match_the_age(string birthdate, int age, bool ok)
    {
        var req = JsonSerializer.Deserialize(Request, CounterJson.Default.AssessRequest)! with { Age = age, Birthdate = DateOnly.Parse(birthdate) };
        Assert.Equal(ok, !Counter.Validate(req, TestData.Today).ContainsKey("birthdate"));
    }
}
