using System.Text.Json;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Http.Json;
using Microsoft.Extensions.Options;
using OllamaSharp;
using VaccNav.Booklet;
using VaccNav.Booklet.Imaging;
using VaccNav.Booklet.Normalize;
using VaccNav.Booklet.Reading;

namespace VaccNav.Api;

/// <summary>Booklet reader endpoints. Stateless: photos are processed in memory and never stored or logged.</summary>
public static class BookletEndpoints
{
    public sealed record BookletStatus(bool Running, string Model, string? FallbackModel, bool ModelInstalled, bool SecondPass);

    public static RouteGroupBuilder MapBookletEndpoints(this RouteGroupBuilder api)
    {
        var group = api.MapGroup("/booklet").WithTags("Booklet");

        group.MapGet("/status", Status)
            .WithName("GetBookletStatus")
            .WithSummary("Is the local reading model available? If not, the UI offers manual entry.");

        group.MapPost("/read", Read)
            .WithName("ReadBooklet")
            .WithSummary("Photos of booklet pages in, transcribed and checked entries out. Nothing is stored.")
            .DisableAntiforgery();

        group.MapPost("/read/stream", ReadStream)
            .WithName("ReadBookletStream")
            .WithSummary("Same as /read, streamed as newline-delimited JSON: progress lines, then the result (R7.4).")
            .Produces<BookletReadEvent>(StatusCodes.Status200OK, "application/x-ndjson")
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status415UnsupportedMediaType)
            .DisableAntiforgery();

        group.MapPost("/confirm", Confirm)
            .WithName("ConfirmBooklet")
            .WithSummary("Entries as confirmed by the pharmacist in, clean vaccination history out.");

        group.MapGet("/products", (ProductCatalog catalog) => catalog.Choices())
            .WithName("GetBookletProducts")
            .WithSummary("The vaccines of the product table, one per antigen set, for \"Change vaccine\" in the review.");

