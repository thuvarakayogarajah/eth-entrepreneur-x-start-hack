using System.Text.Json.Serialization;
using VaccNav.Engine.Catalog;

namespace VaccNav.Booklet.Normalize;

[JsonConverter(typeof(JsonStringEnumConverter<MatchKind>))]
public enum MatchKind
{
    /// <summary>Every name found matched the table exactly.</summary>
    Exact,
    /// <summary>Matched exactly, but other words could be a product name we do not know.</summary>
    Partial,
    /// <summary>Close to one known spelling (handwriting/OCR slip). Must be confirmed.</summary>
    Fuzzy,
    /// <summary>No known spelling: "information missing".</summary>
    None,
}

/// <summary>
/// A spelling from the table that the written text might mean, offered to the pharmacist as a one-click choice.
/// Never used on its own: the entry stays unmapped ("information missing") until the pharmacist picks it.
/// </summary>
public sealed record ProductSuggestion(string Product, IReadOnlyList<string> Antigens);

public sealed record ProductMatch(MatchKind Kind, IReadOnlyList<string> Antigens, IReadOnlyList<string> MatchedSpellings, string? Product)
{
    public static readonly ProductMatch NoMatch = new(MatchKind.None, [], [], null);
}

/// <summary>
/// Fixed lookup table from written spellings to antigens (data/booklet/products.csv).
/// Exact matches on contiguous word groups, longest first; several matches are combined ("DiTePer + Polio").
/// Fuzzy matching only when nothing matched exactly, only for words of 5+ letters, and only if one antigen set is clearly closest.
/// </summary>
public sealed class ProductCatalog
{
    public const double FuzzyThreshold = 0.8;
    private const double FuzzyMargin = 0.1;
    private const int MaxNgram = 4;

    /// <summary>Words that carry no product information. Anything else unmatched makes the match Partial.</summary>
    private static readonly HashSet<string> Noise = new(StringComparer.Ordinal)
    {
        "booster", "rappel", "auffrischung", "richiamo", "reise", "voyage", "viaggio", "travel",
        "dose", "dosis", "dosi", "lot", "ch", "chb", "charge", "ml", "hochdosis", "high", "haute",
        "recopie", "abgeschrieben", "kopie", "copie", "lt", "laut", "pat", "patient", "patientin", "selon", "le", "la", "de", "du",
        "erwachsene", "adulte", "adultes", "adulti", "adult", "kinder", "enfant", "enfants", "bambini",
        "links", "rechts", "gauche", "droit", "droite", "arm", "bras", "im", "sc", "re", "er", "ere", "eme", "e",
        "und", "et", "e", "and", "mit", "avec", "plus", "impfung", "vaccin", "vaccination", "vaccino", "impfstoff",
        "tetra", "lp", "xbb", "jn", "kp", "ba", "omicron",
        "stagionale", "saisonniere", "saisonal", "seasonal", "nachholimpfung", "rattrapage", "grundimmunisierung",
    };

    private readonly Dictionary<string, Entry> _byCompact;
    private readonly List<Entry> _entries;

    private sealed record Entry(string Spelling, string Compact, IReadOnlyList<string> Antigens);

    public ProductCatalog(IEnumerable<(string Spelling, IReadOnlyList<string> Antigens)> spellings)
    {
        _entries = [];
        _byCompact = new Dictionary<string, Entry>(StringComparer.Ordinal);
        foreach (var (spelling, antigens) in spellings)
        {
            foreach (var a in antigens)
                if (!Antigens.IsKnown(a)) throw new InvalidDataException($"Unknown antigen '{a}' for '{spelling}'.");
            var compact = TextNorm.Compact(spelling);
            if (compact.Length == 0) continue;
            var entry = new Entry(spelling, compact, antigens.Order(StringComparer.Ordinal).ToArray());
            if (_byCompact.TryGetValue(compact, out var existing) && !existing.Antigens.SequenceEqual(entry.Antigens))
                throw new InvalidDataException($"Spelling '{spelling}' maps to two different antigen sets.");
            _byCompact[compact] = entry;
            _entries.Add(entry);
        }
    }

    public int Count => _entries.Count;

