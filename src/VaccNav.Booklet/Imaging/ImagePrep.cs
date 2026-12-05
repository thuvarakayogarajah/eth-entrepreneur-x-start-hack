using SkiaSharp;

namespace VaccNav.Booklet.Imaging;

/// <summary>A page cut from a photo. Side: "left", "right" or "single".</summary>
public sealed record PageImage(int Photo, string Side, SKBitmap Image) : IDisposable
{
    public void Dispose() => Image.Dispose();
}

/// <summary>Image preparation before reading (SkiaSharp). Everything stays in memory; nothing is written to disk.</summary>
public static class ImagePrep
{
    private static readonly SKSamplingOptions Sampling = new(SKCubicResampler.Mitchell);

    /// <summary>
    /// Formats a booklet may arrive in that SkiaSharp cannot decode: PDF and HEIC/HEIF (iPhone photos). The web app
    /// turns them into JPEG pages in the browser; a direct API call with one gets a clear "unsupported_format" instead
    /// of "not an image". Null when the bytes are not one of these.
    /// </summary>
    private static readonly HashSet<string> HeifBrands = ["heic", "heix", "heim", "heis", "hevc", "hevx", "mif1", "msf1", "heif"];

    public static string? UnsupportedFormat(ReadOnlySpan<byte> head)
    {
        if (head.StartsWith("%PDF-"u8)) return "pdf";
        // ISO base media file: [size]["ftyp"][major brand]...
        if (head.Length >= 12 && head[4..8].SequenceEqual("ftyp"u8) && HeifBrands.Contains(System.Text.Encoding.ASCII.GetString(head[8..12])))
            return "heic";
        return null;
    }

    /// <summary>Loads a photo, fixes EXIF rotation, scales to <paramref name="targetWidth"/> and lifts contrast a little.</summary>
    public static SKBitmap Prepare(Stream photo, int targetWidth = 2000, float contrast = 1.15f)
    {
        using var data = SKData.Create(photo) ?? throw new InvalidDataException("Empty image.");
        using var codec = SKCodec.Create(data) ?? throw new InvalidDataException("Not an image.");
        var info = new SKImageInfo(codec.Info.Width, codec.Info.Height, SKColorType.Rgba8888, SKAlphaType.Premul);
        using var decoded = new SKBitmap(info);
        var status = codec.GetPixels(info, decoded.GetPixels());
        if (status is not (SKCodecResult.Success or SKCodecResult.IncompleteInput))
            throw new InvalidDataException($"Image could not be decoded ({status}).");

        using var oriented = Orient(decoded, codec.EncodedOrigin);
        var scale = Math.Abs(oriented.Width - targetWidth) > targetWidth / 20 ? targetWidth / (double)oriented.Width : 1.0;
        var w = (int)Math.Round(oriented.Width * scale);
        var h = (int)Math.Round(oriented.Height * scale);

        var result = new SKBitmap(new SKImageInfo(w, h, SKColorType.Rgba8888, SKAlphaType.Premul));
        using var canvas = new SKCanvas(result);
        using var paint = new SKPaint();
        if (Math.Abs(contrast - 1f) > 0.001f)
        {
            var t = 0.5f * (1f - contrast); // colour values are 0..1 in Skia's colour matrix translate column
            paint.ColorFilter = SKColorFilter.CreateColorMatrix(
            [
                contrast, 0, 0, 0, t,
                0, contrast, 0, 0, t,
                0, 0, contrast, 0, t,
                0, 0, 0, 1, 0,
            ]);
        }
        using var image = SKImage.FromBitmap(oriented);
        canvas.DrawImage(image, new SKRect(0, 0, w, h), Sampling, paint);
        return result;
    }