        return group;
    }

    private static async Task<BookletStatus> Status(OllamaApiClient client, OllamaOptions ollama, BookletOptions booklet, CancellationToken ct)
    {
        // The built-in text reader needs no model server; its model files ship with the app.
        if (booklet.Reader == BookletReaderKind.Ocr)
            return new BookletStatus(true, OcrPageReader.ModelName, null, OcrPageReader.ModelsPresent(OcrPageReader.DefaultModelsDir), false);
        var (running, installed) = await OllamaVisionReader.ProbeAsync(client, ct);
        var hasModel = installed.Contains(ollama.Model) || (ollama.FallbackModel is { } f && installed.Contains(f));
        return new BookletStatus(running, ollama.Model, ollama.FallbackModel, hasModel, booklet.SecondPass);
    }

    private static async Task<Results<Ok<BookletResult>, ProblemHttpResult>> Read(
        IFormFileCollection photos, BookletPipeline pipeline, BookletOptions options, ILoggerFactory logs, CancellationToken ct)
    {
        var (streams, problem) = await Receive(photos, options, ct);
        if (problem is not null) return problem;
        try
        {
            var result = await pipeline.ReadAsync(streams, ct);
            LogRead(logs, result);
            return TypedResults.Ok(result);
        }
        catch (Exception e) when (ReadProblem(e, logs) is { } p)
        {
            return p;
        }
        finally
        {
            foreach (var s in streams) await s.DisposeAsync();
        }
    }

    /// <summary>One line of the streamed answer: progress while reading, then the result or an error (R7.4).</summary>
    public sealed record BookletReadEvent(string Type, ReadProgress? Progress = null, BookletResult? Result = null, string? Error = null);

    /// <summary>
    /// Same as <see cref="Read"/>, but streams newline-delimited JSON: <c>progress</c> lines while pages and rows are
    /// read, then one <c>result</c> (or <c>error</c>, with the same codes as the problem titles). Upload problems found
    /// before reading are answered with a normal problem response. Counts only in the progress, never content.
    /// </summary>
    private static async Task ReadStream(HttpContext http, IFormFileCollection photos, BookletPipeline pipeline, BookletOptions options,
        ILoggerFactory logs, CancellationToken ct)
    {
        var (streams, problem) = await Receive(photos, options, ct);
        if (problem is not null)
        {
            await problem.ExecuteAsync(http);
            return;
        }

        var json = http.RequestServices.GetRequiredService<IOptions<JsonOptions>>().Value.SerializerOptions;
        http.Response.ContentType = "application/x-ndjson; charset=utf-8";
        http.Response.Headers.CacheControl = "no-store";
        http.Response.Headers["X-Accel-Buffering"] = "no";
        async Task Send(BookletReadEvent e)
        {
            await JsonSerializer.SerializeAsync(http.Response.Body, e, json, ct);
            await http.Response.Body.WriteAsync("\n"u8.ToArray(), ct);
            await http.Response.Body.FlushAsync(ct);
        }

        try
        {
            // Progress comes from many threads; the latest snapshot is sent at most every 250 ms from here.
            ReadProgress? latest = null, sent = null;
            var reading = pipeline.ReadAsync(streams, ct, new Progress(p => Volatile.Write(ref latest, p)));
            while (true)
            {
                var done = await Task.WhenAny(reading, Task.Delay(250, ct)) == reading;
                var now = Volatile.Read(ref latest);
                if (now is not null && now != sent)
                {
                    await Send(new BookletReadEvent("progress", Progress: now));
                    sent = now;
                }
                if (done) break;
            }

            try
            {
                var result = await reading;
                LogRead(logs, result);
                await Send(new BookletReadEvent("result", Result: result));
            }
            catch (Exception e) when (ReadProblem(e, logs) is { } p)
            {
                await Send(new BookletReadEvent("error", Error: p.ProblemDetails.Title));
            }
        }
        finally
        {
            foreach (var s in streams) await s.DisposeAsync();
        }
    }

    /// <summary>Synchronous progress sink (System.Progress would post to the thread pool and could reorder reports).</summary>
    private sealed class Progress(Action<ReadProgress> report) : IProgress<ReadProgress>
    {
        public void Report(ReadProgress value) => report(value);
    }

    /// <summary>Checks the upload (R1.6/R1.7) and copies it into memory: nothing touches the disk.</summary>
    private static async Task<(List<Stream> Streams, ProblemHttpResult? Problem)> Receive(
        IFormFileCollection photos, BookletOptions options, CancellationToken ct)
    {
        if (photos.Count == 0)
            return ([], TypedResults.Problem("No photo received.", statusCode: 400, title: "no_photos"));
        if (photos.Count > options.MaxPhotos)
            return ([], TypedResults.Problem($"At most {options.MaxPhotos} photos.", statusCode: 400, title: "too_many_photos"));
        if (photos.Any(p => p.Length == 0 || p.Length > options.MaxPhotoBytes))
            return ([], TypedResults.Problem($"A photo is empty or larger than {options.MaxPhotoBytes / 1024 / 1024} MB.",
                statusCode: 400, title: "photo_size"));

        var streams = new List<Stream>();
        foreach (var p in photos)
        {
            // Copy into memory: the decoder gets a seekable stream.
            var ms = new MemoryStream((int)p.Length);
            await p.CopyToAsync(ms, ct);
            ms.Position = 0;
            streams.Add(ms);
            if (ImagePrep.UnsupportedFormat(ms.GetBuffer().AsSpan(0, (int)Math.Min(ms.Length, 16))) is not null)
            {
                foreach (var s in streams) await s.DisposeAsync();
                return ([], TypedResults.Problem("PDF and HEIC are converted to images in the app. Please add the file there.",
                    statusCode: 415, title: "unsupported_format"));
            }
        }
        return (streams, null);
    }

    /// <summary>Errors while reading, as the problem the UI understands; null for anything else (a bug: rethrown).</summary>
    private static ProblemHttpResult? ReadProblem(Exception e, ILoggerFactory logs)
    {
        switch (e)
        {
            case InvalidDataException:
                return TypedResults.Problem("A file is not a readable image.", statusCode: 400, title: "not_an_image");
            case BookletReaderUnavailableException:
                // Log the cause only, never image content or transcripts.
                logs.CreateLogger("Booklet").LogWarning("Booklet reader unavailable: {Cause}", e.InnerException?.GetType().Name ?? "none");
                return TypedResults.Problem("The local reading model is not available. Please enter the vaccinations by hand.",
                    statusCode: 503, title: "reader_unavailable");
            case HttpRequestException:
                return TypedResults.Problem("The local reading model is not running. Please enter the vaccinations by hand.",
                    statusCode: 503, title: "reader_unavailable");
            default:
                return null;
        }
    }

    /// <summary>R7.6 / R8.4: duration and counts only, never images or anything read.</summary>
    private static void LogRead(ILoggerFactory logs, BookletResult result) =>
        logs.CreateLogger("Booklet").LogInformation(
            "Booklet read in {Ms} ms: {Pages} pages ({Unreadable} unreadable, {TimedOut} timed out), {Entries} entries, {Review} to review",
            result.ElapsedMs, result.Pages.Count, result.Pages.Count(p => p.Status == PageStatus.Unreadable),
            result.Pages.Count(p => p.Status == PageStatus.TimedOut), result.Entries.Count, result.ReviewQueue.Count);

    private static ConfirmResult Confirm(ConfirmRequest request, BookletPipeline pipeline) =>
        BookletConfirmer.Confirm(request, pipeline.Today);
}
