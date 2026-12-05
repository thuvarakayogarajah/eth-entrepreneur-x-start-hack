using VaccNav.Booklet;
using VaccNav.Booklet.Reading;

namespace VaccNav.Api;

/// <summary>
/// Loads the reading model(s) into Ollama right after startup, so the first booklet at the counter does not wait for
/// it. Uses the same shared loader as the booklet reading (<see cref="IModelLoader"/>): a booklet that arrives while
/// the model is still loading waits for this load instead of starting another one. Failures are only logged.
/// </summary>
public sealed class BookletWarmUp(IModelLoader loader, OllamaOptions options) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!options.WarmUp) return;
        try
        {
            // The loader logs why a load failed; the reader tries again on the first booklet.
            await loader.EnsureLoadedAsync(stoppingToken);
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
    }
}
