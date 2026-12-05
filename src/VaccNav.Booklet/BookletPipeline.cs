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
    BookletReaders readers, BookletAnalyzer analyzer, BookletOptions options, TimeProvider time,
    IModelLoader loader)
{
    public DateOnly Today => options.Today ?? DateOnly.FromDateTime(time.GetLocalNow().Date);

    public async Task<BookletResult> ReadAsync(IReadOnlyList<Stream> photos, CancellationToken ct, IProgress<ReadProgress>? progress = null)
    {
        var watch = Stopwatch.StartNew();
        var counter = new ProgressCounter(progress);
        var pages = new List<PageImage>();
        // Load the model while the photos are prepared. `ct` only stops the waiting, never the load (see IModelLoader).
        var modelReady = loader.EnsureLoadedAsync(ct);
        try
        {
            for (var i = 0; i < photos.Count; i++)
            {
                using var prepared = ImagePrep.Prepare(photos[i], options.TargetWidth);
                pages.AddRange(ImagePrep.SplitSpread(prepared, i + 1));
            }

            counter.Start(pages.Count);
            if (!modelReady.IsCompleted)
            {
                counter.ModelLoading(true);
                await modelReady;
                counter.ModelLoading(false);
            }
            // A failed load is not an error here: the reader tries the model (and its fallback) and reports why it failed.

            // One time limit for the reading (R7.5), started once the model is loaded: loading is a one-time cost that can
            // take longer than the limit on a busy device. `ct` is the caller (request aborted: stop everything).
            using var deadline = CancellationTokenSource.CreateLinkedTokenSource(ct);
            deadline.CancelAfter(TimeSpan.FromSeconds(options.DeadlineSeconds));
            var reads = await Task.WhenAll(pages.Select((p, i) => ReadPageAsync(i + 1, p, counter, deadline.Token, ct)));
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
    private async Task<PageRead> ReadPageAsync(int number, PageImage page, ProgressCounter counter, CancellationToken deadline,
        CancellationToken ct)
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
        finally
        {
            // The page counts as read once its first reading is done; its uncertain rows follow as rows.
            counter.PageDone();
        }

        var rows = await Task.WhenAll(transcript.Rows
            .Where(r => !r.IsEmpty)
            .Select(r => ReadRowAsync(page, r, counter, deadline, ct)));
        return new PageRead(number, page.Photo, page.Side, transcript, rows);
    }

    private async Task<RowRead> ReadRowAsync(PageImage page, RowTranscript first, ProgressCounter counter, CancellationToken deadline,
        CancellationToken ct)
    {
        // The review image: the model's row box widened by ReviewCropRows box heights above and below. Its y positions can
        // be off by up to two rows (qwen3-vl:4b-instruct, B1), and a crop showing the neighbouring entry would mislead
        // the pharmacist: better a larger area that surely holds the row.
        var box = ImagePrep.NormalizeBbox(first.Bbox);
        string? dataUrl = null;
        using (var review = ImagePrep.CropRow(page.Image, box is null ? null : ImagePrep.Widen(box, options.ReviewCropRows)))
            if (review is not null)
                using (var small = ImagePrep.Fit(review, 1000)) dataUrl = ImagePrep.ToDataUrl(small);
        if (!options.SecondPass) return new RowRead(first, null, dataUrl);

        using var crop = ImagePrep.CropRow(page.Image, box);
        if (crop is null) return new RowRead(first, null, dataUrl);

        var reader = readers.Secondary ?? readers.Primary;
        counter.RowQueued();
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
        finally
        {
            counter.RowDone();
        }
    }

    /// <summary>The model server itself is down: no page can be read, the UI offers manual entry.</summary>
    private static bool Unreachable(Exception e) =>
        e is HttpRequestException { StatusCode: null }
        || e is BookletReaderUnavailableException { InnerException: HttpRequestException { StatusCode: null } };
}

/// <summary>
/// How far the reading is (R7.4): pages read of all pages, and uncertain rows read a second time of those queued so far
/// (the number of rows grows while pages come in). <see cref="ModelLoading"/>: waiting for the reading model to load
/// (first booklet after a start or a long pause); the time limit has not started yet. Counts only, never content.
/// </summary>
public sealed record ReadProgress(int Pages, int PagesRead, int Rows, int RowsRead, bool ModelLoading = false);

/// <summary>Thread-safe counters; pages and rows finish in parallel. Each report is a consistent snapshot.</summary>
internal sealed class ProgressCounter(IProgress<ReadProgress>? progress)
{
    private readonly Lock _gate = new();
    private int _pages, _pagesRead, _rows, _rowsRead;
    private bool _modelLoading;

    public void Start(int pages) => Update(() => _pages = pages);
    public void ModelLoading(bool loading) => Update(() => _modelLoading = loading);
    public void PageDone() => Update(() => _pagesRead++);
    public void RowQueued() => Update(() => _rows++);
    public void RowDone() => Update(() => _rowsRead++);

    private void Update(Action change)
    {
        if (progress is null) return;
        // Reported inside the lock so reports arrive in order (the sinks are cheap: they keep the latest snapshot).
        lock (_gate)
        {
            change();
            progress.Report(new ReadProgress(_pages, _pagesRead, _rows, _rowsRead, _modelLoading));
        }
    }
}
