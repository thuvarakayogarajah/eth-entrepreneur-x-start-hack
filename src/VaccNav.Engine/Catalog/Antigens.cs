namespace VaccNav.Engine.Catalog;

/// <summary>Antigen ids used everywhere (booklet reader, history, rules). Stable strings, never brand names.</summary>
public static class Antigens
{
    public const string Diphtheria = "diphtheria";
    public const string Tetanus = "tetanus";
    public const string Pertussis = "pertussis";
    public const string Polio = "polio";
    public const string Hib = "hib";
    public const string HepatitisA = "hepatitis_a";
    public const string HepatitisB = "hepatitis_b";
    public const string Measles = "measles";
    public const string Mumps = "mumps";
    public const string Rubella = "rubella";
    public const string Varicella = "varicella";
    public const string Influenza = "influenza";
    public const string Covid19 = "covid19";
    public const string Tbe = "tbe";
    public const string HerpesZoster = "herpes_zoster";
    public const string Pneumococcal = "pneumococcal";
    public const string MeningococcalAcwy = "meningococcal_acwy";
    public const string MeningococcalB = "meningococcal_b";
    public const string Rsv = "rsv";
    public const string Hpv = "hpv";
    public const string Cholera = "cholera";
    public const string YellowFever = "yellow_fever";
    public const string Typhoid = "typhoid";
    public const string Rabies = "rabies";
    public const string JapaneseEncephalitis = "japanese_encephalitis";

    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.Ordinal)
    {
        Diphtheria, Tetanus, Pertussis, Polio, Hib, HepatitisA, HepatitisB, Measles, Mumps, Rubella, Varicella,
        Influenza, Covid19, Tbe, HerpesZoster, Pneumococcal, MeningococcalAcwy, MeningococcalB, Rsv, Hpv,
        Cholera, YellowFever, Typhoid, Rabies, JapaneseEncephalitis,
    };

    public static bool IsKnown(string id) => All.Contains(id);
}

/// <summary>The 8 core vaccines of the challenge and the antigens that count for each.</summary>
public static class CoreVaccines
{
    public const string Influenza = "influenza";
    public const string Covid19 = "covid19";
    public const string Tbe = "tbe";
    public const string HerpesZoster = "herpes_zoster";
    public const string DtpBooster = "dtp_booster";
    public const string Pneumococcal = "pneumococcal";
    public const string Meningococcal = "meningococcal";
    public const string Rsv = "rsv";

    /// <summary>Core vaccine id -> antigens of which any one counts as a dose of that vaccine.</summary>
    public static readonly IReadOnlyDictionary<string, IReadOnlySet<string>> AntigensByVaccine =
        new Dictionary<string, IReadOnlySet<string>>(StringComparer.Ordinal)
        {
            [Influenza] = Set(Antigens.Influenza),
            [Covid19] = Set(Antigens.Covid19),
            [Tbe] = Set(Antigens.Tbe),
            [HerpesZoster] = Set(Antigens.HerpesZoster),
            [DtpBooster] = Set(Antigens.Diphtheria, Antigens.Tetanus, Antigens.Pertussis, Antigens.Polio),
            [Pneumococcal] = Set(Antigens.Pneumococcal),
            [Meningococcal] = Set(Antigens.MeningococcalAcwy, Antigens.MeningococcalB),
            [Rsv] = Set(Antigens.Rsv),
        };

    public static IReadOnlyList<string> All { get; } = AntigensByVaccine.Keys.ToArray();

    /// <summary>Core vaccines that a dose with these antigens counts for.</summary>
    public static IEnumerable<string> For(IEnumerable<string> antigens)
    {
        var set = antigens as IReadOnlySet<string> ?? antigens.ToHashSet(StringComparer.Ordinal);
        return AntigensByVaccine.Where(kv => kv.Value.Overlaps(set)).Select(kv => kv.Key);
    }

    private static IReadOnlySet<string> Set(params string[] ids) => new HashSet<string>(ids, StringComparer.Ordinal);
}

/// <summary>
/// Meningococcal serogroups the history keeps apart: ACWY (1 dose) and B (2 doses) are separate series (D01 p. 14),
/// so the meningococcal count alone cannot say whether a person is complete.
/// </summary>
public static class Serogroups
{
    public const string Acwy = "acwy";
    public const string B = "b";

    /// <summary>The serogroup of a meningococcal dose with these antigens; null when it names both or neither (not known).</summary>
    public static string? For(IEnumerable<string> antigens)
    {
        var set = antigens.ToHashSet(StringComparer.Ordinal);
        var acwy = set.Contains(Antigens.MeningococcalAcwy);
        var b = set.Contains(Antigens.MeningococcalB);
        return acwy == b ? null : acwy ? Acwy : B;
    }
}
