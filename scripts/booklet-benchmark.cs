// Benchmarks the booklet reader (local Ollama model, or the built-in OCR with --reader ocr) on the five data-pack booklets against the ground truth.
// Reports per booklet: field accuracy (date, antigens, dose), precision of auto-accepted entries (target 100 %),
// share of entries that go to the review queue, time. B4 and B5 are held out: tune prompts on B1-B3 only.
//
// Run from the repo root (Ollama must be running, models pulled):
//   dotnet run scripts/booklet-benchmark.cs -- --model qwen3-vl:4b-instruct
//   dotnet run scripts/booklet-benchmark.cs -- --model qwen3-vl:8b-instruct --second-model glm-ocr --only B1,B2
//   dotnet run scripts/booklet-benchmark.cs -- --model qwen3-vl:4b-instruct --second-pass   (read uncertain rows twice; off by default, as in the app)
//   dotnet run scripts/booklet-benchmark.cs -- --reader ocr   (built-in text reader, RapidOCR; no Ollama needed)
//   dotnet run scripts/booklet-benchmark.cs -- --model qwen3-vl:4b-instruct --deadline 600   (no cutoff: the real reading time)
//   dotnet run scripts/booklet-benchmark.cs -- --model qwen3-vl:4b-instruct --page-size 1400  (page image size sent to the model; default 1200)
// Writes artifacts/benchmark/<model>-<time>.json (git-ignored). All data is fictional.
#:project ../src/VaccNav.Booklet/VaccNav.Booklet.csproj
#:property PublishAot=false

using System.Diagnostics;
using System.Text.Json;
using Microsoft.Extensions.Logging.Abstractions;
using OllamaSharp;
using VaccNav.Booklet;
using VaccNav.Booklet.Analysis;
using VaccNav.Booklet.Evaluation;
using VaccNav.Booklet.Normalize;
using VaccNav.Booklet.Reading;

string Arg(string name, string? fallback = null)
{
    var i = Array.IndexOf(args, name);
    return i >= 0 && i + 1 < args.Length ? args[i + 1] : fallback ?? "";
}

var useOcr = Arg("--reader", "ollama").Equals("ocr", StringComparison.OrdinalIgnoreCase);
var model = useOcr ? OcrPageReader.ModelName : Arg("--model", "qwen3-vl:4b-instruct");
var secondModel = Arg("--second-model");
var secondPass = !useOcr && (args.Contains("--second-pass") || secondModel.Length > 0);
var only = Arg("--only").Split(',', StringSplitOptions.RemoveEmptyEntries).ToHashSet();
var baseUrl = Arg("--url", "http://localhost:11434");

var root = Directory.GetCurrentDirectory();
var photosDir = Path.Combine(root, "data", "pack", "03_Vaccination_booklets");
var truthDir = Path.Combine(root, "tests", "VaccNav.Booklet.Tests", "GroundTruth");
if (!Directory.Exists(photosDir) || !Directory.Exists(truthDir)) { Console.Error.WriteLine("Run from the repo root."); return 1; }

var ollama = new OllamaOptions { BaseUrl = baseUrl, Model = model, FallbackModel = null, SecondPassModel = secondModel.Length > 0 ? secondModel : null };
var deadline = int.TryParse(Arg("--deadline"), out var d) && d > 0 ? d : new BookletOptions().DeadlineSeconds;
var pageSize = int.TryParse(Arg("--page-size"), out var ps) && ps > 0 ? ps : new BookletOptions().PageMaxSide;
var options = new BookletOptions { SecondPass = secondPass, DeadlineSeconds = deadline, PageMaxSide = pageSize, Today = new DateOnly(2026, 12, 5) };

IVisionReader primary;
IVisionReader? secondary = null;
IModelLoader loader;
if (useOcr)
{
    primary = new OcrPageReader(OcrPageReader.DefaultModelsDir);
    loader = NoModelLoader.Instance;
}
else
{
    var client = new OllamaApiClient(new HttpClient { BaseAddress = new Uri(baseUrl), Timeout = TimeSpan.FromMinutes(10) });
    var (running, installed) = await OllamaVisionReader.ProbeAsync(client, CancellationToken.None);
    if (!running) { Console.Error.WriteLine($"Ollama is not running at {baseUrl} (ollama serve)."); return 1; }
    foreach (var m in new[] { model, secondModel }.Where(m => m.Length > 0))
        if (!installed.Any(i => i == m || i == m + ":latest")) { Console.Error.WriteLine($"Model {m} not installed: ollama pull {m}"); return 1; }

    var gate = new SemaphoreSlim(options.MaxParallel);
    primary = new OllamaVisionReader(client, ollama, model, null, gate, NullLogger.Instance);
    secondary = ollama.SecondPassModel is { } sm ? new OllamaVisionReader(client, ollama, sm, null, gate, NullLogger.Instance) : null;
    loader = new OllamaModelLoader(client, ollama, NullLogger<OllamaModelLoader>.Instance);
}
var catalog = ProductCatalog.Load(Path.Combine(root, "data", "booklet", "products.csv"));
var pipeline = new BookletPipeline(new BookletReaders(primary, secondary),
    new BookletAnalyzer(catalog, new CoreVaccineFingerprint(), options), options, TimeProvider.System, loader);

