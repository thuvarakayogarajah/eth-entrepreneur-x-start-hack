// Converts the frozen GSK data pack (data/pack/) into the formats the app uses:
//   data/sources.json  <- 04_Sources_metadata.xlsx
//   data/cantons.json  <- 02_Cantonal_table.xlsx (sheets Rules, Cantons, National_2027)
//   data/text/<ID>.md  <- official PDFs, text per page (needs `pdftotext`, brew install poppler)
// Values are copied verbatim; the only normalisation is ids/enums and dates. Fails loudly on anything unexpected.
// Run from the repo root: dotnet run scripts/convert-data.cs
#:package ClosedXML@0.105.1
#:property PublishAot=false

using System.Diagnostics;
using System.Globalization;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;
using ClosedXML.Excel;

var dataDir = Path.GetFullPath("data");
var packDir = Path.Combine(dataDir, "pack");
if (!Directory.Exists(packDir)) Fail($"Not found: {packDir}. Run from the repo root.");

var json = new JsonSerializerOptions
{
    WriteIndented = true,
    PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
    DefaultIgnoreCondition = JsonIgnoreCondition.Never,
    Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
};

var sources = ConvertSources();
ConvertCantons();
ExtractTexts(sources);
Console.WriteLine("Done.");

// ---------------------------------------------------------------- sources.json

List<Source> ConvertSources()
{
    using var wb = new XLWorkbook(Path.Combine(packDir, "04_Sources_metadata.xlsx"));
    var rows = ReadTable(wb.Worksheet("Sources"));
    var list = rows.Select(r =>
    {
        var id = r["ID"];
        var folder = r["Folder"];
        var file = r["File name"];
        string? path = file is "" or "–" ? null
            : folder == "(root)" ? $"pack/{file}" : $"pack/{folder}/{file}";
        if (path != null && !File.Exists(Path.Combine(dataDir, path))) Fail($"{id}: file missing: {path}");
        var url = r["Source URL"];
        return new Source(
            Id: id,
            Kind: id[0] switch { 'D' => "document", 'T' => "table", 'B' => "booklet", 'L' => "link", _ => Throw<string>($"Unknown id {id}") },
            Title: r["Title"],
            Publisher: r["Publisher / author"],
            Type: r["Type"],
            Language: r["Language"],
            Version: r["Date / version"],
            UsedFor: r["What it is used for"],
            Url: url.StartsWith("http") ? url : null,
            RetrievedOn: ParseDate(r["Retrieved on"], id),
            Path: path,
            TextPath: id.StartsWith('D') ? $"text/{id}.md" : null);
    }).ToList();

    Write("sources.json", new
    {
        generatedFrom = "pack/04_Sources_metadata.xlsx",
        generatedBy = "scripts/convert-data.cs",
        notes = ReadColumn(wb.Worksheet("Notes")),
        sources = list,
    });
    return list;
}

// ---------------------------------------------------------------- cantons.json

void ConvertCantons()
{
    using var wb = new XLWorkbook(Path.Combine(packDir, "02_Cantonal_table.xlsx"));

    var vaccineIds = new Dictionary<string, string>
    {
        ["Influenza"] = "influenza",
        ["COVID-19"] = "covid19",
        ["TBE (FSME)"] = "tbe",
        ["Herpes zoster (shingles)"] = "herpes_zoster",
        ["Diphtheria-tetanus-pertussis booster (± polio)"] = "dtp_booster",
        ["Pneumococcal"] = "pneumococcal",
        ["Meningococcal"] = "meningococcal",
        ["RSV"] = "rsv",
    };
    var permissions = new Dictionary<string, string>
    {
        ["Allowed"] = "allowed",
        ["Not in cantonal list"] = "not_in_cantonal_list",
        ["Follow-up doses only"] = "follow_up_doses_only",
    };

    var rules = ReadTable(wb.Worksheet("Rules"));
    if (rules.Count != 26 * 8) Fail($"Rules: expected 208 rows, got {rules.Count}");

    var cantonRows = ReadTable(wb.Worksheet("Cantons"));
    if (cantonRows.Count != 26) Fail($"Cantons: expected 26 rows, got {cantonRows.Count}");

    var cantons = cantonRows.Select(c =>
    {
        var code = c["Canton"];
        var vaccines = new SortedDictionary<string, object>(
            vaccineIds.Values.ToDictionary(v => v, v => (object)null!));
        foreach (var r in rules.Where(r => r["Canton"] == code))
        {
            var vaccine = Lookup(vaccineIds, r["Vaccine"], $"{code} vaccine");
            var permission = Lookup(permissions, r["Pharmacist may vaccinate"], $"{code}|{vaccine} permission");
            var pharmaSuisse = Lookup(permissions, r["pharmaSuisse 11.11.2026"], $"{code}|{vaccine} pharmaSuisse");
            vaccines[vaccine] = new
            {
                permission,
                minAge = r["Min. age"] == "" ? (int?)null : int.Parse(r["Min. age"], CultureInfo.InvariantCulture),
                prescriptionNeeded = r["Prescription needed"],
                note = NullIfEmpty(r["Vaccine-specific note"]),
                pharmaSuisse,
                permissionDiffersFromPharmaSuisse = permission != pharmaSuisse,
                // Any difference between cantonal text and pharmaSuisse: the permission itself, or one the table's
                // note records (e.g. NE shingles: canton from 65, pharmaSuisse no age limit; "cantonal text prevails").
                sourcesDiffer = permission != pharmaSuisse
                    || r["Vaccine-specific note"].Contains("cantonal text prevails", StringComparison.OrdinalIgnoreCase),
                status = r["Status"],
                source = new { title = r["Source"], url = r["Source URL"], date = r["Source date"] },
            };
        }
        var missing = vaccines.Where(kv => kv.Value is null).Select(kv => kv.Key).ToList();
        if (missing.Count > 0) Fail($"{code}: no rule for {string.Join(", ", missing)}");

        return new
        {
            code,
            name = c["Canton name"],
            generalConditions = c["General conditions"],
            source = new { title = c["Source"], url = c["Source URL"], date = c["Source date"] },
            secondCheck = c["Second check"],
            status = c["Status"],
            vaccines,
        };
    }).ToList();

    var national = ReadTable(wb.Worksheet("National_2027"))
        .Select(r => new { topic = r["Topic"], rule = r["Rule from 01.01.2027"], source = r["Source"] })
        .ToList();

    Write("cantons.json", new
    {
        sourceId = "T01",
        generatedFrom = "pack/02_Cantonal_table.xlsx",
        generatedBy = "scripts/convert-data.cs",
        freezeDate = "2026-12-02",
        readme = ReadColumn(wb.Worksheet("README")),
        vaccines = vaccineIds.Select(kv => new { id = kv.Value, label = kv.Key }),
        permissionValues = permissions.Select(kv => new { id = kv.Value, label = kv.Key }),
        cantons,
        national2027 = national,
    });
}

