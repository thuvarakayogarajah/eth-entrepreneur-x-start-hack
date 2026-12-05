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

Date rules: Swiss order day.month.year. Two-digit years take the century that puts the date between birthdate and today
("28.5.93" → 1993). A `/` mixed with dots may be a `1` ("19/1.16" → 19.01.2016 or 19.11.2016, ambiguous). `?.06.2013`
→ month precision.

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
