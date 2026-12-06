using VaccNav.Engine.Catalog;

namespace VaccNav.Engine.Rules;

/// <summary>
/// Deterministic vaccination rules. Every path cites the passage it rests on (rules/passages.json); where the rules
/// do not decide, the answer is "I don't know" with a pointer to the document. Drafted from the official documents,
/// not yet reviewed by a pharmacist.
/// </summary>
public sealed class RulesEngine(RuleData data)
{
    public static IReadOnlyList<string> Vaccines { get; } =
    [
        CoreVaccines.Influenza, CoreVaccines.Covid19, CoreVaccines.Tbe, CoreVaccines.HerpesZoster,
        CoreVaccines.DtpBooster, CoreVaccines.Pneumococcal, CoreVaccines.Meningococcal, CoreVaccines.Rsv,
    ];

    // ---------------------------------------------------------------- one vaccine

    public Evaluation Evaluate(string v, Person p, DoseHistory h, DateOnly today)
    {
        var reasons = new List<Msg>();
        var calc = new List<Msg>();
        var sources = new List<SourceRef>();
        var age = p.Age;
        var last = h.Last;
        var doses = h.Doses;

        Evaluation Res(string status, DateOnly? next = null, DateOnly? latest = null) => new(status, reasons, calc, sources, next, latest);
        Evaluation Stop(string key, string status, params SourceRef[] refs)
        {
            reasons.Add(new Msg(key));
            sources.AddRange(refs);
            return Res(status);
        }
        void Cites(params string[] keys) => sources.AddRange(keys.Select(data.Cite));
        Msg Verdict(bool due) => M("k.today", ("t", Iso(today)), ("r", due ? "k.due" : "k.notdue"));

        // Hard stops from the KLV commentary (D03): a doctor decides.
        if (age < 16) return Stop("r.young", Status.Doctor, data.Cite("national.minAge"));
        if (h.Unknown) return Stop("r.hist", Status.Doctor, data.Cite("national.noRecord"));
        if (p.Pregnant) return Stop("r.preg", Status.Doctor, data.Cite("national.pregnancy"));
        if (p.Immunodeficient) return Stop("r.imm", Status.Doctor, data.Cite("national.immuno"));

        switch (v)
        {
            case CoreVaccines.Meningococcal:
            {
                // MenACWY and MenB are recommended at 11-15 and caught up until the 20th birthday (D01 p. 14, 19).
                // From 20 only for specific medical risk factors (no spleen, complement deficiency ...) or exposure
                // (laboratory, travel) (D01 p. 25, chapter 3.1 f). A general "chronic condition" does not tell these
                // apart, so it is not asked; the answer names them and says a doctor assesses them.
                if (age >= 20) return Stop("r.menAdult", Status.NotDue, data.Cite("men.catchUp"), data.Cite("men.risk"));
                Cites("men.adolescent", "men.catchUp", "men.scheduleAcwy", "men.scheduleB");
                // The last day of the catch-up window is the day before the 20th birthday (exact only with the birth date).
                DateOnly? until = p.Birthdate is { } bd ? bd.AddYears(20).AddDays(-1) : null;
                calc.Add(M("k.age", ("a", age)));
                calc.Add(until is { } u ? M("k.menUntil", ("d", Iso(u))) : new Msg("k.menUntilAge"));
                if (doses == 0)
                {
                    calc.Add(Verdict(true));
                    reasons.Add(new Msg("r.men0"));
                    return Res(Status.Due, null, until);
                }
                // ACWY (1 dose) and B (2 doses, at least 1 month apart) are separate series: a dose whose serogroup is
                // not known (no product name, "Meningo" only) leaves it open, never guessed.
                var men = h.Entries ?? [];
                if (men.Count == 0 || men.Any(e => e.Serogroup is null))
                {
                    reasons.Add(M("r.menPrev", ("n", doses)));
                    return Res(Status.Unknown, null, until);
                }
                // Doses before the 11th birthday do not count: the doses are recommended at 11-15 "whether or not
                // already vaccinated as a toddler" (D01 p. 14). Without the birth date the age at a dose is one of two values.
                bool? From11(DateOnly d)
                {
                    if (p.Birthdate is { } born) return AgeOn(born, d) >= 11;
                    var y = FullYearsBetween(d, today);
                    return age - y - 1 >= 11 ? true : age - y < 11 ? false : null;
                }
                var unclear = men.Where(e => From11(e.Date!.Value) is null).OrderBy(e => e.Date).FirstOrDefault();
                if (unclear is { Date: { } ud })
                {
                    var y = FullYearsBetween(ud, today);
                    reasons.Add(M("r.menAge11", ("l", Iso(ud)), ("g1", age - y - 1), ("g2", age - y)));
                    return Res(Status.Unknown, null, until);
                }
                // Counted per serogroup: valid doses from age 11; a MenB dose less than 1 month after the previous one
                // does not count. The number of doses can be larger than the dated doses (count entered at the counter).
                (List<DateOnly> Valid, int Total, int Dated) Series(string g, int minMonths)
                {
                    var rows = men.Where(e => e.Serogroup == g).OrderBy(e => e.Date).ToList();
                    var valid = new List<DateOnly>();
                    foreach (var d in rows.Select(e => e.Date!.Value).Where(d => From11(d) == true))
                    {
                        if (valid.Count == 0 || d >= valid[^1].AddMonths(minMonths)) valid.Add(d);
                    }
                    var total = rows.Count == 0 ? 0 : Math.Max(rows.Count, rows.Max(e => e.Dose ?? 1));
                    return (valid, total, rows.Count);
                }
                var acwy = Series(Serogroups.Acwy, 0);
                var menB = Series(Serogroups.B, 1);
                calc.Add(M("k.menAcwy", ("n", acwy.Valid.Count)));
                calc.Add(M("k.menB", ("n", menB.Valid.Count)));
                // ACWY needs one dose and the last dose is the latest, so undated earlier doses never change it.
                // MenB needs two: with only the last date known, the earlier dose's age and interval are open.
                if (menB.Valid.Count < 2 && menB.Total > menB.Dated && menB.Valid.Count > 0)
                {
                    reasons.Add(M("r.menDates", ("n", menB.Total)));
                    return Res(Status.Unknown, null, until);
                }
                var acwyDue = acwy.Valid.Count == 0;
                DateOnly? bNext = menB.Valid.Count == 1 ? menB.Valid[0].AddMonths(1) : null;
                var bDue = menB.Valid.Count == 0 || bNext <= today;
                if (bNext is { } bn) calc.Add(M("k.menBNext", ("l", Iso(menB.Valid[0])), ("d", Iso(bn))));
                calc.Add(Verdict(acwyDue || bDue));
                if (acwyDue) reasons.Add(new Msg("r.menAcwyDue"));
                if (menB.Valid.Count == 0) reasons.Add(new Msg("r.menB0"));
                else if (bNext is { } d1) reasons.Add(M("r.menB1", ("d1", Iso(d1))));
                if (!acwyDue) reasons.Add(new Msg("r.menAcwyDone"));
                if (menB.Valid.Count >= 2) reasons.Add(new Msg("r.menBDone"));
                return Res(acwyDue || bDue ? Status.Due : Status.NotDue, bNext, until);
            }

            case CoreVaccines.Rsv:
                // RSV bulletin (D05 p. 6): all from 75; 65-74 with high risk and 18-64 with very high risk (Table 3).
                if (age >= 75)
                {
                    return doses >= 1
                        ? Stop("r.rsvDone", Status.NotDue, data.Cite("rsv.single"), data.Cite("rsv.duration"))
                        : Stop("r.rsv0", Status.Due, data.Cite("rsv.age"), data.Cite("rsv.single"));
                }
                if (p.Chronic)
                {
                    // Only specific conditions count (Table 3); a general "chronic condition" is not enough to decide.
                    return Stop("r.rsvRisk", Status.Unknown,
                        data.Cite(age >= 65 ? "rsv.risk" : "rsv.veryHighRisk"), data.Pointer("D05", 6));
                }
                return Stop("r.nogrp", Status.NotDue, data.Cite("rsv.age"));

            case CoreVaccines.DtpBooster:
            {
                if (last is not { } l) return Stop("r.nodate", Status.Unknown);
                // Boosters assume a complete primary series (at least 3 doses). Fewer documented and not confirmed:
                // catching up the primary series needs a medical assessment (D03 p. 4).
                if (doses < 3 && !p.DtpPrimaryComplete)
                {
                    return Stop("r.dtpPrimary", Status.Doctor, data.Cite("dtp.senior"), data.Cite("national.primaryCatchUp"));
                }
                // The interval depends on the age when the last dose was given, not on today's age.
                // With the birth date that age is exact; without it, it is one of two values.
                var elapsed = FullYearsBetween(l, today);
                int[] ageAtDose = p.Birthdate is { } born
                    ? [AgeOn(born, l), AgeOn(born, l)]
                    : [age - elapsed - 1, age - elapsed];
                var bands = ageAtDose.Select(DtpBand).ToArray();
                Cites("dtp.interval");
                calc.Add(M("k.age", ("a", age)));
                calc.Add(p.Birthdate is { } b
                    ? M("k.ageAtDoseBirth", ("l", Iso(l)), ("b", Iso(b)), ("g", ageAtDose[0]))
                    : M("k.ageAtDose", ("l", Iso(l)), ("e", elapsed), ("g1", ageAtDose[0]), ("g2", ageAtDose[1])));
                if (bands[0] != bands[1])
                {
                    reasons.Add(M("r.tdAmbiguous", ("g1", ageAtDose[0]), ("g2", ageAtDose[1]), ("b1", $"k.band{bands[0]}"), ("b2", $"k.band{bands[1]}")));
                    return Res(Status.Unknown);
                }
                if (bands[0] == "Child")
                {
                    // Last dose in childhood: the next booster is the one at 25; missed boosters are not repeated.
                    var dueAt25 = age >= 25;
                    Cites("dtp.age25", "dtp.noCatchUp");
                    calc.Add(new Msg("k.childNext"));
                    calc.Add(Verdict(dueAt25));
                    reasons.Add(new Msg("r.td25"));
                    return Res(dueAt25 ? Status.Due : Status.NotDue);
                }
                if (bands[0] == "Senior") Cites("dtp.senior");
                var n = bands[0] == "Adult" ? 20 : 10;
                var next = l.AddYears(n);
                var due = next <= today;
                if (due) Cites("dtp.noCatchUp");
                calc.Add(M("k.interval", ("n", n), ("b", $"k.band{bands[0]}")));
                calc.Add(M("k.add", ("l", Iso(l)), ("n", n), ("d", Iso(next))));
                calc.Add(Verdict(due));
                reasons.Add(M("r.td", ("n", n), ("d", Iso(next))));
                return Res(due ? Status.Due : Status.NotDue, next);
            }

            case CoreVaccines.Tbe:
            {
                // All of Switzerland except Ticino is a TBE risk area. For a pharmacy in Ticino, exposure decides.
                if (p.Canton == "TI") return Stop("r.tbeTicino", Status.Unknown, data.Cite("tbe.area"), data.Cite("tbe.recommended"));
                Cites("tbe.area", "tbe.recommended");
                if (doses < 3)
                {
                    Cites("tbe.schedule");
                    // Schedule 0, 1 and 6-12 months: dose 2 one month after dose 1, dose 3 6-12 months after dose 1.
                    var dates = h.Dates ?? [];
                    if (doses == 1 && last is { } d1)
                    {
                        var from = d1.AddMonths(1);
                        var due2 = from <= today;
                        calc.Add(M("k.tbeDose2", ("l", Iso(d1)), ("d", Iso(from))));
                        calc.Add(Verdict(due2));
                        reasons.Add(M("r.fdose2", ("d", Iso(from))));
                        return Res(due2 ? Status.Due : Status.NotDue, from);
                    }
                    if (doses == 2 && dates.Count >= 2)
                    {
                        var first = dates[0];
                        var (from, to) = (first.AddMonths(6), first.AddMonths(12));
                        var due3 = from <= today;
                        calc.Add(M("k.tbeDose3", ("f", Iso(first)), ("d1", Iso(from)), ("d2", Iso(to))));
                        calc.Add(Verdict(due3));
                        reasons.Add(M("r.fdose3", ("d1", Iso(from)), ("d2", Iso(to))));
                        return Res(due3 ? Status.Due : Status.NotDue, from, to);
                    }
                    reasons.Add(M(doses == 0 ? "r.fstart" : "r.fcatch", ("n", doses)));
                    return Res(Status.Due);
                }
                if (last is not { } l) return Stop("r.nodate", Status.Unknown);
                Cites("tbe.booster");
                var next = l.AddYears(10);
                var due = next <= today;
                calc.Add(M("k.age", ("a", age)));
                calc.Add(new Msg("k.intervalTbe"));
                calc.Add(M("k.add", ("l", Iso(l)), ("n", 10), ("d", Iso(next))));
                calc.Add(Verdict(due));
                reasons.Add(M("r.fb", ("d", Iso(next))));
                return Res(due ? Status.Due : Status.NotDue, next);
            }

            case CoreVaccines.Influenza:
            {
                if (age < 65 && !p.Chronic) return Stop("r.nogrp", Status.NotDue, data.Cite("influenza.age"));
                Cites(age >= 65 ? "influenza.age" : "influenza.risk", "influenza.repeat");
                reasons.Add(new Msg("r.grp"));
                if (last is not { } l) return Res(Status.Due);
                // The documents say "every year", but not when a season starts: 1 September is our assumption.
                var start = SeasonStart(today);
                var thisSeason = l >= start;
                calc.Add(M("k.seasonStart", ("d", Iso(start))));
                calc.Add(M(thisSeason ? "k.fluThisSeason" : "k.fluEarlier", ("l", Iso(l))));
                calc.Add(Verdict(!thisSeason));
                if (thisSeason) reasons.Add(M("r.season", ("d", Iso(l))));
                reasons.Add(new Msg("r.seasonAssumption"));
                return Res(thisSeason ? Status.NotDue : Status.Due);
            }

            case CoreVaccines.Covid19:
            {
                if (age < 65)
                {
                    return p.Chronic
                        ? Stop("r.covidRisk", Status.Unknown, data.Cite("covid19.age"))
                        : Stop("r.nogrp", Status.NotDue, data.Cite("covid19.age"));
                }
                Cites("covid19.age", "covid19.interval");
                reasons.Add(new Msg("r.covidAge"));
                if (last is not { } l) return Res(Status.Due);
                // One dose, at the earliest six months after the last one.
                var from = l.AddMonths(6);
                var due = from <= today;
                calc.Add(M("k.age", ("a", age)));
                calc.Add(M("k.covid", ("l", Iso(l)), ("d", Iso(from))));
                calc.Add(Verdict(due));
                reasons.Add(M(due ? "r.covidDue" : "r.covidWait", ("d", Iso(from))));
                return Res(due ? Status.Due : Status.NotDue, from);
            }

            case CoreVaccines.HerpesZoster:
            {
                if (age < 65)
                {
                    return p.Chronic
                        ? Stop("r.zRisk", Status.Unknown, data.Cite("zoster.age"), data.Pointer("D01", 24))
                        : Stop("r.nogrp", Status.NotDue, data.Cite("zoster.age"));
                }
                Cites("zoster.age", "zoster.schedule");
                if (doses >= 2) return Stop("r.z2", Status.NotDue);
                if (doses == 1)
                {
                    if (last is not { } l) return Stop("r.nodate", Status.Unknown);
                    var from = l.AddMonths(2);
                    var due = from <= today;
                    calc.Add(M("k.age", ("a", age)));
                    calc.Add(M("k.zoster", ("l", Iso(l)), ("d1", Iso(from))));
                    calc.Add(Verdict(due));
                    reasons.Add(M("r.z1", ("d1", Iso(from))));
                    return Res(due ? Status.Due : Status.NotDue, from);
                }
                return Stop("r.z0", Status.Due);
            }

            case CoreVaccines.Pneumococcal:
                if (age < 65)
                {
                    return p.Chronic
                        ? Stop("r.pRisk", Status.Unknown, data.Cite("pneumo.under65"), data.Pointer("D01", 26))
                        : Stop("r.nogrp", Status.NotDue, data.Cite("pneumo.under65"));
                }
                Cites("pneumo.age");
                // Whether a further dose is needed depends on which vaccine was given before (PCV13, PCV15, PPV23 ...).
                return doses >= 1
                    ? Stop("r.pPrev", Status.Unknown, data.Cite("pneumo.previous"))
                    : Stop("r.p0", Status.Due, data.Cite("pneumo.none"));

            default:
                throw new ArgumentOutOfRangeException(nameof(v), v, "Not a core vaccine");
        }
    }

