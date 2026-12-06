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
    /// <summary>Close to one known spelling (handwriting/OCR slip): mapped, flagged, the written text shown.</summary>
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
/// Words no exact spelling took are tried as misreadings (known letter confusions cost little, see TextNorm.ConfusableSimilarity),
/// only if one antigen set is clearly closest; failing that, the closest name is guessed (see Guess). Such a match is Fuzzy:
/// mapped and flagged, the pharmacist sees what was read.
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
        "dose", "dosis", "dosi", "lot", "pur", "erw", "erwachsen", "imp", "inj", "injektion", "injection", "iniezione", "ch", "chb", "charge", "ml", "hochdosis", "high", "haute",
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

    public static ProductCatalog Load(string csvPath) => Parse(File.ReadAllText(csvPath), csvPath);

    /// <summary>The table from its text (the browser module has it embedded; there is no file system there).</summary>
    public static ProductCatalog Parse(string csv, string source = "products.csv")
    {
        var rows = new List<(string, IReadOnlyList<string>)>();
        var header = true;
        foreach (var raw in csv.Split('\n'))
        {
            var line = raw.TrimEnd('\r');
            if (line.Length == 0 || line.StartsWith('#')) continue;
            if (header) { header = false; continue; }
            var cols = line.Split(';');
            if (cols.Length < 2) throw new InvalidDataException($"Bad line in {source}: {line}");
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

        // Words no exact spelling took ("Poto" next to "DiTePer"): try them as misreadings of a known spelling.
        var fuzzy = new List<Entry>();
        while (FuzzyBest(tokens, used) is { } hit)
        {
            fuzzy.Add(hit.Entry);
            for (var k = hit.Start; k < hit.Start + hit.Length; k++) used[k] = true;
        }
        matched.AddRange(fuzzy);
        if (matched.Count == 0)
            return Guess(tokens) is { } guess
                ? new ProductMatch(MatchKind.Fuzzy, guess.Antigens, [guess.Spelling], guess.Spelling)
                : ProductMatch.NoMatch;

        var leftovers = tokens.Where((t, i) => !used[i] && IsWordLike(t) && !Noise.Contains(t)).ToList();
        var antigens = matched.SelectMany(e => e.Antigens).Distinct().Order(StringComparer.Ordinal).ToArray();
        // Display name: the longest spelling, as the table writes it.
        var product = matched.OrderByDescending(e => e.Compact.Length).First().Spelling;
        // Unknown words left over: Partial (they could be another product). Else a misreading used: Fuzzy (confirm).
        var kind = leftovers.Count > 0 ? MatchKind.Partial : fuzzy.Count > 0 ? MatchKind.Fuzzy : MatchKind.Exact;
        return new ProductMatch(kind, antigens, matched.Select(e => e.Spelling).ToArray(), product);
    }

    /// <summary>
    /// The best misreading among the words not used yet: contiguous groups of up to <see cref="MaxNgram"/> name-like
    /// words (3+ letters, no digits, not noise), compared with every spelling by <see cref="TextNorm.ConfusableSimilarity"/>
    /// (a known letter confusion such as rn/m or D/S costs little, any other edit a full step). A group covering more
    /// words wins over a closer match on fewer words ("STPa-dPV" is DTPa-IPV, not DTPa). Null when nothing reaches
    /// <see cref="FuzzyThreshold"/> or a different antigen set comes within <see cref="FuzzyMargin"/>: not sure, no match.
    /// Short words pass only with letter confusions (one full edit in three or four letters is below the threshold).
    /// </summary>
    private (Entry Entry, int Start, int Length)? FuzzyBest(List<string> tokens, bool[] used)
    {
        var scored = new List<(Entry Entry, int Start, int Length, double Score)>();
        for (var n = 1; n <= Math.Min(MaxNgram, tokens.Count); n++)
            for (var i = 0; i + n <= tokens.Count; i++)
            {
                if (Enumerable.Range(i, n).Any(k => used[k] || !IsWordLike(tokens[k]) || Noise.Contains(tokens[k]))) continue;
                var candidate = string.Concat(tokens.Skip(i).Take(n));
                foreach (var e in _entries)
                {
                    if (e.Compact.Length < 3) continue;
                    var score = TextNorm.ConfusableSimilarity(candidate, e.Compact);
                    if (score >= FuzzyThreshold) scored.Add((e, i, n, score));
                }
            }
        if (scored.Count == 0) return null;

        var best = scored.OrderByDescending(x => x.Length).ThenByDescending(x => x.Score).First();
        // A rival is another reading of the same words; a different word is not ambiguity (it is matched in the next round).
        var rival = scored
            .Where(x => x.Start == best.Start && x.Length == best.Length && !x.Entry.Antigens.SequenceEqual(best.Entry.Antigens))
            .OrderByDescending(x => x.Score)
            .FirstOrDefault();
        if (rival.Entry is not null && best.Score - rival.Score < FuzzyMargin) return null;
        return (best.Entry, best.Start, best.Length);
    }

    public const double SuggestThreshold = 0.6;
    private const int MinPrefix = 4;
    private const int MaxSuggestions = 3;

    /// <summary>How far the closest vaccine must be ahead of any other for its name to be taken without asking.</summary>
    public const double GuessMargin = 0.15;

    /// <summary>
    /// Nothing recognised, but the written name is close to one vaccine: the reader is usually right about names, so the
    /// closest spelling is taken (as <see cref="MatchKind.Fuzzy"/>, flagged and shown with the written text) when it is a
    /// cut-off start of the written word ("Dukor..") or similar enough (70 %, 80 % for words of up to 5 letters), and every
    /// other antigen set scores at least <see cref="GuessMargin"/> less. Otherwise the pharmacist is asked (suggestions).
    /// </summary>
    private Entry? Guess(List<string> tokens)
    {
        var words = tokens.Where(t => t.Length >= MinPrefix && t.All(char.IsLetter) && !Noise.Contains(t)).ToList();
        if (words.Count == 0) return null;
        var bySet = _entries
            .Where(e => e.Compact.Length >= MinPrefix)
            .Select(e => (Entry: e, Score: words.Select(w => NameScore(w, e.Compact)).Max()))
            .OrderByDescending(x => x.Score).ThenBy(x => x.Entry.Compact.Length)
            .DistinctBy(x => string.Join(' ', x.Entry.Antigens))
            .Take(2).ToList();
        if (bySet.Count == 0 || !CloseEnough(words, bySet[0].Entry.Compact)) return null;
        if (bySet.Count > 1 && bySet[0].Score - bySet[1].Score < GuessMargin) return null;
        return bySet[0].Entry;

        // A cut-off name always; a misspelt one at 70 % similarity, a short word (up to 5 letters) at 80 %: one wrong
        // letter in four ("Pxto") is too little to go on.
        static bool CloseEnough(List<string> words, string compact) => words.Any(w =>
            NameScore(w, compact) is var s && (s >= 1 || s >= (w.Length <= 5 ? GuessShortWord : GuessLongWord)));
    }

    private const double GuessShortWord = 0.8;
    private const double GuessLongWord = 0.7;

    /// <summary>A word that is the start of a spelling scores 1, otherwise the similarity with known letter confusions.</summary>
    private static double NameScore(string word, string compact) =>
        compact.Length > word.Length && compact.StartsWith(word, StringComparison.Ordinal) ? 1 : TextNorm.ConfusableSimilarity(word, compact);

    /// <summary>
    /// For text that <see cref="Match"/> does not recognise (really unsure: no close name, or two vaccines equally close): up to three spellings it might mean, one per antigen set, best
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
            .Select(e => (Entry: e, Score: words.Select(w => NameScore(w, e.Compact)).Max()))
            .Where(x => x.Score >= SuggestThreshold)
            // Best first; on a tie the shorter spelling (closer to what is written), then table order.
            .OrderByDescending(x => x.Score).ThenBy(x => x.Entry.Compact.Length)
            .DistinctBy(x => string.Join(' ', x.Entry.Antigens))
            .Take(MaxSuggestions)
            .Select(x => new ProductSuggestion(x.Entry.Spelling, x.Entry.Antigens))
            .ToList();
    }

    /// <summary>One choice per antigen set (first spelling in the table), for "Change vaccine" in the review screen.</summary>
    public IReadOnlyList<ProductSuggestion> Choices() =>
        _entries.DistinctBy(e => string.Join(' ', e.Antigens)).Select(e => new ProductSuggestion(e.Spelling, e.Antigens)).ToList();

    /// <summary>A token that could be (part of) a name: 3+ letters, no digits (lot numbers, doses and dates are not names).</summary>
    private static bool IsWordLike(string token) => token.Length >= 3 && token.All(char.IsLetter);
}
