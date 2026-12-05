using System.Globalization;
using System.Text;

namespace VaccNav.Booklet.Normalize;

internal static class TextNorm
{
    /// <summary>Lower case, accents removed, ® ™ removed. Keeps letters, digits and separators.</summary>
    public static string Fold(string s)
    {
        var decomposed = s.Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(decomposed.Length);
        foreach (var c in decomposed)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark) continue;
            if (c is '®' or '™' or '©') continue;
            sb.Append(char.ToLowerInvariant(c));
        }
        return sb.ToString().Normalize(NormalizationForm.FormC);
    }

    /// <summary>Folded tokens: runs of letters/digits; every other character separates.</summary>
    public static List<string> Tokens(string s)
    {
        var folded = Fold(s);
        var tokens = new List<string>();
        var sb = new StringBuilder();
        foreach (var c in folded)
        {
            if (char.IsLetterOrDigit(c)) sb.Append(c);
            else if (sb.Length > 0) { tokens.Add(sb.ToString()); sb.Clear(); }
        }
        if (sb.Length > 0) tokens.Add(sb.ToString());
        return tokens;
    }

    /// <summary>Compact key: folded letters and digits only ("DiTe Per" -> "diteper").</summary>
    public static string Compact(string s) => string.Concat(Tokens(s));

    /// <summary>
    /// Letters that handwriting and reading models mix up (case already folded), each pair costing
    /// <see cref="ConfusionCost"/> instead of a full edit. Single letters: d/b/s (a handwritten capital D), l/i/t/1,
    /// o/0/a, e/c, u/v, n/u. Letter groups: rn↔m ("Comimaty"), cl↔d, vv↔w, ri↔n, li↔t ("Poto" for "Polio"; both seen on
    /// B1 with qwen3-vl:4b-instruct). A match found this way is only ever a suggestion for the pharmacist to confirm.
    /// </summary>
    private static readonly (string A, string B)[] Confusions =
    [
        ("d", "b"), ("d", "s"), ("b", "s"), ("l", "i"), ("l", "t"), ("i", "t"), ("l", "1"), ("i", "1"),
        ("o", "0"), ("o", "a"), ("e", "c"), ("u", "v"), ("n", "u"),
        ("rn", "m"), ("cl", "d"), ("vv", "w"), ("ri", "n"), ("li", "t"),
    ];

    public const double ConfusionCost = 0.3;

    private static bool Confusable(string a, string b) =>
        Confusions.Any(c => (c.A == a && c.B == b) || (c.A == b && c.B == a));

    /// <summary>
    /// Like <see cref="Similarity"/>, but a known confusion (see <see cref="Confusions"/>) costs
    /// <see cref="ConfusionCost"/> instead of 1, including two letters read as one and back ("rn" ↔ "m").
    /// </summary>
    public static double ConfusableSimilarity(string a, string b)
    {
        if (a.Length == 0 && b.Length == 0) return 1;
        var d = new double[a.Length + 1, b.Length + 1];
        for (var i = 0; i <= a.Length; i++) d[i, 0] = i;
        for (var j = 0; j <= b.Length; j++) d[0, j] = j;
        for (var i = 1; i <= a.Length; i++)
            for (var j = 1; j <= b.Length; j++)
            {
                var sub = a[i - 1] == b[j - 1] ? 0 : Confusable(a[(i - 1)..i], b[(j - 1)..j]) ? ConfusionCost : 1;
                var best = Math.Min(Math.Min(d[i - 1, j] + 1, d[i, j - 1] + 1), d[i - 1, j - 1] + sub);
                // Two letters on one side read as one on the other (and the reverse).
                if (i >= 2 && Confusable(a[(i - 2)..i], b[(j - 1)..j])) best = Math.Min(best, d[i - 2, j - 1] + ConfusionCost);
                if (j >= 2 && Confusable(a[(i - 1)..i], b[(j - 2)..j])) best = Math.Min(best, d[i - 1, j - 2] + ConfusionCost);
                d[i, j] = best;
            }
        return 1.0 - d[a.Length, b.Length] / Math.Max(a.Length, b.Length);
    }

    /// <summary>Normalised Levenshtein similarity in [0, 1].</summary>
    public static double Similarity(string a, string b)
    {
        if (a.Length == 0 && b.Length == 0) return 1;
        var prev = new int[b.Length + 1];
        var cur = new int[b.Length + 1];
        for (var j = 0; j <= b.Length; j++) prev[j] = j;
        for (var i = 1; i <= a.Length; i++)
        {
            cur[0] = i;
            for (var j = 1; j <= b.Length; j++)
            {
                var cost = a[i - 1] == b[j - 1] ? 0 : 1;
                cur[j] = Math.Min(Math.Min(cur[j - 1] + 1, prev[j] + 1), prev[j - 1] + cost);
            }
            (prev, cur) = (cur, prev);
        }
        return 1.0 - (double)prev[b.Length] / Math.Max(a.Length, b.Length);
    }
}