    // ---------------------------------------------------------------- pharmacy permission (cantonal table)

    /// <summary>May this pharmacy give the vaccine? Real cantonal table; cantonal text prevails over pharmaSuisse.</summary>
    public PharmacyDecision Pharmacy(string v, Person p, DoseHistory h)
    {
        if (p.Age < 16) return new PharmacyDecision(false, [new Msg("r.young")], []);
        var canton = data.Canton(p.Canton);
        if (canton is null) return new PharmacyDecision(null, [new Msg("c.unk")], []);
        var rule = canton.Vaccines[v];
        var sources = CantonSources(canton, v);
        var msgs = new List<Msg>();
        bool ok;
        if (rule.Permission == "not_in_cantonal_list")
        {
            ok = false;
            msgs.Add(new Msg("c.notList"));
        }
        else if (rule.Permission == "follow_up_doses_only")
        {
            ok = h.Doses >= 1;
            msgs.Add(new Msg(ok ? "c.followUpOk" : "c.followUpFirst"));
        }
        else if (p.Autoimmune && canton.Excludes.Contains(RuleData.Exclusion.Autoimmune))
        {
            // R6.3: the canton's general conditions exclude autoimmune disease (ZH, AR, SG).
            ok = false;
            msgs.Add(new Msg("c.autoimmune"));
        }
        else if (rule.MinAge is { } min && p.Age < min)
        {
            ok = false;
            msgs.Add(M("c.min", ("m", min)));
        }
        else
        {
            ok = true;
            msgs.Add(M("c.ok", ("m", rule.MinAge ?? 16)));
        }
        if (rule.SourcesDiffer) msgs.Add(new Msg("c.differs"));
        return new PharmacyDecision(ok, msgs, sources);
    }