Console.WriteLine($"Model {model}{(secondary is null ? "" : " + " + secondModel)}, second pass {(secondPass ? "on" : "off")}, deadline {deadline} s, page size {pageSize} px");
// Load the model before timing, so the first booklet measures reading only (as in the app after warm-up).
var loadWatch = Stopwatch.StartNew();
if (!await loader.EnsureLoadedAsync(CancellationToken.None)) { Console.Error.WriteLine($"Could not load {model}."); return 1; }
Console.WriteLine($"Model loaded in {loadWatch.Elapsed.TotalSeconds:F1} s (not counted below)");
Console.WriteLine();
Console.WriteLine("Booklet  Rows  Found  Date  Antigens  Dose  Auto  AutoOK  Review  Extra   Time");

var report = new List<object>();
var scores = new List<(BookletScore Score, bool Holdout, long Ms)>();
foreach (var file in Directory.GetFiles(truthDir, "B*.json").Order())
{
    var truth = GroundTruthBooklet.Load(file);
    if (only.Count > 0 && !only.Contains(truth.Booklet)) continue;

    var streams = truth.Photos.Select(p => (Stream)File.OpenRead(Path.Combine(photosDir, p.File))).ToList();
    var watch = Stopwatch.StartNew();
    BookletResult result;
    try { result = await pipeline.ReadAsync(streams, CancellationToken.None); }
    catch (BookletReaderUnavailableException e) { Console.WriteLine($"{truth.Booklet}: reader failed: {e.InnerException?.Message}"); continue; }
    finally { foreach (var s in streams) s.Dispose(); }
    watch.Stop();

    var score = BookletScore.Compare(truth, result);
    scores.Add((score, truth.Holdout, watch.ElapsedMilliseconds));
    Console.WriteLine($"{truth.Booklet + (truth.Holdout ? "*" : ""),-8} {score.Expected,4} {score.Found,6} {score.DateCorrect,5} {score.AntigensCorrect,9} {score.DoseCorrect,5} {score.AutoAccepted,5} {score.AutoAcceptedCorrect,7} {score.InReview,7} {score.Extra,6} {watch.Elapsed.TotalSeconds,6:F1}s");
    foreach (var error in score.Errors) Console.WriteLine($"         {error}");
    report.Add(new { truth.Booklet, truth.Holdout, Score = score, ElapsedMs = watch.ElapsedMilliseconds, Result = result with { Entries = result.Entries.Select(e => e with { Crop = null }).ToList() } });
}

void Summary(string label, IEnumerable<(BookletScore Score, bool Holdout, long Ms)> set)
{
    var s = set.ToList();
    if (s.Count == 0) return;
    int rows = s.Sum(x => x.Score.Expected), auto = s.Sum(x => x.Score.AutoAccepted), autoOk = s.Sum(x => x.Score.AutoAcceptedCorrect);
    int found = s.Sum(x => x.Score.Found), review = s.Sum(x => x.Score.InReview);
    Console.WriteLine($"{label}: date {Pct(s.Sum(x => x.Score.DateCorrect), rows)}, antigens {Pct(s.Sum(x => x.Score.AntigensCorrect), rows)}, " +
                      $"auto-accepted precision {Pct(autoOk, auto)} ({autoOk}/{auto}), review {Pct(review, found)}, " +
                      $"avg {s.Average(x => x.Ms) / 1000:F1}s per booklet");
}
static string Pct(int a, int b) => b == 0 ? "-" : $"{100.0 * a / b:F0} %";

Console.WriteLine();
Summary("Tuning set (B1-B3)", scores.Where(x => !x.Holdout));
Summary("Held out (B4-B5)  ", scores.Where(x => x.Holdout));

var outDir = Path.Combine(root, "artifacts", "benchmark");
Directory.CreateDirectory(outDir);
var outFile = Path.Combine(outDir, $"{model.Replace(':', '_').Replace('/', '_')}-{DateTime.Now:yyyyMMdd-HHmmss}.json");
File.WriteAllText(outFile, JsonSerializer.Serialize(report, new JsonSerializerOptions { WriteIndented = true }));
Console.WriteLine($"\nReport: {Path.GetRelativePath(root, outFile)}");
return scores.Any(x => x.Score.AutoAccepted != x.Score.AutoAcceptedCorrect) ? 2 : 0;