    private static SKBitmap Orient(SKBitmap src, SKEncodedOrigin origin)
    {
        if (origin is SKEncodedOrigin.TopLeft or SKEncodedOrigin.Default) return src.Copy();
        var swap = origin is SKEncodedOrigin.LeftTop or SKEncodedOrigin.RightTop or SKEncodedOrigin.RightBottom or SKEncodedOrigin.LeftBottom;
        var dst = new SKBitmap(new SKImageInfo(swap ? src.Height : src.Width, swap ? src.Width : src.Height, src.ColorType, src.AlphaType));
        using var canvas = new SKCanvas(dst);
        float w = src.Width, h = src.Height;
        switch (origin)
        {
            case SKEncodedOrigin.TopRight: canvas.Scale(-1, 1, w / 2, 0); break;
            case SKEncodedOrigin.BottomRight: canvas.RotateDegrees(180, w / 2, h / 2); break;
            case SKEncodedOrigin.BottomLeft: canvas.Scale(1, -1, 0, h / 2); break;
            case SKEncodedOrigin.LeftTop: canvas.Translate(h, 0); canvas.RotateDegrees(90); canvas.Scale(1, -1, 0, h / 2); break;
            case SKEncodedOrigin.RightTop: canvas.Translate(h, 0); canvas.RotateDegrees(90); break;
            case SKEncodedOrigin.RightBottom: canvas.Translate(h, 0); canvas.RotateDegrees(90); canvas.Scale(-1, 1, w / 2, 0); break;
            case SKEncodedOrigin.LeftBottom: canvas.Translate(0, w); canvas.RotateDegrees(270); break;
        }
        using var image = SKImage.FromBitmap(src);
        canvas.DrawImage(image, 0, 0, Sampling);
        return dst;
    }

    /// <summary>
    /// Splits a double-page photo at the fold into left and right page. The fold is the darkest vertical band
    /// between 35 % and 65 % of the width. A portrait photo or a photo without a clear fold stays one page.
    /// </summary>
    public static IReadOnlyList<PageImage> SplitSpread(SKBitmap spread, int photo, double overlap = 0.015)
    {
        var fold = FindFold(spread);
        if (fold is null) return [new PageImage(photo, "single", spread.Copy())];

        var pad = (int)(spread.Width * overlap);
        var x = fold.Value;
        var left = Crop(spread, new SKRectI(0, 0, Math.Min(spread.Width, x + pad), spread.Height));
        var right = Crop(spread, new SKRectI(Math.Max(0, x - pad), 0, spread.Width, spread.Height));
        return [new PageImage(photo, "left", left), new PageImage(photo, "right", right)];
    }

    /// <summary>Column of the fold in image pixels, or null.</summary>
    public static int? FindFold(SKBitmap image)
    {
        if (image.Width < image.Height * 1.1) return null; // portrait: single page

        const int probeWidth = 400;
        var probeHeight = Math.Max(1, (int)(image.Height * (probeWidth / (double)image.Width)));
        using var small = Resize(image, probeWidth, probeHeight);
        var y0 = (int)(probeHeight * 0.15);
        var y1 = (int)(probeHeight * 0.85);
        var columns = new double[probeWidth];
        for (var y = y0; y < y1; y++)
            for (var x = 0; x < probeWidth; x++)
            {
                var p = small.GetPixel(x, y);
                columns[x] += 0.299 * p.Red + 0.587 * p.Green + 0.114 * p.Blue;
            }
        for (var x = 0; x < probeWidth; x++) columns[x] /= Math.Max(1, y1 - y0);

        // Smooth with a moving average so text columns do not look like a fold.
        const int window = 7;
        var smooth = new double[probeWidth];
        for (var x = 0; x < probeWidth; x++)
        {
            var from = Math.Max(0, x - window / 2);
            var to = Math.Min(probeWidth - 1, x + window / 2);
            double sum = 0;
            for (var k = from; k <= to; k++) sum += columns[k];
            smooth[x] = sum / (to - from + 1);
        }

        var lo = (int)(probeWidth * 0.35);
        var hi = (int)(probeWidth * 0.65);
        var minX = lo;
        for (var x = lo; x <= hi; x++) if (smooth[x] < smooth[minX]) minX = x;

        // The fold must be clearly darker than the page around it (median of the middle band).
        var band = smooth[(int)(probeWidth * 0.2)..(int)(probeWidth * 0.8)].Order().ToArray();
        var median = band[band.Length / 2];
        if (median - smooth[minX] < 8) return null;

        return (int)Math.Round(minX * (double)image.Width / probeWidth);
    }