    /// <summary>What the canton's general conditions exclude (R6.3), e.g. "autoimmune" in ZH, AR, SG.</summary>
    public IReadOnlySet<string> CantonExclusions(string canton) =>
        data.Canton(canton)?.Excludes ?? new HashSet<string>();

    // ---------------------------------------------------------------- special situations (R6.1)

    /// <summary>
    /// Pharmacy or doctor for a special situation (KLV commentary D03 p. 4). Live vaccines, post-exposure vaccination
    /// and mpox always need a doctor. Tetanus prophylaxis after an injury: the hard stops and an incomplete primary series
    /// need a doctor; with a complete series the sources differ (D03 allows the pharmacy, D02 asks for a doctor's order),
    /// so both passages are shown and a doctor is needed.
    /// </summary>
    public SituationResult EvaluateSituation(string s, Person p, IReadOnlyList<HistoryEntry> entries, bool noRecord, DateOnly today)
    {
        var reasons = new List<Msg>();
        var sources = new List<SourceRef>();
        IReadOnlyList<CantonSource> canton = [];
        SituationResult Res(bool? ok) => new(s, ok, reasons, sources, canton);
        SituationResult Doctor(string key, params SourceRef[] refs)
        {
            reasons.Add(new Msg(key));
            sources.AddRange(refs);
            return Res(false);
        }

        switch (s)
        {
            case Situation.Live:
                reasons.Add(new Msg("s.live"));
                sources.Add(data.Cite("national.live"));
                // ZH and AR also exclude live vaccines in their cantonal conditions: shown as a second source.
                if (data.Canton(p.Canton) is { } c && c.Excludes.Contains(RuleData.Exclusion.Live))
                {
                    reasons.Add(new Msg("c.live"));
                    canton = CantonSources(c, CoreVaccines.DtpBooster);
                }
                return Res(false);
            case Situation.PostExposure:
                return Doctor("s.postExposure", data.Cite("national.postExposure"));
            case Situation.Mpox:
                return Doctor("s.mpox", data.Cite("national.mpox"));
            case Situation.TetanusInjury:
                break;
            default:
                throw new ArgumentOutOfRangeException(nameof(s), s, "Not a situation");
        }

        // Tetanus after an injury: the same hard stops as every vaccination, then the primary series.
        if (p.Age < 16) return Doctor("r.young", data.Cite("national.minAge"));
        if (noRecord) return Doctor("r.hist", data.Cite("national.noRecord"));
        if (p.Pregnant) return Doctor("r.preg", data.Cite("national.pregnancy"));
        if (p.Immunodeficient) return Doctor("r.imm", data.Cite("national.immuno"));

        var rows = entries.Where(e => e.Vaccine == CoreVaccines.DtpBooster && e.Date is not null && e.Date <= today).ToList();
        var doses = rows.Count > 0 ? Math.Max(rows.Count, rows.Max(r => r.Dose ?? 1)) : 0;
        if (doses < 3 && !p.DtpPrimaryComplete)
            return Doctor("s.tetanusNoPrimary", data.Cite("national.tetanusInjury"), data.Cite("national.primaryCatchUp"));

        // Sources differ: the KLV commentary (D03 p. 4) lets the pharmacy give it without a doctor's order, the
        // reference document in force from 1 January 2027 (D02 p. 4) lists it "nach ärztlicher Anordnung". Both are
        // official and no precedence rule of the data pack decides between them, so both passages are shown and the
        // answer is the one that is safe either way: a doctor is needed.
        reasons.Add(M("s.tetanusDiffers", ("n", doses)));
        sources.Add(data.Cite("national.tetanusInjury"));
        sources.Add(data.Cite("klv.tetanusInjury"));
        return Res(false);
    }

