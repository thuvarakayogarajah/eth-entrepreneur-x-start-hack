# Booklet reader (Part B)

The booklet is scanned and transcribed in the **mobile app**; the transcription goes directly from the phone to the
counter browser ([phone-handoff.md](phone-handoff.md)). Everything after that is fixed logic in `src/VaccNav.Booklet`,
compiled into the browser's WebAssembly module (`src/VaccNav.Wasm`, exports `AnalyzeBooklet`, `ConfirmBooklet`,
`BookletProducts`): dates, antigens, plausibility and what needs review. No server is involved.

The earlier reader (photos to a local Ollama vision model) was removed when scanning moved to the phone.

## Analysis

| Step | Code | What happens |
|---|---|---|
| 1. Import | `Phone/PhoneBooklet.cs` | The phone's pages (rows as written: date, product, label, notes, legibility, optional row image) are checked against limits and turned into the analyzer's input. Every entry counts as read once (`SINGLE_PASS`), which is information only: a clean row (legible, date as written, known name, nothing implausible) counts as sure; every doubt has its own flag and goes to the impact check. Accepted risk: a clear-looking misread date is not checked |
| 2. Normalise | `Normalize/DateParser.cs`, `ProductCatalog.cs`, `NoteParser.cs` | Date → value + precision (day/month/year) + candidates; product → antigens via `data/booklet/products.csv`; "1re dose", "1/2", "Booster", "recopié", "lt. Pat" |
| 3. Labels | `Analysis/BookletAnalyzer.cs` | Printed labels win over handwriting; a label that contradicts the handwriting is flagged |
| 4. Plausibility | same | Future date, before birth, date = label EXP, same antigen within 14 days, product vs. page header (hint only), same lot on different dates (info) |
| 5. Impact | same + `IHistoryEvaluator` | For each uncertain entry the rules engine runs with every reading and once without the entry. Same result → `NoImpact` (shown, does not block); different → `ImpactsResult` (in `reviewQueue`, the pharmacist must confirm) |
| 6. Confirm | `BookletConfirmer.cs` | The reviewed entries → `VaccinationHistory` and the doses per core vaccine for the counter, plus problems (missing date, unknown antigen, future date…) |

## Date rules (`Normalize/DateParser.cs`)

Fixed rules, no model: which date a damaged reading means is a decision, and decisions are coded rules (an AI only
reads the booklet). The reader often misses dots and ones, so a date that is not a real date is not a warning: the
closest real date is taken and shown as information ("read as 20.10.2025"). Only a real tie (several dates equally
close) is asked, as one-tap choices. Three stages, each only when the one before found no date:

| Stage | What | Examples | Flag |
|---|---|---|---|
| 1. As written | Swiss order day.month.year. Separators `. / - , : ;` and spaces (repeated or spaced; both signs or both spaces). Roman months, ISO year-first, month names (de/fr/it/en), month.year, year, flu season. Two-digit years take the century that puts the date between birthdate and today; when both fit (birthdate unknown), yy up to this year's two digits is 20yy, above it 19yy. Four digits alone are a year only if they are a year of the person's life ("1977"), otherwise d.m.yy ("2586" → 02.05.1986). A `/` mixed with dots may be a `1`. `?` = illegible character: day → month precision, month → year precision, one year digit → every year in range (at most 6). Two dates in one field → both offered | "28.5.93" → 1993; "19/1.16" → 19.01. or 19.11.2016; "14.V.84"; "2015-05-14"; "1er mai 2015"; "2015/16" → 2015 or 2016; "?.06.2013" → 06.2013 | `DATE_AMBIGUOUS`, `DATE_PARTIAL` |
| 2. Look-alikes | In a word with digits, letter runs of one or two letters and signs read as the digits they resemble (O/D/Q→0, I/l/i/|/!→1, Z→2, S/$→5, G/b→6, T→7, B/&→8, g/q→9); `% # *` → `?`. Longer words ("Boostrix", "Mai") stay | "22.6.OS" → 22.06.2005; "03.11.20%5" → 2005, 2015 or 2025 (never 03.11.2020) | `DATE_CORRECTED` (info) |
| 3. Best fit | Only digits and separators (at least four digits), no real date as written (also "31.02.2010", "2030.25"). A dot and a "1" are both a short stroke: the text is edited with the cheapest slips that give a d.m.y date between birth (or 110 years ago) and today. A lost dot costs 4, a lost dot with a "1" beside it 5, a lone lost "1", a "1" ↔ "." swap or a look-alike digit (1/7, 1/4, 1/3, 3/8, 5/6, 6/8, 0/8, 0/6, 4/9, 2/7) 6; odd zero padding ("05.1") +1; at most 10. Six digits are dd.mm.yy, four d.m.yy. The single cheapest date is taken; several at the same cost are offered as choices. A trailing separator ("13.02.") means the year is missing: not rebuilt | "2030.25" → 20.10.2025 (no 30th month); "201025" → 20.10.2025; "4.13.21" → 04.11.2021; "2910.24" → 29.10.2024; "1312-2004" → 13.12.2004; "10881" → 10.08.1981; "51.93" → 05.01.1993; "31.02.2010" → 11.02. or 31.07.2010 (asked) | `DATE_REGROUPED` (info), `DATE_AMBIGUOUS` on a tie |