// ---------------------------------------------------------------- text/<ID>.md

void ExtractTexts(List<Source> all)
{
    var textDir = Path.Combine(dataDir, "text");
    Directory.CreateDirectory(textDir);
    foreach (var s in all.Where(s => s.Kind == "document"))
    {
        var pdf = Path.Combine(dataDir, s.Path!);
        var pages = int.Parse(Run("pdfinfo", pdf).Split('\n')
            .First(l => l.StartsWith("Pages:")).Split(':')[1].Trim(), CultureInfo.InvariantCulture);

        using var w = new StreamWriter(Path.Combine(textDir, $"{s.Id}.md"));
        w.WriteLine($"<!-- Generated by scripts/convert-data.cs from {s.Path}. Do not edit. Page = PDF page index (1-based). -->");
        w.WriteLine($"# {s.Id}: {s.Title}");
        w.WriteLine();
        w.WriteLine($"- Publisher: {s.Publisher}");
        w.WriteLine($"- Version: {s.Version}");
        w.WriteLine($"- Source: {s.Url}");
        // D04 is a single colour-coded matrix: keep the column layout, and flag that the colours are lost.
        var layout = s.Id == "D04";
        if (layout)
        {
            w.WriteLine();
            w.WriteLine("> Allowed / not allowed is shown by cell colour in the PDF and is NOT in this text. " +
                        "Use the `pharmaSuisse` field in cantons.json or the original PDF.");
        }
        for (var p = 1; p <= pages; p++)
        {
            string[] mode = layout ? ["-layout"] : [];
            var text = Run("pdftotext", [.. mode, "-enc", "UTF-8", "-f", $"{p}", "-l", $"{p}", pdf, "-"]).Replace("\f", "").TrimEnd();
            w.WriteLine();
            w.WriteLine($"## Page {p}");
            w.WriteLine();
            w.WriteLine(layout ? $"```text\n{text}\n```" : text);
        }
        Console.WriteLine($"text/{s.Id}.md: {pages} pages");
    }
}

// ---------------------------------------------------------------- helpers

static List<Dictionary<string, string>> ReadTable(IXLWorksheet ws)
{
    var range = ws.RangeUsed() ?? throw new InvalidOperationException($"Sheet {ws.Name} is empty");
    var header = range.FirstRow().Cells().Select(c => c.GetString().Trim()).ToList();
    return range.Rows().Skip(1)
        .Select(row => header.Select((h, i) => (h, v: Clean(row.Cell(i + 1).GetFormattedString())))
            .ToDictionary(x => x.h, x => x.v))
        .Where(d => d.Values.Skip(1).Any(v => v != "")) // skip blank rows (first column may hold a formula key)
        .ToList();
}

static List<string> ReadColumn(IXLWorksheet ws) =>
    ws.Column(1).CellsUsed().Select(c => Clean(c.GetString())).Where(s => s != "").ToList();

static string Clean(string s) => s.Replace("\r\n", "\n").Trim();

static string? NullIfEmpty(string s) => s == "" ? null : s;

static string Lookup(Dictionary<string, string> map, string key, string what) =>
    map.TryGetValue(key, out var v) ? v : Throw<string>($"Unexpected value for {what}: '{key}'");

static string ParseDate(string s, string what) =>
    DateOnly.TryParseExact(s, "dd.MM.yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d)
        ? d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)
        : Throw<string>($"{what}: bad date '{s}'");

void Write(string file, object value)
{
    File.WriteAllText(Path.Combine(dataDir, file), JsonSerializer.Serialize(value, json) + "\n");
    Console.WriteLine($"{file} written");
}

static string Run(string exe, params string[] args)
{
    var psi = new ProcessStartInfo(exe) { RedirectStandardOutput = true, RedirectStandardError = true };
    foreach (var a in args) psi.ArgumentList.Add(a);
    using var p = Process.Start(psi) ?? throw new InvalidOperationException($"Cannot start {exe}");
    var output = p.StandardOutput.ReadToEnd();
    p.WaitForExit();
    if (p.ExitCode != 0) Fail($"{exe} failed: {p.StandardError.ReadToEnd()}");
    return output;
}

static void Fail(string message) => throw new InvalidDataException(message);
static T Throw<T>(string message) => throw new InvalidDataException(message);

record Source(
    string Id, string Kind, string Title, string Publisher, string Type, string Language, string Version,
    string UsedFor, string? Url, string RetrievedOn, string? Path, string? TextPath);
