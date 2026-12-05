using Microsoft.Extensions.Logging;
using OllamaSharp;
using OllamaSharp.Models;

namespace VaccNav.Booklet.Reading;

/// <summary>
/// Makes sure the reading model is loaded before the reading time limit starts. Loading a model can take longer than
/// the whole limit on a busy device; it is a one-time cost and must not make the booklet time out.
/// </summary>
public interface IModelLoader
{
    /// <summary>
    /// Waits until the model(s) are loaded. <paramref name="ct"/> only stops the waiting, never the loading itself, so a
    /// cancelled request does not throw away a half-loaded model. False if loading failed (the reader then reports why).
    /// </summary>
    Task<bool> EnsureLoadedAsync(CancellationToken ct);
}

/// <summary>For tests and setups without a model to load.</summary>
public sealed class NoModelLoader : IModelLoader
{
    public static readonly NoModelLoader Instance = new();
    public Task<bool> EnsureLoadedAsync(CancellationToken ct) => Task.FromResult(true);
}

/// <summary>
/// Loads the model(s) into Ollama with an empty prompt (no image, no patient data). One load at a time, shared by the
/// startup warm-up and every booklet. Ollama answers at once if the model is already loaded with the same context size;
/// otherwise it loads it. The same <see cref="OllamaOptions.NumCtx"/> as the reader is used: a different context size
/// would make Ollama load the model again on the first page, inside the time limit.
/// </summary>
public sealed class OllamaModelLoader(OllamaApiClient client, OllamaOptions options, ILogger<OllamaModelLoader> log) : IModelLoader
{
    private readonly Lock _gate = new();
    private Task<bool>? _loading;

    public Task<bool> EnsureLoadedAsync(CancellationToken ct)
    {
        Task<bool> loading;
        lock (_gate)
        {
            if (_loading is null || _loading.IsCompleted) _loading = LoadAsync();
            loading = _loading;
        }
        return loading.WaitAsync(ct);
    }

    private async Task<bool> LoadAsync()
    {
        // Own time limit, not the caller's: the load goes on even if the request that started it is gone.
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(options.LoadTimeoutSeconds));
        try
        {
            var (running, installed) = await OllamaVisionReader.ProbeAsync(client, timeout.Token);
            if (!running)
            {
                log.LogInformation("Booklet model not loaded: Ollama is not running at {Url}.", options.BaseUrl);
                return false;
            }

            bool Installed(string m) => installed.Any(i => i == m || i == m + ":latest");
            var primary = Installed(options.Model) ? options.Model
                : options.FallbackModel is { } f && Installed(f) ? f : null;
            if (primary is null)
            {
                log.LogInformation("Booklet model not loaded: {Model} is not installed (run: ollama pull).", options.Model);
                return false;
            }
            var models = new[] { primary, options.SecondPassModel }
                .OfType<string>().Where(m => m.Length > 0 && Installed(m)).Distinct();

            foreach (var model in models)
            {
                var watch = System.Diagnostics.Stopwatch.StartNew();
                var request = new GenerateRequest
                {
                    Model = model, Prompt = "", Stream = false, KeepAlive = options.KeepAlive,
                    Options = new RequestOptions { NumCtx = options.NumCtx },
                };
                await foreach (var _ in client.GenerateAsync(request, timeout.Token)) { }
                if (watch.Elapsed > TimeSpan.FromSeconds(1))
                    log.LogInformation("Booklet model {Model} loaded in {Seconds:F1} s.", model, watch.Elapsed.TotalSeconds);
            }
            return true;
        }
        catch (OperationCanceledException) when (timeout.IsCancellationRequested)
        {
            log.LogWarning("Loading the booklet model took longer than {Seconds} s. The device may be short of memory.",
                options.LoadTimeoutSeconds);
            return false;
        }
        catch (Exception e)
        {
            log.LogWarning("Loading the booklet model failed ({Error}).", e.GetType().Name);
            return false;
        }
    }
}