    private static CantonSource[] CantonSources(RuleData.CantonRow canton, string v)
    {
        var rule = canton.Vaccines[v];
        return [new(rule.Source.Title, rule.Source.Url, rule.Source.Date, rule.Note, canton.GeneralConditions, rule.PharmaSuisse, rule.SourcesDiffer)];
    }

    /// <summary>
    /// Basic insurance (OKP) coverage. Only what a source states explicitly is answered: the age-based indications
    /// of the reference document (D02, KLV Art. 12a, version of 1 January 2027) and RSV (not covered for adults).
    /// Risk-group indications list specific conditions, so they point to the reference document instead. With a hard
    /// stop (under 16, pregnancy, immunodeficiency) a doctor decides, so nothing is said about coverage either.
    /// </summary>
    public Coverage CoverageFor(string v, Person p)
    {
        if (v == CoreVaccines.Rsv) return p.Pregnant ? new Coverage("cov.check") : new Coverage("cov.rsvNotCovered", data.Cite("rsv.notCovered"));
        if (p.Age < 16 || p.Pregnant || p.Immunodeficient) return new Coverage("cov.check");
        var age = p.Age;
        var key = v switch
        {
            CoreVaccines.Influenza when age >= 65 => "cov.flu65",
            CoreVaccines.Covid19 when age >= 65 => "cov.covid65",
            CoreVaccines.HerpesZoster when age >= 65 => "cov.zoster65",
            CoreVaccines.Pneumococcal when age >= 65 => "cov.pneumo65",
            // The whole of Switzerland except Ticino is a risk area; in Ticino it depends on where the person goes.
            CoreVaccines.Tbe when p.Canton != "TI" => "cov.tbe",
            CoreVaccines.DtpBooster => age <= 24 ? "cov.dtp16" : age <= 64 ? "cov.dtp25" : "cov.dtp65",
            CoreVaccines.Meningococcal when age <= 19 => "cov.men",
            _ => null,
        };
        if (key is null) return new Coverage("cov.check");
        var msg = key.StartsWith("cov.dtp", StringComparison.Ordinal) ? "cov.dtp" : key;
        return new Coverage(msg, data.Cite(key));
    }

