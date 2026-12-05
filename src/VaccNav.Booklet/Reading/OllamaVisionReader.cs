using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Logging;
using OllamaSharp;
using OllamaSharp.Models;
using OllamaSharp.Models.Exceptions;

namespace VaccNav.Booklet.Reading;

/// <summary>
/// Vision reader backed by a local Ollama server. Structured output via JSON schema, temperature 0.
/// Retries once with the same model, then tries the fallback model.
/// </summary>
public sealed class OllamaVisionReader : IVisionReader
{
    private static readonly JsonSerializerOptions Json = new() { PropertyNameCaseInsensitive = true };
    private static readonly string PageSchema = Prompts.PageSchema().ToJsonString();
    private static readonly string RowSchema = Prompts.RowSchema().ToJsonString();

    private readonly OllamaApiClient _client;
    private readonly OllamaOptions _options;
    private readonly string? _fallback;
    private readonly SemaphoreSlim _gate;
    private readonly ILogger _log;

    public OllamaVisionReader(OllamaApiClient client, OllamaOptions options, string model, string? fallback, SemaphoreSlim gate, ILogger log)
    {
        EnsureLocal(options.BaseUrl);
        _client = client;
        _options = options;
        Model = model;
        _fallback = fallback is not null && fallback != model ? fallback : null;
        _gate = gate;
        _log = log;
    }

    public string Model { get; }

    public Task<PageTranscript> ReadPageAsync(byte[] jpeg, CancellationToken ct) =>
        ReadAsync<PageTranscript>(Prompts.Page, PageSchema, jpeg, ct);

    public Task<RowTranscript> ReadRowAsync(byte[] jpeg, CancellationToken ct) =>
        ReadAsync<RowTranscript>(Prompts.Row, RowSchema, jpeg, ct);

    /// <summary>True if Ollama answers and the model (or its fallback) is installed.</summary>
    public static async Task<(bool Running, IReadOnlyList<string> Installed)> ProbeAsync(OllamaApiClient client, CancellationToken ct)
    {
        try
        {
            if (!await client.IsRunningAsync(ct)) return (false, []);
            var models = await client.ListLocalModelsAsync(ct);
            return (true, models.Select(m => m.Name).ToArray());
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException)
        {
            return (false, []);
        }
    }

    private async Task<T> ReadAsync<T>(string prompt, string schema, byte[] jpeg, CancellationToken ct)
    {
        var models = _fallback is null ? new[] { Model, Model } : new[] { Model, Model, _fallback };
        Exception? last = null;
        foreach (var model in models)
        {
            try
            {
                var text = await GenerateAsync(model, prompt, schema, jpeg, ct);
                var result = JsonSerializer.Deserialize<T>(StripFences(text), Json);
                if (result is not null) return result;
                last = new JsonException("Empty answer.");
            }
            catch (HttpRequestException e) when (e.StatusCode is null)
            {
                // Server not reachable: another model on the same server will not help.
                throw new BookletReaderUnavailableException("Ollama is not reachable.", e);
            }
            catch (Exception e) when (e is JsonException or HttpRequestException or TimeoutException or OllamaException)
            {
                last = e;
                _log.LogWarning("Booklet reader: {Model} failed ({Error}), trying next.", model, e.GetType().Name);
            }
        }
        throw new BookletReaderUnavailableException("The local reading model gave no usable answer.", last);
    }

    private async Task<string> GenerateAsync(string model, string prompt, string schema, byte[] jpeg, CancellationToken ct)
    {
        await _gate.WaitAsync(ct);
        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromSeconds(_options.TimeoutSeconds));
            var request = new GenerateRequest
            {
                Model = model,
                Prompt = prompt,
                Images = [Convert.ToBase64String(jpeg)],
                Format = JsonDocument.Parse(schema).RootElement,
                Stream = false,
                KeepAlive = _options.KeepAlive,
                Think = false,
                Options = new RequestOptions { Temperature = 0, Seed = 7, NumCtx = _options.NumCtx },
            };
            var sb = new StringBuilder();
            try
            {
                await foreach (var chunk in _client.GenerateAsync(request, timeout.Token))
                    if (chunk?.Response is { } r) sb.Append(r);
            }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested)
            {
                throw new TimeoutException($"{model} did not answer within {_options.TimeoutSeconds} s.");
            }
            return sb.ToString();
        }
        finally
        {
            _gate.Release();
        }
    }

    private static string StripFences(string text)
    {
        var t = text.Trim();
        if (!t.StartsWith("```", StringComparison.Ordinal)) return t;
        var start = t.IndexOf('\n');
        var end = t.LastIndexOf("```", StringComparison.Ordinal);
        return start >= 0 && end > start ? t[(start + 1)..end] : t;
    }

    /// <summary>Patient photos must not leave the device: only loopback or a Docker-internal host is accepted.</summary>
    public static void EnsureLocal(string baseUrl)
    {
        var uri = new Uri(baseUrl);
        var host = uri.Host;
        var local = uri.IsLoopback || host is "host.docker.internal" or "ollama"
            || (System.Net.IPAddress.TryParse(host, out var ip) && (System.Net.IPAddress.IsLoopback(ip)));
        if (!local) throw new InvalidOperationException($"Ollama:BaseUrl must point to this device (got '{host}').");
    }
}
