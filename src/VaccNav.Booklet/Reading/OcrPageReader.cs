using RapidOcrNet;
using SkiaSharp;

namespace VaccNav.Booklet.Reading;

/// <summary>
/// Reads a page with a classic text reader (RapidOCR: PaddleOCR PP-OCRv5 Latin models on ONNX Runtime, CPU, in this
/// process; no server, nothing leaves the device) and turns its text lines into a transcript by fixed rules
/// (<see cref="OcrLayout"/>). About 20× faster than the vision model on a laptop; reads handwriting less well, so its
/// output goes through the same checks and review. One page at a time (the engine uses all CPU cores itself).
/// No second reading: <see cref="ReadRowAsync"/> is not supported, keep Booklet:SecondPass off.
/// </summary>
public sealed class OcrPageReader : IVisionReader, IDisposable
{
    public const string ModelName = "rapidocr-ppocrv5-latin";
    private const string DetModel = "ch_PP-OCRv5_mobile_det.onnx";
    private const string ClsModel = "ch_PP-LCNet_x0_25_textline_ori_cls_mobile.onnx";
    private const string RecModel = "latin_PP-OCRv5_rec_mobile_infer.onnx";
    private const string Keys = "ppocrv5_latin_dict.txt";

    private readonly RapidOcr _ocr = new();
    private readonly SemaphoreSlim _gate = new(1);

    /// <param name="modelsDir">Folder with the four model files (copied to models/ocr next to the app at build).</param>
    public OcrPageReader(string modelsDir)
    {
        if (!ModelsPresent(modelsDir)) throw new FileNotFoundException($"OCR model files missing in {modelsDir}.");
        _ocr.InitModels(Path.Combine(modelsDir, DetModel), Path.Combine(modelsDir, ClsModel), Path.Combine(modelsDir, RecModel),
            Path.Combine(modelsDir, Keys), Environment.ProcessorCount);
    }

    /// <summary>Default folder of the model files: models/ocr next to the app.</summary>
    public static string DefaultModelsDir => Path.Combine(AppContext.BaseDirectory, "models", "ocr");

    public static bool ModelsPresent(string modelsDir) =>
        new[] { DetModel, ClsModel, RecModel, Keys }.All(f => File.Exists(Path.Combine(modelsDir, f)));

    public string Model => ModelName;

    public async Task<PageTranscript> ReadPageAsync(byte[] jpeg, CancellationToken ct)
    {
        await _gate.WaitAsync(ct);
        try
        {
            return await Task.Run(() =>
            {
                using var bitmap = SKBitmap.Decode(jpeg) ?? throw new InvalidDataException("Not an image.");
                var side = Math.Max(bitmap.Width, bitmap.Height);
                // Read at the size the pipeline prepared (Booklet:PageMaxSide); the reader would otherwise shrink it.
                var options = RapidOcrOptions.Default with { ImgResize = side, MaxSideLen = side };
                var result = _ocr.Detect(bitmap, options, ct);
                var blocks = result.TextBlocks
                    .Where(b => b.BoxPoints is { Length: > 0 })
                    .Select(b => new OcrBlock(b.Text ?? "",
                        b.BoxPoints.Min(p => p.X), b.BoxPoints.Min(p => p.Y), b.BoxPoints.Max(p => p.X), b.BoxPoints.Max(p => p.Y),
                        b.CharScores is { Length: > 0 } s ? s.Min() : 0))
                    .ToList();
                return OcrLayout.ToTranscript(blocks, bitmap.Width, bitmap.Height);
            }, ct);
        }
        finally
        {
            _gate.Release();
        }
    }

    public Task<RowTranscript> ReadRowAsync(byte[] jpeg, CancellationToken ct) =>
        throw new NotSupportedException("The OCR reader reads whole pages only; keep Booklet:SecondPass off.");

    public void Dispose()
    {
        _ocr.Dispose();
        _gate.Dispose();
    }
}
