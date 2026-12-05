using System.Diagnostics;
using SkiaSharp;
using VaccNav.Booklet.Analysis;
using VaccNav.Booklet.Reading;

namespace VaccNav.Booklet.Tests;

/// <summary>
/// R9.5 and R7.5: one page that cannot be read, or is not read in time, must not take the others with it.
/// The model is replaced by a scripted reader; pages are blank images (one page per photo).
/// </summary>
public class PipelineTests
{
    /// <summary>Pages are handed to the reader in page order, so call n is page n.</summary>
    private sealed class ScriptedReader(Func<int, CancellationToken, Task<PageTranscript>> page,
        Func<CancellationToken, Task<RowTranscript>>? row = null) : IVisionReader
    {
        private int _calls;
        public string Model => "scripted";
        public Task<PageTranscript> ReadPageAsync(byte[] jpeg, CancellationToken ct) => page(Interlocked.Increment(ref _calls), ct);
        public Task<RowTranscript> ReadRowAsync(byte[] jpeg, CancellationToken ct) =>
            row?.Invoke(ct) ?? throw new InvalidOperationException("no second pass expected");
    }

    private static readonly RowTranscript Handwritten =
        new(1, [0.05, 0.2, 0.95, 0.3], "14.5.2010", "Td", null, null, true, true, Legibility.Clear);

    private static PageTranscript Page(string header, params RowTranscript[] rows) => new(header, "23.01.1981", rows);

    private static Task<PageTranscript> Ok(string header) => Task.FromResult(Page(header, Handwritten));

    private static List<Stream> BlankPhotos(int n) => Enumerable.Range(0, n).Select(_ =>
    {
        using var bmp = new SKBitmap(1000, 1400);
        bmp.Erase(SKColors.White);
        using var img = SKImage.FromBitmap(bmp);
        return (Stream)new MemoryStream(img.Encode(SKEncodedImageFormat.Jpeg, 80).ToArray());
    }).ToList();

    private static BookletPipeline Pipeline(IVisionReader reader, int deadlineSeconds = 45, bool secondPass = false,
        IModelLoader? loader = null)
    {
        var options = new BookletOptions { Today = new DateOnly(2026, 12, 5), DeadlineSeconds = deadlineSeconds, SecondPass = secondPass };
        var analyzer = new BookletAnalyzer(ProductCatalogTests.Catalog, new CoreVaccineFingerprint(), options);
        return new BookletPipeline(new BookletReaders(reader, null), analyzer, ProductCatalogTests.Catalog, options, TimeProvider.System,
            loader ?? NoModelLoader.Instance);
    }

    [Fact]
    public async Task Unreadable_page_is_reported_and_the_others_are_kept()
    {
        var reader = new ScriptedReader((n, _) => n == 2
            ? throw new BookletReaderUnavailableException("The local reading model gave no usable answer.")
            : Ok("Diphtherie / Tetanus"));
        var r = await Pipeline(reader).ReadAsync(BlankPhotos(3), CancellationToken.None);

        Assert.Equal([PageStatus.Read, PageStatus.Unreadable, PageStatus.Read], r.Pages.Select(p => p.Status));
        Assert.Equal(2, r.Entries.Count);
        Assert.Contains("PAGE_UNREADABLE", r.Warnings);
        // A page not read may hold any vaccine: "no entry for X" cannot be said.
        Assert.Empty(r.MissingVaccines);
    }

    [Fact]
    public async Task Slow_page_times_out_with_a_partial_result()
    {
        var reader = new ScriptedReader(async (n, ct) =>
        {
            if (n == 1) await Task.Delay(Timeout.Infinite, ct);
            return Page("FSME", Handwritten);
        });
        var watch = Stopwatch.StartNew();
        var r = await Pipeline(reader, deadlineSeconds: 1).ReadAsync(BlankPhotos(2), CancellationToken.None);

        Assert.InRange(watch.Elapsed.TotalSeconds, 0.5, 10);
        Assert.Equal([PageStatus.TimedOut, PageStatus.Read], r.Pages.Select(p => p.Status));
        Assert.Single(r.Entries);
        Assert.Contains("READ_TIMEOUT", r.Warnings);
    }

    [Fact]
    public async Task Second_reading_that_fails_keeps_the_first_and_flags_it()
    {
        var reader = new ScriptedReader((_, _) => Ok("Diphtherie / Tetanus"),
            async ct => { await Task.Delay(Timeout.Infinite, ct); throw new UnreachableException(); });
        var r = await Pipeline(reader, deadlineSeconds: 1, secondPass: true).ReadAsync(BlankPhotos(1), CancellationToken.None);

        var e = Assert.Single(r.Entries);
        Assert.Equal(new DateOnly(2010, 5, 14), e.Date.Value);
        Assert.Contains(Flags.SinglePass, e.Flags);
        Assert.Equal(PageStatus.Read, Assert.Single(r.Pages).Status);
    }

    private sealed class Collect : IProgress<ReadProgress>
    {
        public readonly List<ReadProgress> Reports = [];
        public void Report(ReadProgress value) { lock (Reports) Reports.Add(value); }
    }

    [Fact]
    public async Task Progress_counts_pages_then_rows_read_again()
    {
        var reader = new ScriptedReader((_, _) => Ok("Diphtherie / Tetanus"), _ => Task.FromResult(Handwritten));
        var progress = new Collect();
        await Pipeline(reader, secondPass: true).ReadAsync(BlankPhotos(3), CancellationToken.None, progress);

        Assert.Equal(new ReadProgress(3, 0, 0, 0), progress.Reports[0]);
        // Every page read once, and its handwritten row read a second time.
        Assert.Contains(new ReadProgress(3, 3, 3, 3), progress.Reports);
        Assert.All(progress.Reports, p => Assert.True(p.PagesRead <= p.Pages && p.RowsRead <= p.Rows));
    }

    [Fact]
    public async Task Unreachable_model_server_fails_the_whole_booklet()
    {
        var down = new BookletReaderUnavailableException("Ollama is not reachable.", new HttpRequestException("refused"));
        var reader = new ScriptedReader((_, _) => throw down);
        await Assert.ThrowsAsync<BookletReaderUnavailableException>(() => Pipeline(reader).ReadAsync(BlankPhotos(2), CancellationToken.None));
    }

    private sealed class SlowLoader(TimeSpan delay) : IModelLoader
    {
        public async Task<bool> EnsureLoadedAsync(CancellationToken ct) { await Task.Delay(delay, ct); return true; }
    }

    [Fact]
    public async Task Model_loading_does_not_count_against_the_time_limit()
    {
        // Loading takes longer than the whole limit; the page itself is read at once and must not time out.
        var reader = new ScriptedReader((_, _) => Ok("Diphtherie / Tetanus"));
        var progress = new Collect();
        var r = await Pipeline(reader, deadlineSeconds: 1, loader: new SlowLoader(TimeSpan.FromSeconds(1.5)))
            .ReadAsync(BlankPhotos(1), CancellationToken.None, progress);

        Assert.Equal(PageStatus.Read, Assert.Single(r.Pages).Status);
        Assert.DoesNotContain("READ_TIMEOUT", r.Warnings);
        // The UI is told the model is loading, then that it is done.
        Assert.Contains(progress.Reports, p => p.ModelLoading);
        Assert.False(progress.Reports[^1].ModelLoading);
    }
}
