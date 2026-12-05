using OllamaSharp;
using OllamaSharp.Models;
using VaccNav.Booklet;
using VaccNav.Booklet.Reading;

namespace VaccNav.Api;

/// <summary>
/// Loads the reading model(s) into Ollama right after startup, so the first booklet at the counter does not pay the
/// model load time. Sends an empty prompt (no image, no patient data). Failures are only logged: the reader still loads
/// the model on first use, and the UI falls back to manual entry if Ollama is not there.
/// </summary>
public sealed class BookletWarmUp(OllamaApiClient client, OllamaOptions options, ILogger<BookletWarmUp> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!options.WarmUp) return;
        try
        {
            var (running, installed) = await OllamaVisionReader.ProbeAsync(client, stoppingToken);
            if (!running)
            {
                log.LogInformation("Booklet warm-up skipped: Ollama is not running at {Url}.", options.BaseUrl);
                return;
            }

            bool Installed(string m) => installed.Any(i => i == m || i == m + ":latest");
            var primary = Installed(options.Model) ? options.Model
                : options.FallbackModel is { } f && Installed(f) ? f : null;
            var models = new[] { primary, options.SecondPassModel }
                .OfType<string>().Where(m => m.Length > 0 && Installed(m)).Distinct();

            foreach (var model in models)
            {
                var watch = System.Diagnostics.Stopwatch.StartNew();
                // Same num_ctx as the reader: a different context size would make Ollama load the model again.
                var request = new GenerateRequest
                {
                    Model = model, Prompt = "", Stream = false, KeepAlive = options.KeepAlive,
                    Options = new RequestOptions { NumCtx = options.NumCtx },
                };
                await foreach (var _ in client.GenerateAsync(request, stoppingToken)) { }
                log.LogInformation("Booklet model {Model} loaded in {Seconds:F1} s.", model, watch.Elapsed.TotalSeconds);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
        catch (Exception e)
        {
            log.LogWarning("Booklet warm-up failed ({Error}); the model loads on first use.", e.GetType().Name);
        }
    }
}