Digits or short letter runs glued to a date that fits ("03.11.20%5", "1312-2004") mean part of it was not understood:
the part that fits is never taken alone. "ca." / "env." / "~" / "etwa" keep the date and add `DATE_APPROXIMATE`; "vor
2000" / "avant 1990" is a bound, not a date (missing). A dose note before the date ("1/2 12.09.2026") is not a date.

A corrected or rebuilt date with one best fit is information only (`Flags.InfoOnly`): the entry is not asked for it.
Accepted risk, decided for speed at the counter: when the closest fit is not the written date (B1 "5.11.93" read as
"51.93" gives 05.01.1993), it is not checked; the reading and the note "read as …" stay visible in the list. A tie
(`DATE_AMBIGUOUS`) goes through the impact check over all its dates and is offered as one-tap date buttons in the row.
A birthdate that needed stage 2 or 3, or is approximate, is `needs_review`.

On the 13 broken dates the RapidOCR test reader produced for B1–B4 (not counting "9.06.2013" for "?.06.2013", which
looks valid): 7 now give the right date alone, 5 a short list that contains it, 1 stays missing ("13.02."), none is
wrong. The two century questions ("29.5.21" without a birthdate) now give 2021.

Product rules: the reader is usually right about names, so the pharmacist is asked only when really unsure. Exact match on word groups after folding case/accents/punctuation ("DiTe Per" = "DiTePer"), several
matches combine ("DiTePer + Polio"). Fuzzy only if nothing matched exactly, only words of 5+ letters, similarity ≥ 0.8 and
clearly better than any other antigen set → `PRODUCT_FUZZY`. Still nothing: the closest spelling is taken when it is a
cut-off start of the written word ("Dukor.." → Dukoral) or similar enough (70 %, 80 % for words of up to 5 letters, so
"Vovotof" → Vivotif but not "Pxto" → Polio) and every other antigen set scores at least 0.15 less → `PRODUCT_FUZZY`
too. A fuzzy name is mapped and counts like an exact one: `PRODUCT_FUZZY` is information only (it never makes an entry uncertain);
the flag and the written text show what was read. Filler words ("pur", "erw", "inj") are no unknown vaccine. Unknown words next to a match (`DTPa-lPV`) → `PRODUCT_PARTIAL`, information only. Really unsure (no close name, or two
vaccines equally close, "Encé.." → Encepur or Encéphalite japonaise) → no antigens, "information missing", and up to three
`suggestions` (one per antigen set) offered as one-click choices; the entry stays unmapped and blocking until the
pharmacist picks one, changes it or leaves it out. The page header never assigns antigens.

The booklets are tidy, so small inconsistencies are not asked (decided to keep the number of questions low):
`PRODUCT_PARTIAL`, `LABEL_SUBTITLE_MISMATCH` (the brand counts) and `PAGE_HEADER_MISMATCH` ("Spikevax" on the flu page)
are information only. A label and handwriting naming different vaccines (`LABEL_HANDWRITING_MISMATCH`) is still asked.

## For the engine team

`VaccNav.Engine.History.IHistoryEvaluator` returns a fingerprint of the outcome. The browser module uses the rules engine's
`RulesHistoryEvaluator`: status and future next date per core vaccine, so an uncertain reading only needs review when it
changes the answer (Meier's TBE "19/1.16" is `NoImpact`: booster due either way). Without a birth date it falls back to
the cautious comparison of all core dose dates. `CoreVaccineFingerprint` remains the default when the reader is used
without the engine (tests).

## Tests

`tests/VaccNav.Booklet.Tests`: date parser, product table, notes, analysis (labels, plausibility, impact), confirm, the
phone import (`PhoneImportTests`) and `GroundTruth/B1–B5.json` (a perfect transcription must give exactly the expected
entries). The ground truth is also what a mobile app's transcription can be measured against.

## Decisions that differ from the first draft

- C# instead of Python (rapidfuzz): own Levenshtein; the same code runs in the browser as WebAssembly.
- Stamp text is not transcribed (`stamp: true/false` only): it is not needed and holds names and addresses.
- Result names are camelCase (`reviewQueue`, `missingVaccines`); `missingVaccines` lists core vaccine ids.
- Patient-reported entries ("lt. Pat") always go through the impact check; copied entries ("recopié") are info only.