    public static ProductCatalog Load(string csvPath)
    {
        var rows = new List<(string, IReadOnlyList<string>)>();
        var header = true;
        foreach (var line in File.ReadLines(csvPath))
        {
            if (line.Length == 0 || line.StartsWith('#')) continue;
            if (header) { header = false; continue; }
            var cols = line.Split(';');
            if (cols.Length < 2) throw new InvalidDataException($"Bad line in {csvPath}: {line}");
            var antigens = cols[0].Split(' ', StringSplitOptions.RemoveEmptyEntries);
            foreach (var spelling in cols[1].Split('|', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
                rows.Add((spelling, antigens));
        }
        return new ProductCatalog(rows);
    }

    /// <summary>Matches written text (label brand, subtitle or handwriting) against the table.</summary>
    public ProductMatch Match(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return ProductMatch.NoMatch;
        var tokens = TextNorm.Tokens(text);
        if (tokens.Count == 0) return ProductMatch.NoMatch;

        var used = new bool[tokens.Count];
        var matched = new List<Entry>();
        for (var n = Math.Min(MaxNgram, tokens.Count); n >= 1; n--)
        {
            for (var i = 0; i + n <= tokens.Count; i++)
            {
                if (Enumerable.Range(i, n).Any(k => used[k])) continue;
                var key = string.Concat(tokens.Skip(i).Take(n));
                if (!_byCompact.TryGetValue(key, out var entry)) continue;
                matched.Add(entry);
                for (var k = i; k < i + n; k++) used[k] = true;
            }
        }

        if (matched.Count > 0)
        {
            var leftovers = tokens.Where((t, i) => !used[i] && IsWordLike(t) && !Noise.Contains(t)).ToList();
            var antigens = matched.SelectMany(e => e.Antigens).Distinct().Order(StringComparer.Ordinal).ToArray();
            // Display name: the longest spelling, as the table writes it.
            var product = matched.OrderByDescending(e => e.Compact.Length).First().Spelling;
            return new ProductMatch(leftovers.Count == 0 ? MatchKind.Exact : MatchKind.Partial, antigens,
                matched.Select(e => e.Spelling).ToArray(), product);
        }

        return Fuzzy(tokens);
    }

    private ProductMatch Fuzzy(List<string> tokens)
    {
        var candidates = new List<string>();
        for (var n = 1; n <= Math.Min(MaxNgram, tokens.Count); n++)
            for (var i = 0; i + n <= tokens.Count; i++)
                candidates.Add(string.Concat(tokens.Skip(i).Take(n)));

        var scored = _entries
            .Where(e => e.Compact.Length >= 5)
            .Select(e => (Entry: e, Score: candidates.Where(c => c.Length >= 5).Select(c => TextNorm.Similarity(c, e.Compact)).DefaultIfEmpty(0).Max()))
            .Where(x => x.Score >= FuzzyThreshold)
            .OrderByDescending(x => x.Score)
            .ToList();
        if (scored.Count == 0) return ProductMatch.NoMatch;

        var best = scored[0];
        var rival = scored.FirstOrDefault(x => !x.Entry.Antigens.SequenceEqual(best.Entry.Antigens));
        if (rival.Entry is not null && best.Score - rival.Score < FuzzyMargin) return ProductMatch.NoMatch;
        return new ProductMatch(MatchKind.Fuzzy, best.Entry.Antigens, [best.Entry.Spelling], best.Entry.Spelling);
    }

    public const double SuggestThreshold = 0.6;
    private const int MinPrefix = 4;
    private const int MaxSuggestions = 3;

    /// <summary>
    /// For text that <see cref="Match"/> does not recognise: up to three spellings it might mean, one per antigen set, best
    /// first. A cut-off word ("Dukor..") is suggested by prefix (4+ letters), a misspelt one by similarity (60%+, below
    /// the fuzzy threshold or too close to a rival). Recognised text gets no suggestions: its mapping stands.
    /// </summary>
    public IReadOnlyList<ProductSuggestion> Suggest(string? text)
    {
        if (string.IsNullOrWhiteSpace(text) || Match(text).Kind != MatchKind.None) return [];
        var words = TextNorm.Tokens(text).Where(t => t.Length >= MinPrefix && t.All(char.IsLetter) && !Noise.Contains(t)).ToList();
        if (words.Count == 0) return [];

        return _entries
            .Where(e => e.Compact.Length >= MinPrefix)
            .Select(e => (Entry: e, Score: words.Select(w => Score(w, e.Compact)).Max()))
            .Where(x => x.Score >= SuggestThreshold)
            // Best first; on a tie the shorter spelling (closer to what is written), then table order.
            .OrderByDescending(x => x.Score).ThenBy(x => x.Entry.Compact.Length)
            .DistinctBy(x => string.Join(' ', x.Entry.Antigens))
            .Take(MaxSuggestions)
            .Select(x => new ProductSuggestion(x.Entry.Spelling, x.Entry.Antigens))
            .ToList();

        // A word that is the start of a spelling ranks above any misspelling.
        static double Score(string word, string compact) =>
            compact.Length > word.Length && compact.StartsWith(word, StringComparison.Ordinal) ? 1 : TextNorm.Similarity(word, compact);
    }

    /// <summary>One choice per antigen set (first spelling in the table), for "Change vaccine" in the review screen.</summary>
    public IReadOnlyList<ProductSuggestion> Choices() =>
        _entries.DistinctBy(e => string.Join(' ', e.Antigens)).Select(e => new ProductSuggestion(e.Spelling, e.Antigens)).ToList();

    /// <summary>A token that could be (part of) a name: 3+ letters, no digits (lot numbers, doses and dates are not names).</summary>
    private static bool IsWordLike(string token) => token.Length >= 3 && token.All(char.IsLetter);
}
