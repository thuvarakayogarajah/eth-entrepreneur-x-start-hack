namespace VaccNav.Booklet;

/// <summary>Configuration section "Ollama".</summary>
public sealed class OllamaOptions
{
    /// <summary>Must be a local address: patient photos never leave the device.</summary>
    public string BaseUrl { get; set; } = "http://localhost:11434";
    /// <summary>
    /// Use the -instruct tags: the plain qwen3-vl tags are thinking models that ignore Think = false, write their
    /// reasoning instead of the answer and never finish a page within the time limit. 4b by default: it fits laptop GPUs
    /// (benchmarked on an Intel Arc iGPU); qwen3-vl:8b-instruct is an option on faster hardware.
    /// </summary>
    public string Model { get; set; } = "qwen3-vl:4b-instruct";
    /// <summary>Used when the main model fails or is not installed.</summary>
    public string? FallbackModel { get; set; } = null;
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

public enum BookletReaderKind { Ollama, Ocr }

/// <summary>Configuration section "Booklet".</summary>
public sealed class BookletOptions
{
    /// <summary>
    /// Which reader reads the pages. Ollama: the local vision model (section "Ollama"). Ocr: the built-in text reader
    /// (RapidOCR on the CPU, no Ollama needed), about 20× faster on a laptop but weaker on handwriting; its rows are
    /// found by fixed layout rules (Reading/OcrLayout.cs). Both go through the same analysis and review.
    /// </summary>
    public BookletReaderKind Reader { get; set; } = BookletReaderKind.Ollama;
    /// <summary>
    /// Read uncertain rows a second time from a crop of the row and compare (consensus). Off: with qwen3-vl:4b-instruct
    /// the row boxes are off by up to two rows, so the crop often shows the neighbouring entry and the second reading
    /// offered its date as an alternative; on B1 it took 2.5× as long and sent as many entries to review. Without it,
    /// every entry is marked "read once" and goes to review when it could change the result. Turn on again only once the benchmark shows the
    /// crops hit their row (e.g. a model with better boxes).
    /// </summary>
    public bool SecondPass { get; set; } = false;
    /// <summary>The review image: the row box widened by this many box heights above and below (the box may be off).</summary>
    public double ReviewCropRows { get; set; } = 2;
    /// <summary>Model calls running at the same time (Ollama also limits this with OLLAMA_NUM_PARALLEL).</summary>
    public int MaxParallel { get; set; } = 2;
    /// <summary>Photo width before splitting into pages.</summary>
    public int TargetWidth { get; set; } = 2000;
    /// <summary>
    /// Longer side of a page image sent to the model. Smaller = fewer image tokens = faster reading (was 1400). Row crops
    /// for the second reading are cut from the TargetWidth image, so they stay sharp.
    /// </summary>
    public int PageMaxSide { get; set; } = 1200;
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
