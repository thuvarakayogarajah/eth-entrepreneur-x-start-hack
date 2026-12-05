using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using OllamaSharp;
using VaccNav.Booklet.Analysis;
using VaccNav.Booklet.Normalize;
using VaccNav.Booklet.Reading;
using VaccNav.Engine.History;

namespace VaccNav.Booklet;

public static class ServiceCollectionExtensions
{
    /// <summary>
    /// Registers the booklet reader. Reads sections "Ollama" and "Booklet". The product table is loaded from
    /// <paramref name="contentRoot"/>/Booklet:ProductsPath. Register a real <see cref="IHistoryEvaluator"/> from the
    /// rules engine to replace the conservative <see cref="CoreVaccineFingerprint"/>.
    /// </summary>
    public static IServiceCollection AddBookletReader(this IServiceCollection services, IConfiguration config, string contentRoot)
    {
        var ollama = config.GetSection("Ollama").Get<OllamaOptions>() ?? new OllamaOptions();
        var booklet = config.GetSection("Booklet").Get<BookletOptions>() ?? new BookletOptions();
        OllamaVisionReader.EnsureLocal(ollama.BaseUrl);

        services.AddSingleton(ollama);
        services.AddSingleton(booklet);
        services.TryAddSingleton(TimeProvider.System);
        services.TryAddSingleton<IHistoryEvaluator, CoreVaccineFingerprint>();
        services.AddSingleton(_ => ProductCatalog.Load(Path.Combine(contentRoot, booklet.ProductsPath)));
        services.AddSingleton<BookletAnalyzer>();
        services.AddSingleton(_ => new OllamaApiClient(new HttpClient
        {
            BaseAddress = new Uri(ollama.BaseUrl),
            // Safety net only: each call has its own limit (TimeoutSeconds for reading, LoadTimeoutSeconds for loading).
            Timeout = TimeSpan.FromSeconds(Math.Max(ollama.TimeoutSeconds, ollama.LoadTimeoutSeconds) + 30),
        }));
        if (booklet.Reader == BookletReaderKind.Ocr)
        {
            // Text reader in this process: nothing to load in Ollama, no second reading (it reads whole pages only).
            booklet.SecondPass = false;
            services.AddSingleton(_ => new BookletReaders(new OcrPageReader(OcrPageReader.DefaultModelsDir), null));
            services.AddSingleton<IModelLoader>(NoModelLoader.Instance);
            services.AddSingleton<BookletPipeline>();
            return services;
        }

        services.AddSingleton(sp =>
        {
            var client = sp.GetRequiredService<OllamaApiClient>();
            var log = sp.GetRequiredService<ILoggerFactory>().CreateLogger<OllamaVisionReader>();
            var gate = new SemaphoreSlim(Math.Max(1, booklet.MaxParallel));
            var primary = new OllamaVisionReader(client, ollama, ollama.Model, ollama.FallbackModel, gate, log);
            var secondary = string.IsNullOrWhiteSpace(ollama.SecondPassModel) || ollama.SecondPassModel == ollama.Model
                ? null
                : new OllamaVisionReader(client, ollama, ollama.SecondPassModel, ollama.FallbackModel, gate, log);
            return new BookletReaders(primary, secondary);
        });
        services.AddSingleton<IModelLoader, OllamaModelLoader>();
        services.AddSingleton<BookletPipeline>();
        return services;
    }
}