    /// <summary>Booklet-style status per vaccine (Part B wording).</summary>
    public static string BookletLabel(string v, Evaluation r)
    {
        var k = r.Reasons.Count > 0 ? r.Reasons[0].Key : "";
        var label =
            k is "r.norule" or "r.covidRisk" or "r.pRisk" or "r.zRisk" or "r.rsvRisk" ? Label.NoRule
            : k is "r.nogrp" or "r.menAdult" ? Label.NotApplicable
            // A series still to complete: catch-up when the missing dose is due; when it is still in the future the
            // person is up to date for now (R3: "the next dose of an ongoing series is in the future").
            : k is "r.fcatch" or "r.fstart" or "r.fdose2" or "r.fdose3" or "r.z0" or "r.z1" or "r.p0" or "r.rsv0" or "r.men0"
                or "r.menAcwyDue" or "r.menB0" or "r.menB1"
                ?r.Status == Status.Due ? Label.CatchUp : Label.UpToDate
            : r.Status == Status.Due ? Label.Booster
            : r.Status == Status.NotDue ? Label.UpToDate
            : r.Status == Status.Doctor ? Label.Doctor
            : Label.Missing;
        return label == Label.Booster && v is CoreVaccines.Influenza or CoreVaccines.Covid19 ? Label.Seasonal : label;
    }

