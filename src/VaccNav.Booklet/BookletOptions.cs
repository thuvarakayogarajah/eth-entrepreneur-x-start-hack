namespace VaccNav.Booklet;

/// <summary>Configuration section "Ollama".</summary>
public sealed class OllamaOptions
{
    /// <summary>Must be a local address: patient photos never leave the device.</summary>
    public string BaseUrl { get; set; } = "http://localhost:11434";
    public string Model { get; set; } = "qwen3-vl:8b";
    /// <summary>Used when the main model fails or is not installed.</summary>
    public string? FallbackModel { get; set; } = "qwen3-vl:4b";
    /// <summary>Optional different model for the second pass (row by row). Null: same model.</summary>
    public string? SecondPassModel { get; set; }
    public int TimeoutSeconds { get; set; } = 180;
    /// <summary>
    /// How long loading the model may take (outside the reading time limit). Longer than Ollama's own load timeout
    /// (OLLAMA_LOAD_TIMEOUT, 5 min by default), so Ollama reports a failed load rather than this app giving up early.
    /// </summary>
    public int LoadTimeoutSeconds { get; set; } = 360;
    /// <summary>How long Ollama keeps the model loaded after a request.</summary>
    public string KeepAlive { get; set; } = "30m";
    /// <summary>Load the model(s) into Ollama at startup, so the first booklet does not wait for it.</summary>
    public bool WarmUp { get; set; } = true;
    public int NumCtx { get; set; } = 8192;
}

/// <summary>Configuration section "Booklet".</summary>
public sealed class BookletOptions
{
    /// <summary>Read every row a second time from an enlarged crop and compare (consensus). Slower, safer.</summary>
    public bool SecondPass { get; set; } = true;
    /// <summary>
    /// Skip the second reading for rows the analyzer trusts after one reading anyway (printed label, no problem flags).
    /// Same result, fewer model calls. False: read every row twice.
    /// </summary>
    public bool SecondPassOnlyUncertain { get; set; } = true;
    /// <summary>Model calls running at the same time (Ollama also limits this with OLLAMA_NUM_PARALLEL).</summary>
    public int MaxParallel { get; set; } = 2;
    /// <summary>Photo width before splitting into pages.</summary>
    public int TargetWidth { get; set; } = 2000;
    /// <summary>Longer side of a page image sent to the model.</summary>
    public int PageMaxSide { get; set; } = 1400;
    /// <summary>Upload limits (requirement R1.6). The frontend uses the same numbers (web/src/lib/bookletFiles.ts).</summary>
    public int MaxPhotos { get; set; } = 10;
    public long MaxPhotoBytes { get; set; } = 15 * 1024 * 1024;
    /// <summary>Fixed "today" (the data pack uses 2026-12-05). Null: the real date.</summary>
    public DateOnly? Today { get; set; }
    /// <summary>Path of the product table, relative to the content root.</summary>
    public string ProductsPath { get; set; } = "data/booklet/products.csv";
    /// <summary>
    /// Reading stops after this many seconds (R7.5): pages read by then are returned, the rest are marked "timed out",
    /// second readings still running are dropped (the first reading is kept and flagged as read once).
    /// </summary>
    public int DeadlineSeconds { get; set; } = 30;
    /// <summary>Same antigen again within this many days is flagged for review.</summary>
    public int ShortIntervalDays { get; set; } = 14;
}
