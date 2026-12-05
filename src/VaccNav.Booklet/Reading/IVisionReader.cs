namespace VaccNav.Booklet.Reading;

/// <summary>Reads booklet images into verbatim transcripts. The Ollama implementation runs on localhost only.</summary>
public interface IVisionReader
{
    /// <summary>Model name, for the result and the benchmark.</summary>
    string Model { get; }

    /// <summary>First pass: a whole page (JPEG).</summary>
    Task<PageTranscript> ReadPageAsync(byte[] jpeg, CancellationToken ct);

    /// <summary>Second pass: one enlarged row (JPEG).</summary>
    Task<RowTranscript> ReadRowAsync(byte[] jpeg, CancellationToken ct);
}

/// <summary>The reader for the first pass and, optionally, a different one for the second pass.</summary>
public sealed record BookletReaders(IVisionReader Primary, IVisionReader? Secondary);

/// <summary>The local model could not be reached or gave no usable answer. The UI falls back to manual entry.</summary>
public sealed class BookletReaderUnavailableException(string message, Exception? inner = null) : Exception(message, inner);