    // ---------------------------------------------------------------- whole person

    /// <summary>
    /// Assess all vaccines from the history list. A vaccine without any entry counts as "information missing"
    /// (never guessed), unless the answer does not depend on the history or the pharmacist confirmed it was never given.
    /// </summary>
    public IReadOnlyList<Assessment> AssessAll(Person p, IReadOnlyList<HistoryEntry> entries, IReadOnlyCollection<string> none, bool noRecord, DateOnly today) =>
        Vaccines.Select(v =>
        {
            var rows = entries.Where(e => e.Vaccine == v && e.Date is not null && e.Date <= today)
                .OrderByDescending(e => e.Date).ToList();
            var doses = rows.Count > 0 ? Math.Max(rows.Count, rows.Max(r => r.Dose ?? 1)) : 0;
            var last = rows.FirstOrDefault()?.Date;
            var history = new DoseHistory(noRecord, last, doses, rows.Select(r => r.Date!.Value).Order().ToList(), rows);
            var result = Evaluate(v, p, history, today);
            var pharmacy = Pharmacy(v, p, history);
            var label = BookletLabel(v, result);
            IReadOnlyList<Msg> reasons = result.Reasons;

            if (rows.Count == 0 && !noRecord && !none.Contains(v))
            {
                string[] independent = ["r.nogrp", "r.norule", "r.young", "r.preg", "r.imm", "r.covidRisk", "r.pRisk", "r.zRisk", "r.rsvRisk", "r.menAdult", "r.tbeTicino"];
                if (!independent.Contains(reasons.Count > 0 ? reasons[0].Key : ""))
                {
                    if (v is CoreVaccines.Influenza or CoreVaccines.Covid19)
                    {
                        reasons = [.. reasons, new Msg("r.noSeasonEntry")];
                    }
                    else
                    {
                        label = Label.Missing;
                        reasons = [new Msg("r.noEntry")];
                    }
                }
            }

            // "I don't know" always says where to check (R4.5): GP practice or previous vaccination site for the
            // history, Infovac for expert information. A pending question (r.ask) is answered by the person instead.
            IReadOnlyList<SourceRef> sources = result.Sources;
            if (label is Label.Missing or Label.NoRule && reasons[0].Key != "r.ask")
            {
                reasons = [.. reasons, new Msg("r.whereToCheck")];
                sources = [.. sources, data.Pointer("L01", 0)];
            }

            // Something to do today only if it is due now (a second shingles dose in two months is not).
            var actionable = label is Label.Booster or Label.Seasonal or Label.CatchUp && result.Status == Status.Due;
            // Missing information wins: without the history a "doctor" result would be a guess.
            var group =
                label is Label.Missing or Label.NoRule ? Group.Missing
                : label == Label.Doctor || result.Status == Status.Doctor || (actionable && pharmacy.Ok == false) ? Group.Doctor
                : actionable ? Group.Today
                : Group.Done;
            return new Assessment(v, CoverageFor(v, p), label, group, reasons, result.Calc, sources, result.Next,
                result.Latest, pharmacy, actionable, doses, last);
        }).ToList();

