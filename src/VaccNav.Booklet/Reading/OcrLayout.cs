using System.Text.RegularExpressions;
using VaccNav.Booklet.Normalize;

namespace VaccNav.Booklet.Reading;

/// <summary>One line of text found by the text reader (OCR), in pixels of the page image. Confidence 0–1 (lowest character).</summary>
public sealed record OcrBlock(string Text, double X0, double Y0, double X1, double Y1, double Confidence)
{
    public double CenterY => (Y0 + Y1) / 2;
    public double Height => Y1 - Y0;
}

/// <summary>The text reader found dates on a page but no vaccination table it can follow: the page is reported unreadable.</summary>
public sealed class OcrLayoutException(string message) : Exception(message);

/// <summary>
/// Turns the text lines of one booklet page into the same transcript the vision model gives, by fixed rules:
/// the column headers ("Datum", "Impfstoff / Handelsname", "Stempel und Unterschrift" and their French and Italian forms)
/// give the columns; each date in the date column starts a row; product lines are given to the nearest date within
/// <see cref="MaxRowDistance"/> row heights. Nothing is guessed: product lines with no date near them form a row of their
/// own (date missing), a page with dates but no table header it can find is unreadable, and dropped text is only what
/// is never an entry (stamps, signatures, barcodes, text spanning the date and product columns such as a footer).
/// </summary>
public static partial class OcrLayout
{
    /// <summary>Product lines farther than this (in row heights) from every date belong to no dated row.</summary>
    public const double MaxRowDistance = 0.6;
    /// <summary>A row is "partly illegible" when the reader's confidence in one of its characters is below this.</summary>
    public const double LowConfidence = 0.35;

    public static PageTranscript ToTranscript(IReadOnlyList<OcrBlock> input, int width, int height)
    {
        var blocks = input.Where(b => !string.IsNullOrWhiteSpace(b.Text))
            .Select(b => b with { Text = b.Text.Trim() })
            .OrderBy(b => b.Y0).ThenBy(b => b.X0)
            .ToList();
        if (blocks.Count == 0) return new PageTranscript(null, null, []);

        var birthLabel = blocks.FirstOrDefault(b => IsBirthdateLabel(Fold(b.Text)));
        var birth = birthLabel is null ? null : BirthdateBeside(blocks, birthLabel);

        var dateHeader = blocks.FirstOrDefault(b => IsDateHeader(Fold(b.Text)));
        var productHeader = blocks.FirstOrDefault(b => IsProductHeader(Fold(b.Text)));
        var stampHeader = blocks.FirstOrDefault(b => IsStampHeader(Fold(b.Text)));

        if (dateHeader is null || productHeader is null)
        {
            // No table. Fine for the personal-data page or an empty page; not if there are dates we cannot place.
            if (blocks.Any(b => b != birth && IsDateLike(b.Text)))
                throw new OcrLayoutException("Dates found but no vaccination table header.");
            return new PageTranscript(blocks[0].Text, birth?.Text, []);
        }

        var headerTop = new[] { dateHeader, productHeader, stampHeader }.OfType<OcrBlock>().Min(b => b.Y0);
        var headerBottom = new[] { dateHeader, productHeader, stampHeader }.OfType<OcrBlock>().Max(b => b.Y1);
        var title = blocks.FirstOrDefault(b => b.Y1 <= headerTop && b.Text.Any(char.IsLetter))?.Text;

        var margin = 0.03 * width;
        var productX = productHeader.X0 - margin;
        var stampX = stampHeader is null ? double.MaxValue : stampHeader.X0 - margin;
        var tooWide = productHeader.X0 + 0.1 * width;

        var dateColumn = new List<OcrBlock>();
        var productColumn = new List<OcrBlock>();
        foreach (var b in blocks.Where(b => b.CenterY > headerBottom))
        {
            if (b.X0 >= stampX) continue;                         // stamp, signature, address
            if (b.X0 >= productX)
            {
                if (!IsBarcode(b.Text)) productColumn.Add(b);
                continue;
            }
            if (b.X1 > tooWide) continue;                         // spans date and product column: footer, not a cell
            dateColumn.Add(b);
        }

        var anchors = dateColumn.Where(b => IsDateLike(b.Text)).ToList();
        var pitch = RowPitch(anchors, height);
        var rows = anchors.Select(a => new RowParts(a)).ToList();
        var orphans = new List<OcrBlock>();
        foreach (var b in productColumn.Concat(dateColumn.Where(b => !anchors.Contains(b))))
        {
            var nearest = rows.MinBy(r => Math.Abs(r.Date!.CenterY - b.CenterY));
            if (nearest is not null && Math.Abs(nearest.Date!.CenterY - b.CenterY) <= MaxRowDistance * pitch)
                nearest.Add(b, productColumn.Contains(b));
            else
                orphans.Add(b);
        }

        // Lines near no date: rows of their own, split where the gap is larger than half a row. Never merged into a
        // dated row, where they would add their vaccine to another entry.
        RowParts? current = null;
        foreach (var b in orphans.OrderBy(b => b.CenterY))
        {
            if (current is null || b.CenterY - current.Bottom > pitch / 2)
                rows.Add(current = new RowParts(null));
            current.Add(b, productColumn.Contains(b));
        }

        var transcripts = rows
            .Where(r => r.Date is not null || r.Product.Count > 0)
            .OrderBy(r => r.Top)
            .Select((r, i) => r.ToTranscript(i + 1, width, height))
            .ToList();
        return new PageTranscript(title, birth?.Text, transcripts);
    }