    /// <summary>
    /// Brings a model's bbox to fractions of the image. Qwen3-VL gives coordinates on a 0–1000 scale (its native grounding
    /// format) whatever the prompt asks; fractions (all values ≤ 1) are kept. Anything else (negative, beyond 1000) is
    /// rejected rather than guessed.
    /// </summary>
    public static double[]? NormalizeBbox(double[]? bbox)
    {
        if (bbox is not { Length: 4 } || bbox.Any(v => double.IsNaN(v) || double.IsInfinity(v) || v < 0)) return null;
        var max = bbox.Max();
        if (max <= 1) return bbox;
        if (max <= 1010) return bbox.Select(v => Math.Min(v / 1000, 1)).ToArray(); // a little over 1000 happens at the edge
        return null;
    }

    /// <summary>A box (fractions) grown by <paramref name="rows"/> times its own height above and below, kept on the page.</summary>
    public static double[] Widen(double[] box, double rows)
    {
        var h = (box[3] - box[1]) * rows;
        return [box[0], Math.Max(0, box[1] - h), box[2], Math.Min(1, box[3] + h)];
    }

    /// <summary>Cuts one row out of a page (bbox as fractions or on a 0–1000 scale), with padding, scaled up for a second reading.</summary>
    public static SKBitmap? CropRow(SKBitmap page, double[]? bbox, double padding = 0.012, int maxWidth = 1600)
    {
        bbox = NormalizeBbox(bbox);
        if (bbox is null) return null;
        if (Math.Abs(bbox[2] - bbox[0]) < 0.02 || Math.Abs(bbox[3] - bbox[1]) < 0.005) return null; // degenerate box
        var x0 = Math.Clamp(Math.Min(bbox[0], bbox[2]) - padding, 0, 1);
        var y0 = Math.Clamp(Math.Min(bbox[1], bbox[3]) - padding, 0, 1);
        var x1 = Math.Clamp(Math.Max(bbox[0], bbox[2]) + padding, 0, 1);
        var y1 = Math.Clamp(Math.Max(bbox[1], bbox[3]) + padding, 0, 1);
        var rect = new SKRectI(
            (int)(x0 * page.Width), (int)(y0 * page.Height),
            (int)Math.Ceiling(x1 * page.Width), (int)Math.Ceiling(y1 * page.Height));
        if (rect.Width < 16 || rect.Height < 8) return null;

        using var cut = Crop(page, rect);
        var scale = Math.Min(2.0, maxWidth / (double)rect.Width);
        return scale > 1.05 ? Resize(cut, (int)(rect.Width * scale), (int)(rect.Height * scale)) : cut.Copy();
    }

    /// <summary>Scales an image down so its longer side is at most <paramref name="maxSide"/>.</summary>
    public static SKBitmap Fit(SKBitmap image, int maxSide)
    {
        var longer = Math.Max(image.Width, image.Height);
        if (longer <= maxSide) return image.Copy();
        var scale = maxSide / (double)longer;
        return Resize(image, (int)(image.Width * scale), (int)(image.Height * scale));
    }

    public static byte[] ToJpeg(SKBitmap image, int quality = 88)
    {
        using var img = SKImage.FromBitmap(image);
        using var data = img.Encode(SKEncodedImageFormat.Jpeg, quality);
        return data.ToArray();
    }

    public static string ToDataUrl(SKBitmap image, int quality = 75) =>
        "data:image/jpeg;base64," + Convert.ToBase64String(ToJpeg(image, quality));

    private static SKBitmap Resize(SKBitmap src, int w, int h) =>
        src.Resize(new SKImageInfo(Math.Max(1, w), Math.Max(1, h), src.ColorType, src.AlphaType), Sampling)
        ?? throw new InvalidOperationException("Resize failed.");

    private static SKBitmap Crop(SKBitmap src, SKRectI rect)
    {
        var dst = new SKBitmap(new SKImageInfo(rect.Width, rect.Height, src.ColorType, src.AlphaType));
        using var canvas = new SKCanvas(dst);
        using var image = SKImage.FromBitmap(src);
        canvas.DrawImage(image, rect, new SKRect(0, 0, rect.Width, rect.Height), Sampling);
        return dst;
    }
}