    /// <summary>Hard stops that apply to every vaccine, shown as one banner.</summary>
    public static IReadOnlyList<Msg> HardStops(Person p, bool noRecord)
    {
        var stops = new List<Msg>();
        if (p.Age < 16) stops.Add(new Msg("r.young"));
        if (noRecord) stops.Add(new Msg("r.hist"));
        if (p.Pregnant) stops.Add(new Msg("r.preg"));
        if (p.Immunodeficient) stops.Add(new Msg("r.imm"));
        return stops;
    }

    /// <summary>
    /// Assess with risk checks that may not have been asked yet (<paramref name="open"/>). Every combination of the
    /// open answers is evaluated; a vaccine whose result is the same either way gets that result, otherwise it shows
    /// the open questions that would change it. Nothing is assumed.
    /// </summary>
    public AssessResult Assess(Person p, IReadOnlyList<string> open, IReadOnlyList<HistoryEntry> entries, IReadOnlyCollection<string> none, bool noRecord, DateOnly today,
        IReadOnlyList<string>? situations = null)
    {
        situations ??= [];
        // Combination 0 answers every open question with "no".
        var persons = Enumerable.Range(0, 1 << open.Count).Select(n =>
        {
            var person = p;
            for (var i = 0; i < open.Count; i++) person = person.With(open[i], ((n >> i) & 1) == 1);
            return person;
        }).ToList();
        var runs = persons.Select(person => AssessAll(person, entries, none, noRecord, today)).ToList();

        var asked = new HashSet<string>(StringComparer.Ordinal);
        // Same for each situation: an open question is asked only if its answer changes pharmacy or doctor.
        var situationResults = situations.Select(s =>
        {
            var all = persons.Select(person => EvaluateSituation(s, person, entries, noRecord, today)).ToList();
            var sigs = all.Select(r => r.Ok).ToList();
            if (sigs.All(o => o == sigs[0])) return all[0];
            var matters = open.Where((_, bit) => sigs.Where((o, n) => o != sigs[n ^ (1 << bit)]).Any()).ToList();
            asked.UnionWith(matters);
            return all[0] with { Ok = null, Reasons = matters.Select(f => M("r.ask", ("q", $"k.q_{f}"))).ToList() };
        }).ToList();

        var results = Vaccines.Select((_, i) =>
        {
            var sigs = runs.Select(r => Signature(r[i])).ToList();
            if (sigs.All(s => s == sigs[0])) return runs[0][i];
            // A question matters if flipping only that answer changes the result for some combination.
            var matters = open.Where((_, bit) => sigs.Where((s, n) => s != sigs[n ^ (1 << bit)]).Any()).ToList();
            asked.UnionWith(matters);
            return runs[0][i] with
            {
                Label = Label.Missing,
                Group = Group.Missing,
                Actionable = false,
                Next = null,
                Latest = null,
                Calc = [],
                Reasons = matters.Select(f => M("r.ask", ("q", $"k.q_{f}"))).ToList(),
            };
        }).ToList();

        return new AssessResult(results, RiskFlags.All.Where(asked.Contains).ToList(), HardStops(p, noRecord), situationResults,
            Notes(results));
    }

