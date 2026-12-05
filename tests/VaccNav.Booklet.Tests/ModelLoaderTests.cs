using System.Net;
using System.Text;
using Microsoft.Extensions.Logging.Abstractions;
using OllamaSharp;
using VaccNav.Booklet.Reading;

namespace VaccNav.Booklet.Tests;

/// <summary>The model load is shared and survives the request that started it (a cancelled load starts over in Ollama).</summary>
public class ModelLoaderTests
{
    /// <summary>A fake Ollama: running, one model installed, /api/generate answers after the given gate opens.</summary>
    private sealed class FakeOllama(Task loadDone) : HttpMessageHandler
    {
        public int Loads;
        public readonly List<string> Bodies = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            var path = request.RequestUri!.AbsolutePath;
            if (path.EndsWith("/api/tags"))
                return Json("""{"models":[{"name":"qwen3-vl:4b","model":"qwen3-vl:4b","size":1}]}""");
            if (path.EndsWith("/api/generate"))
            {
                Interlocked.Increment(ref Loads);
                var body = await request.Content!.ReadAsStringAsync(ct);
                lock (Bodies) Bodies.Add(body);
                await loadDone.WaitAsync(ct);
                return Json("""{"model":"qwen3-vl:4b","response":"","done":true}""");
            }
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("Ollama is running") };
        }

        private static HttpResponseMessage Json(string body) =>
            new(HttpStatusCode.OK) { Content = new StringContent(body, Encoding.UTF8, "application/json") };
    }

    private static (OllamaModelLoader Loader, FakeOllama Ollama, TaskCompletionSource Done) Create()
    {
        var done = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var fake = new FakeOllama(done.Task);
        var client = new OllamaApiClient(new HttpClient(fake) { BaseAddress = new Uri("http://localhost:11434") });
        var options = new OllamaOptions { Model = "qwen3-vl:8b", FallbackModel = "qwen3-vl:4b", NumCtx = 8192 };
        return (new OllamaModelLoader(client, options, NullLogger<OllamaModelLoader>.Instance), fake, done);
    }

    [Fact]
    public async Task Cancelled_caller_does_not_cancel_the_load_and_callers_share_it()
    {
        var (loader, ollama, done) = Create();

        // The first booklet gives up while the model is loading (time limit, or the pharmacist cancels).
        using var first = new CancellationTokenSource(TimeSpan.FromMilliseconds(200));
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => loader.EnsureLoadedAsync(first.Token));

        // The next one joins the same load instead of starting a new one.
        var second = loader.EnsureLoadedAsync(CancellationToken.None);
        done.SetResult();
        Assert.True(await second);
        Assert.Equal(1, ollama.Loads);
    }

    [Fact]
    public async Task Loads_the_installed_fallback_with_the_readers_context_size()
    {
        var (loader, ollama, done) = Create();
        done.SetResult();
        Assert.True(await loader.EnsureLoadedAsync(CancellationToken.None));

        var body = Assert.Single(ollama.Bodies);
        Assert.Contains("\"model\":\"qwen3-vl:4b\"", body);  // 8b is not installed
        Assert.Contains("\"num_ctx\":8192", body);
        Assert.DoesNotContain("\"images\":[", body);  // nothing but an empty prompt is sent
    }
}