    private sealed class RowParts(OcrBlock? date)
    {
        public OcrBlock? Date { get; } = date;
        public List<OcrBlock> Product { get; } = [];
        public List<OcrBlock> Notes { get; } = [];
        private IEnumerable<OcrBlock> All => (Date is null ? [] : new[] { Date }).Concat(Product).Concat(Notes);
        public double Top => All.Min(b => b.Y0);
        public double Bottom => All.Max(b => b.CenterY);

        public void Add(OcrBlock b, bool product) => (product ? Product : Notes).Add(b);

        public RowTranscript ToTranscript(int number, int width, int height)
        {
            var lines = Product.OrderBy(b => b.Y0).ThenBy(b => b.X0).Select(b => b.Text).ToList();
            string? lot = null, exp = null;
            var rest = new List<string>();
            foreach (var line in lines)
            {
                var m = LabelFieldRegex().Match(Fold(line));
                if (!m.Success) { rest.Add(line); continue; }
                var value = line[Math.Min(line.Length, m.Length)..].Trim(' ', ':', '.', '-');
                if (m.Groups["exp"].Success) exp ??= value; else lot ??= value;
            }

            // A lot or expiry line means a printed sticker: first other line = brand, the rest = subtitle.
            LabelTranscript? label = null;
            string? productRaw = null;
            if ((lot ?? exp) is not null && rest.Count > 0)
                label = new LabelTranscript(rest[0], rest.Count > 1 ? string.Join(' ', rest.Skip(1)) : null, lot, exp);
            else if (rest.Count > 0)
                productRaw = string.Join(' ', rest);

            var notes = Notes.Count == 0 ? null : string.Join(' ', Notes.OrderBy(b => b.Y0).Select(b => b.Text));
            var all = All.ToList();
            var legibility = all.Min(b => b.Confidence) < LowConfidence ? Legibility.Partial : Legibility.Clear;
            double[] bbox = [all.Min(b => b.X0) / width, all.Min(b => b.Y0) / height, all.Max(b => b.X1) / width, all.Max(b => b.Y1) / height];
            return new RowTranscript(number, bbox, Date?.Text, productRaw, label, notes, legibility);
        }
    }

    /// <summary>
    /// Row height: the median distance between dates, at most a typical booklet row (8 % of the page). Capped because
    /// rows without a date make the gaps larger, and a too large row would pull an undated product into the entry next
    /// to it. Too small is the safe side: a line then becomes a row of its own with "date missing".
    /// </summary>
    private static double RowPitch(List<OcrBlock> anchors, int height)
    {
        var typical = 0.08 * height;
        var gaps = anchors.Select(a => a.CenterY).Order().Zip(anchors.Select(a => a.CenterY).Order().Skip(1), (a, b) => b - a)
            .Where(g => g > 0).Order().ToList();
        return gaps.Count == 0 ? typical : Math.Min(gaps[gaps.Count / 2], typical);
    }

    private static OcrBlock? BirthdateBeside(List<OcrBlock> blocks, OcrBlock label) =>
        blocks.Where(b => b != label && b.X0 > label.X0 && IsDateLike(b.Text) && Math.Abs(b.CenterY - label.CenterY) < 1.5 * label.Height)
            .MinBy(b => Math.Abs(b.CenterY - label.CenterY));

    /// <summary>Mostly digits and date separators, at least three digits ("12.4.99", "1968", "?.06.2013").</summary>
    internal static bool IsDateLike(string text)
    {
        var digits = text.Count(char.IsDigit);
        var separators = text.Count(c => c is '.' or '/' or '-' or ':' or ',' or ' ' or '?');
        return digits >= 3 && digits + separators >= 0.6 * text.Length;
    }

    /// <summary>The number printed under a barcode: 8+ digits and almost nothing else.</summary>
    internal static bool IsBarcode(string text)
    {
        var digits = text.Count(char.IsDigit);
        return digits >= 8 && digits >= 0.8 * text.Count(c => !char.IsWhiteSpace(c));
    }

    private static string Fold(string s) => TextNorm.Fold(s).Trim();

    private static bool IsDateHeader(string f) => f.TrimEnd('.', ':') is "datum" or "date" or "data";
    private static bool IsProductHeader(string f) =>
        f.StartsWith("impfsto") || f.StartsWith("vaccin") || f.Contains("handelsname") || f.Contains("nom commercial") || f.Contains("nome commerciale");
    private static bool IsStampHeader(string f) =>
        f.Contains("stempel") || f.Contains("unterschrift") || f.Contains("timbre") || f.Contains("signature") || f.Contains("timbro") || f.Contains("firma");
    private static bool IsBirthdateLabel(string f) =>
        f.Contains("geburtsdatum") || f.Contains("naissance") || f.Contains("nascita") || f.Contains("birth");

    /// <summary>A sticker line: "Lot: …", "Ch.-B. …", "Charge …", "EXP: …", "Verw. bis …", "Scad. …".</summary>
    [GeneratedRegex(@"^\s*(?:(?<lot>lot|ch[\s.\-]*b\b[.:]?|charge)|(?<exp>exp|verw[a-z.]*(?:\s*bis)?|utilisable(?:\s*jusqu'?au)?|scad[a-z.]*))\s*[:.]?")]
    private static partial Regex LabelFieldRegex();
}