    /// <summary>
    /// General notes for the visit. "Together" only when at least two vaccines can be given here today: none of the eight
    /// core vaccines is a live vaccine (live vaccines are a special situation that needs a doctor), so the rule for
    /// different and inactivated vaccines applies (D01 p. 43). Side effects always, for the patient sheet.
    /// </summary>
    private IReadOnlyList<Note> Notes(IReadOnlyList<Assessment> results)
    {
        var notes = new List<Note>();
        if (results.Count(r => r.Group == Group.Today) >= 2)
            notes.Add(new Note(NoteKey.Together, [data.Cite("general.together"), data.Cite("general.inactivated")]));
        notes.Add(new Note(NoteKey.SideEffects, [data.Cite("general.sideEffects")]));
        return notes;
    }

    /// <summary>
    /// What a question can change. The pharmacy permission counts only when there is something to give today: an
    /// autoimmune disease (excluded in ZH, AR, SG) is not asked for a vaccine that is up to date anyway.
    /// </summary>
    private static string Signature(Assessment a) => $"{a.Label}|{a.Group}|{a.Next}|{(a.Actionable ? a.Pharmacy.Ok : null)}";

    // ---------------------------------------------------------------- helpers

    private static Msg M(string key, params (string Name, object Value)[] ps) =>
        new(key, ps.ToDictionary(x => x.Name, x => x.Value));

    private static string Iso(DateOnly d) => d.ToString("yyyy-MM-dd");

    /// <summary>Age in full years on a given day (a birthday on 29 February counts from 1 March in other years).</summary>
    public static int AgeOn(DateOnly birth, DateOnly day) => FullYearsBetween(birth, day);

    private static int FullYearsBetween(DateOnly from, DateOnly to)
    {
        var years = to.Year - from.Year;
        if (to.Month < from.Month || (to.Month == from.Month && to.Day < from.Day)) years--;
        return years;
    }

    /// <summary>dT age bands from the vaccination plan: under 16, 16-24 (10 y), 25-64 (20 y), 65+ (10 y).</summary>
    private static string DtpBand(int ageAtDose) =>
        ageAtDose < 16 ? "Child" : ageAtDose <= 24 ? "Young" : ageAtDose <= 64 ? "Adult" : "Senior";

    /// <summary>Assumption (not from a source): the flu season is counted from 1 September.</summary>
    private static DateOnly SeasonStart(DateOnly today) => new(today.Month >= 9 ? today.Year : today.Year - 1, 9, 1);
}
