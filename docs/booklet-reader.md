# Booklet reader (Part B)

The booklet is scanned and transcribed in the **mobile app**; the transcription goes directly from the phone to the
counter browser ([phone-handoff.md](phone-handoff.md)). Everything after that is fixed logic in `src/VaccNav.Booklet`,
compiled into the browser's WebAssembly module (`src/VaccNav.Wasm`, exports `AnalyzeBooklet`, `ConfirmBooklet`,
`BookletProducts`): dates, antigens, plausibility and what needs review. No server is involved.

The earlier reader (photos to a local Ollama vision model) was removed when scanning moved to the phone.

## Analysis

| Step | Code | What happens |
|---|---|---|
| 1. Import | `Phone/PhoneBooklet.cs` | The phone's pages (rows as written: date, product, label, notes, legibility, optional row image) are checked against limits and turned into the analyzer's input. Every entry counts as read once (`SINGLE_PASS`) |
| 2. Normalise | `Normalize/DateParser.cs`, `ProductCatalog.cs`, `NoteParser.cs` | Date → value + precision (day/month/year) + candidates; product → antigens via `data/booklet/products.csv`; "1re dose", "1/2", "Booster", "recopié", "lt. Pat" |
| 3. Labels | `Analysis/BookletAnalyzer.cs` | Printed labels win over handwriting; a label that contradicts the handwriting is flagged |
| 4. Plausibility | same | Future date, before birth, date = label EXP, same antigen within 14 days, product vs. page header (hint only), same lot on different dates (info) |
| 5. Impact | same + `IHistoryEvaluator` | For each uncertain entry the rules engine runs with every reading and once without the entry. Same result → `NoImpact` (shown, does not block); different → `ImpactsResult` (in `reviewQueue`, the pharmacist must confirm) |
| 6. Confirm | `BookletConfirmer.cs` | The reviewed entries → `VaccinationHistory` and the doses per core vaccine for the counter, plus problems (missing date, unknown antigen, future date…) |

## Date rules (`Normalize/DateParser.cs`)

Fixed rules, no model: which date a damaged reading means is a decision, and decisions are coded rules (an AI only
reads the booklet). Every rule either reads the date as written or lists **all** the dates the text can mean; one is
never picked silently. Three stages, each only when the one before found no date:

| Stage | What | Examples | Flag |
|---|---|---|---|
| 1. As written | Swiss order day.month.year. Separators `. / - , : ;` and spaces (repeated or spaced; both signs or both spaces). Roman months, ISO year-first, month names (de/fr/it/en), month.year, year, flu season. Two-digit years take the century that puts the date between birthdate and today. A `/` mixed with dots may be a `1`. `?` = illegible character: day → month precision, month → year precision, one year digit → every year in range (at most 6). Two dates in one field → both offered | "28.5.93" → 1993; "19/1.16" → 19.01. or 19.11.2016; "14.V.84"; "2015-05-14"; "1er mai 2015"; "2015/16" → 2015 or 2016; "?.06.2013" → 06.2013 | `DATE_AMBIGUOUS`, `DATE_PARTIAL` |
| 2. Look-alikes | In a word with digits, letter runs of one or two letters and signs read as the digits they resemble (O/D/Q→0, I/l/i/|/!→1, Z→2, S/$→5, G/b→6, T→7, B/&→8, g/q→9); `% # *` → `?`. Longer words ("Boostrix", "Mai") stay | "22.6.OS" → 22.06.2005; "03.11.20%5" → 2005, 2015 or 2025 (never 03.11.2020) | `DATE_CORRECTED` |
| 3. Regrouped | Only digits, one or two groups (separators lost): every split into day (1–2), month (1–2), year (2 or 4 digits) that keeps the written separators and gives a real date between birth (or 110 years ago) and today. A trailing separator ("13.02.") means the year is missing: not regrouped | "2910.24" → 29.10.2024; "2.71990" → 02.07.1990; "10881" → 01.08. or 10.08.1981; "160692" → 16.06.1992 | `DATE_REGROUPED` |

Digits or short letter runs glued to a date that fits ("03.11.20%5", "1312-2004") mean part of it was not understood:
the part that fits is never taken alone. "ca." / "env." / "~" / "etwa" keep the date and add `DATE_APPROXIMATE`; "vor
2000" / "avant 1990" is a bound, not a date (missing). A dose note before the date ("1/2 12.09.2026") is not a date.

Safety: a regrouped date always goes to the review queue (`ImpactsResult`), even when its candidates change nothing:
the reader may also have lost a digit ("5.11.93" read as "51.93" splits only into 5.1.93), so the true date need not
be among them. A birthdate that needed stage 2 or 3, or is approximate, is `needs_review`.

On the 13 broken dates the RapidOCR test reader produced for B1–B4 (not counting two century questions and "9.06.2013" for
"?.06.2013", which looks valid): 7 now give the right
date alone, 2 an ambiguous list that contains it, 2 a wrong date that is always sent to review, 2 stay missing.

Product rules: exact match on word groups after folding case/accents/punctuation ("DiTe Per" = "DiTePer"), several
matches combine ("DiTePer + Polio"). Fuzzy only if nothing matched exactly, only words of 5+ letters, similarity ≥ 0.8 and
clearly better than any other antigen set → `PRODUCT_FUZZY`, must be confirmed. Unknown words next to a match
(`DTPa-lPV`) → `PRODUCT_PARTIAL`. No match → no antigens, "information missing". The page header never assigns antigens. For an
unrecognised name the entry carries up to three `suggestions` (a cut-off word that starts a known spelling, "Dukor.." →
Dukoral, or similarity ≥ 0.6, one per antigen set). They are only offered in the review as one-click choices; the entry
stays unmapped and blocking until the pharmacist picks one, changes it or leaves it out.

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
