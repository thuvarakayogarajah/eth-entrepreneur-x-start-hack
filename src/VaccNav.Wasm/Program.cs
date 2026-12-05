using System.Runtime.InteropServices.JavaScript;
using System.Runtime.Versioning;
using System.Text.Json;
using VaccNav.Booklet;
using VaccNav.Booklet.Analysis;
using VaccNav.Booklet.Normalize;
using VaccNav.Booklet.Phone;
using VaccNav.Engine.Rules;

// Nothing to do at start-up: the frontend calls the exported methods below.
return;

namespace VaccNav.Wasm
{
    /// <summary>
    /// The counter assessment as JavaScript functions (web/src/lib/engine.ts). Runs entirely in the browser tab:
    /// no network, no storage. JSON in, JSON out, in the same shape as POST /api/assess.
    /// </summary>
    [SupportedOSPlatform("browser")]
    public static partial class EngineExports
    {
        private static readonly Lazy<RulesEngine> Engine = new(() =>
            new RulesEngine(RuleData.FromJson(Resource("cantons.json"), Resource("sources.json"), Resource("passages.json"))));

        /// <summary>Load the rule data and check it (every passage cites a known document). Throws if the data is invalid.</summary>
        [JSExport]
        public static void Init() => _ = Engine.Value;

        /// <summary>The data pack's "today" (yyyy-MM-dd), the reference date of every calculation.</summary>
        [JSExport]
        public static string Today() => new RulesOptions().Today.ToString("yyyy-MM-dd");

        /// <summary>Assess one person. Throws (a JavaScript Error) with the field errors when the request is invalid.</summary>
        [JSExport]
        public static string Assess(string requestJson)
        {
            var req = JsonSerializer.Deserialize(requestJson, CounterJson.Default.AssessRequest)
                ?? throw new ArgumentException("Empty request.");
            var today = new RulesOptions().Today;
            var errors = Counter.Validate(req, today);
            if (errors.Count > 0)
            {
                throw new ArgumentException(string.Join(" ", errors.SelectMany(e => e.Value)));
            }
            var response = Counter.Assess(Engine.Value, req, today);
            return JsonSerializer.Serialize(response, CounterJson.Default.AssessResponse);
        }

        /// <summary>
        /// Analyse a booklet transcribed on the phone (JSON as in docs/phone-handoff.md): dates, products, plausibility
        /// and whether an uncertain entry changes the answer. Returns the review list (BookletResult) as JSON.
        /// </summary>
        [JSExport]
        public static string AnalyzeBooklet(string bookletJson)
        {
            var booklet = JsonSerializer.Deserialize(bookletJson, BookletJson.Default.PhoneBooklet)
                ?? throw new ArgumentException("Empty booklet.");
            var result = PhoneImport.Analyze(booklet, Analyzer.Value, new RulesOptions().Today);
            return JsonSerializer.Serialize(result, BookletJson.Default.BookletResult);
        }

        /// <summary>The reviewed entries -> clean vaccination history for the counter (same as POST /api/booklet/confirm was).</summary>
        [JSExport]
        public static string ConfirmBooklet(string requestJson)
        {
            var request = JsonSerializer.Deserialize(requestJson, BookletJson.Default.ConfirmRequest)
                ?? throw new ArgumentException("Empty request.");
            var result = BookletConfirmer.Confirm(request, new RulesOptions().Today);
            return JsonSerializer.Serialize(result, BookletJson.Default.ConfirmResult);
        }

        /// <summary>One choice per antigen set of the product table, for "Change vaccine" in the review.</summary>
        [JSExport]
        public static string BookletProducts() =>
            JsonSerializer.Serialize(Catalog.Value.Choices(), BookletJson.Default.IReadOnlyListProductSuggestion);

        private static readonly Lazy<ProductCatalog> Catalog = new(() => ProductCatalog.Parse(Resource("products.csv")));

        // The real rules decide whether an uncertain entry changes the answer.
        private static readonly Lazy<BookletAnalyzer> Analyzer = new(() =>
            new BookletAnalyzer(Catalog.Value, new RulesHistoryEvaluator(Engine.Value), new BookletOptions()));

        private static string Resource(string name)
        {
            using var stream = typeof(EngineExports).Assembly.GetManifestResourceStream(name)
                ?? throw new InvalidOperationException($"Missing embedded data file {name}");
            using var reader = new StreamReader(stream);
            return reader.ReadToEnd();
        }
    }
}
