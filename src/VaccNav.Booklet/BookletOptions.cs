namespace VaccNav.Booklet;

/// <summary>Settings of the booklet analysis (the transcription itself happens in the mobile app).</summary>
public sealed class BookletOptions
{
    /// <summary>Same antigen again within this many days is flagged for review.</summary>
    public int ShortIntervalDays { get; set; } = 14;
}
