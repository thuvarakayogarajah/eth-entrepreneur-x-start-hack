using Microsoft.AspNetCore.Http.HttpResults;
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
        var (running, installed) = await OllamaVisionReader.ProbeAsync(client, ct);
        var hasModel = installed.Contains(ollama.Model) || (ollama.FallbackModel is { } f && installed.Contains(f));
        return new BookletStatus(running, ollama.Model, ollama.FallbackModel, hasModel, booklet.SecondPass);
    }

    private static async Task<Results<Ok<BookletResult>, ProblemHttpResult>> Read(
        IFormFileCollection photos, BookletPipeline pipeline, BookletOptions options, ILoggerFactory logs, CancellationToken ct)
    {
        if (photos.Count == 0)
            return TypedResults.Problem("No photo received.", statusCode: 400, title: "no_photos");
        if (photos.Count > options.MaxPhotos)
            return TypedResults.Problem($"At most {options.MaxPhotos} photos.", statusCode: 400, title: "too_many_photos");
        if (photos.Any(p => p.Length == 0 || p.Length > options.MaxPhotoBytes))
            return TypedResults.Problem($"A photo is empty or larger than {options.MaxPhotoBytes / 1024 / 1024} MB.", statusCode: 400, title: "photo_size");

        var streams = new List<Stream>();
        try
        {
            foreach (var p in photos)
            {
                // Copy into memory: nothing touches the disk, and the decoder gets a seekable stream.
                var ms = new MemoryStream((int)p.Length);
                await p.CopyToAsync(ms, ct);
                ms.Position = 0;
                streams.Add(ms);
                if (ImagePrep.UnsupportedFormat(ms.GetBuffer().AsSpan(0, (int)Math.Min(ms.Length, 16))) is not null)
                    return TypedResults.Problem("PDF and HEIC are converted to images in the app. Please add the file there.",
                        statusCode: 415, title: "unsupported_format");
            }
            var result = await pipeline.ReadAsync(streams, ct);
            // R7.6 / R8.4: duration and counts only, never images or anything read.
            logs.CreateLogger("Booklet").LogInformation(
                "Booklet read in {Ms} ms: {Pages} pages ({Unreadable} unreadable, {TimedOut} timed out), {Entries} entries, {Review} to review",
                result.ElapsedMs, result.Pages.Count, result.Pages.Count(p => p.Status == PageStatus.Unreadable),
                result.Pages.Count(p => p.Status == PageStatus.TimedOut), result.Entries.Count, result.ReviewQueue.Count);
            return TypedResults.Ok(result);
        }
        catch (InvalidDataException)
        {
            return TypedResults.Problem("A file is not a readable image.", statusCode: 400, title: "not_an_image");
        }
        catch (BookletReaderUnavailableException e)
        {
            // Log the cause only, never image content or transcripts.
            logs.CreateLogger("Booklet").LogWarning("Booklet reader unavailable: {Cause}", e.InnerException?.GetType().Name ?? "none");
            return TypedResults.Problem("The local reading model is not available. Please enter the vaccinations by hand.",
                statusCode: 503, title: "reader_unavailable");
        }
        catch (HttpRequestException)
        {
            return TypedResults.Problem("The local reading model is not running. Please enter the vaccinations by hand.",
                statusCode: 503, title: "reader_unavailable");
        }
        finally
        {
            foreach (var s in streams) await s.DisposeAsync();
        }
    }

    private static ConfirmResult Confirm(ConfirmRequest request, BookletPipeline pipeline) =>
        BookletConfirmer.Confirm(request, pipeline.Today);
}
