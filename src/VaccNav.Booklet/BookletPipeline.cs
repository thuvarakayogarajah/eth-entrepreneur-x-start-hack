using System.Diagnostics;
using VaccNav.Booklet.Analysis;
using VaccNav.Booklet.Imaging;
using VaccNav.Booklet.Normalize;
using VaccNav.Booklet.Reading;

namespace VaccNav.Booklet;

/// <summary>
/// Photos in, <see cref="BookletResult"/> out. Stateless: images live only in memory for the duration of the call.
/// 1) prepare and split pages, 2) read each page, 3) read uncertain rows again from an enlarged crop (parallel),
/// 4) fixed-logic analysis (normalise, consensus, plausibility, impact).
/// </summary>
public sealed class BookletPipeline(
    BookletReaders readers, BookletAnalyzer analyzer, ProductCatalog catalog, BookletOptions options, TimeProvider time)
{
    public DateOnly Today => options.Today ?? DateOnly.FromDateTime(time.GetLocalNow().Date);

    public async Task<BookletResult> ReadAsync(IReadOnlyList<Stream> photos, CancellationToken ct)
    {
        var watch = Stopwatch.StartNew();
        var pages = new List<PageImage>();
        try
        {
            for (var i = 0; i < photos.Count; i++)
            {
                using var prepared = ImagePrep.Prepare(photos[i], options.TargetWidth);
                pages.AddRange(ImagePrep.SplitSpread(prepared, i + 1));
            }

            // One time limit for the whole booklet (R7.5); `ct` is the caller (request aborted: stop everything).
            using var deadline = CancellationTokenSource.CreateLinkedTokenSource(ct);
            deadline.CancelAfter(TimeSpan.FromSeconds(options.DeadlineSeconds));
            var reads = await Task.WhenAll(pages.Select((p, i) => ReadPageAsync(i + 1, p, deadline.Token, ct)));
            ct.ThrowIfCancellationRequested();

            var secondPass = options.SecondPass;
            var model = readers.Secondary is { } s && secondPass && s.Model != readers.Primary.Model
                ? $"{readers.Primary.Model} + {s.Model}"
                : readers.Primary.Model;
            return analyzer.Analyze(reads, Today, secondPass, model, watch.ElapsedMilliseconds);
        }
        finally
        {
            foreach (var p in pages) p.Dispose();
        }
    }

    /// <summary>
    /// Reads one page. A page the model cannot read, or does not finish in time, is reported as such and does not stop
    /// the other pages (R9.5). Only an unreachable model server fails the whole booklet (nothing could be read).
    /// </summary>
    private async Task<PageRead> ReadPageAsync(int number, PageImage page, CancellationToken deadline, CancellationToken ct)
    {
        byte[] jpeg;
        using (var fitted = ImagePrep.Fit(page.Image, options.PageMaxSide)) jpeg = ImagePrep.ToJpeg(fitted);
        PageTranscript transcript;
        try
        {
            transcript = await readers.Primary.ReadPageAsync(jpeg, deadline);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            return PageRead.NotRead(number, page.Photo, page.Side, PageStatus.TimedOut);
        }
        catch (Exception e) when (!ct.IsCancellationRequested && !Unreachable(e))
        {
            return PageRead.NotRead(number, page.Photo, page.Side, PageStatus.Unreadable);
        }

        var rows = await Task.WhenAll(transcript.Rows
            .Where(r => !r.IsEmpty)
            .Select(r => ReadRowAsync(page, r, deadline, ct)));
        return new PageRead(number, page.Photo, page.Side, transcript, rows);
    }

    private async Task<RowRead> ReadRowAsync(PageImage page, RowTranscript first, CancellationToken deadline, CancellationToken ct)
    {
        using var crop = ImagePrep.CropRow(page.Image, first.Bbox);
        if (crop is null) return new RowRead(first, null, null);

        string dataUrl;
        using (var small = ImagePrep.Fit(crop, 900)) dataUrl = ImagePrep.ToDataUrl(small);
        if (!options.SecondPass) return new RowRead(first, null, dataUrl);
        if (options.SecondPassOnlyUncertain && RowInterpreter.TrustedAfterOneReading(first, catalog, Today))
            return new RowRead(first, null, dataUrl);

        var reader = readers.Secondary ?? readers.Primary;
        try
        {
            var second = await reader.ReadRowAsync(ImagePrep.ToJpeg(crop), deadline);
            return new RowRead(first, second, dataUrl);
        }
        catch (Exception e) when (!ct.IsCancellationRequested && !Unreachable(e))
        {
            // Time is up or the second reading failed: keep the first; the analyzer flags it as read once.
            return new RowRead(first, null, dataUrl);
        }
    }

    /// <summary>The model server itself is down: no page can be read, the UI offers manual entry.</summary>
    private static bool Unreachable(Exception e) =>
        e is HttpRequestException { StatusCode: null }
        || e is BookletReaderUnavailableException { InnerException: HttpRequestException { StatusCode: null } };
}
