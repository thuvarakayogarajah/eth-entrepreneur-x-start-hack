# Booklet reader (Part B)

Photo of a paper vaccination booklet in, list of vaccinations with a status per entry out. The vision model only
**transcribes**; every decision (dates, antigens, plausibility, what needs review) is fixed logic in `src/VaccNav.Booklet`.
Everything runs on this device: photos stay in memory and go only to Ollama on localhost (`Ollama:BaseUrl` is rejected
at startup if it is not a local address).

## Two readers: vision model or OCR

`Booklet:Reader` chooses who transcribes the pages; everything after that (analysis, flags, impact, review) is the same.

| | `Ollama` (default) | `Ocr` |
|---|---|---|
| What | local vision model (`qwen3-vl:4b-instruct`) | RapidOCR (PaddleOCR PP-OCRv5 Latin, ONNX Runtime, CPU, in the app; models in `models/ocr`, Apache-2.0) |
| Needs | Ollama running, model pulled | nothing |
| Time per booklet (Intel Arc laptop) | about 2 min | 7–12 s |
| Benchmark B1–B3: dates / antigens / wrong auto-accepted | 88 % / 100 % / 1 (MMR, not core) | 80 % / 100 % / 0 |
| Held out B4–B5 | 86 % / 86 % / 0 | 71 % / 86 % / 0 |

The OCR gives text lines with positions; `Reading/OcrLayout.cs` turns them into rows by fixed rules: the column
headers ("Datum", "Impfstoff / Handelsname", "Stempel und Unterschrift", French and Italian too) give the columns,
each date starts a row, product lines go to the nearest date within 0.6 rows. Stamps, barcodes and text spanning both
columns (footer) are dropped. Nothing is guessed: product lines near no date become a row of their own (date missing),
and a page with dates but no table header is reported unreadable. Dates the OCR misreads ("51.93", "03.11.20%5") are
not parsed (`DateParser` rejects digits glued to a date) and show as "information missing". No second reading.
Benchmark: `dotnet run scripts/booklet-benchmark.cs -- --reader ocr`.

## Pipeline

| Step | Code | What happens |
|---|---|---|
| 1. Prepare | `Imaging/ImagePrep.cs` (SkiaSharp) | EXIF rotation, scale to ~2000 px wide, contrast ×1.15, split the double page at the fold (darkest column between 35 and 65 % of the width) |
| 2. Read pages | `Reading/OllamaVisionReader.cs`, `Reading/Prompts.cs` | One call per page, JSON schema output (`PageTranscript`): page header, birthdate (only date of birth, never name/address), one row per filled table line with bbox, `date_raw`, `product_raw`, `label` {brand, subtitle, lot, exp}, `notes_raw`, `legibility`. Verbatim, `?` for unreadable characters, label EXP never in `date_raw` |
| 3. Read rows again (off) | `BookletPipeline.cs` | **Off by default (`Booklet:SecondPass` false):** with `qwen3-vl:4b-instruct` the row boxes are off by up to two rows, so the crop often showed the neighbouring entry and its date came back as an "alternative"; on B1 it took 2.5× as long and sent as many entries to review. Without it every entry is flagged `SINGLE_PASS` (also label rows: the date beside a label is usually handwritten; B3 had "12.4.99" read as "12.9.99" next to an Encepur label) and goes to review when it could change the result; the review image is the row box widened by `Booklet:ReviewCropRows` (2) box heights above and below. When on: each row cut out by its bbox, enlarged, read a second time (optionally with `Ollama:SecondPassModel`). Pages and rows run in parallel (`Booklet:MaxParallel`). A second reading that fails or is not done in time is dropped: the first counts, flagged `SINGLE_PASS` |
| 3a. Partial result | same | Each page on its own (R9.5): a page the model cannot read is `Unreadable`, the others go on. After `Booklet:DeadlineSeconds` (30) of reading, counted from when the model is loaded, reading stops (R7.5): pages not done are `TimedOut`. Both are listed in `pages[].status` with the warnings `PAGE_UNREADABLE` / `READ_TIMEOUT`; `missingVaccines` is then empty (a page not read may hold any vaccine). The review blocks until the pharmacist reads the page again or continues without it. Only an unreachable Ollama fails the whole booklet (503). The duration and page/entry counts are logged, never content (R7.6) |
| 4. Normalise | `Normalize/DateParser.cs`, `ProductCatalog.cs`, `NoteParser.cs` | Date → value + precision (day/month/year) + candidates; product → antigens via `data/booklet/products.csv`; "1re dose", "1/2", "Booster", "recopié", "lt. Pat" |
| 5. Consensus | `Analysis/BookletAnalyzer.cs` | Both readings agree → `High`. They differ → `NeedsReview`, flag `READINGS_DIFFER`, both readings offered. Printed labels win over handwriting |
| 6. Plausibility | same | Future date, before birth, date = label EXP, same antigen within 14 days, product vs. page header (hint only), same lot on different dates (info) |
| 7. Impact | same + `IHistoryEvaluator` | For each uncertain entry the evaluator runs with every reading and once without the entry. Same result → `NoImpact` (shown, does not block); different → `ImpactsResult` (in `reviewQueue`, the pharmacist must confirm) |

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

## API (stateless)

| Endpoint | |
|---|---|
| `GET /api/booklet/status` | Ollama running? model installed? The UI offers manual entry when not |
| `POST /api/booklet/read` | multipart `photos` (up to 10 of 15 MB each, JPG/PNG/WebP, in page order; PDF and HEIC are turned into JPEG pages in the browser, sent directly they get 415 `unsupported_format`) → `BookletResult` with row crops as `data:` URLs. 503 `reader_unavailable` → manual entry |
| `POST /api/booklet/confirm` | entries as confirmed/corrected in the review screen → `VaccinationHistory` (one dose per antigen), `counter` (the same doses per core vaccine, which the UI puts into the counter history; other vaccines such as cholera are not in it) + problems (missing date, unknown antigen, future date…) |
| `GET /api/booklet/products` | one choice per antigen set of the product table, for "Change vaccine" in the review |

The frontend holds the state between the two calls; the backend stores nothing.

Model loading (`Reading/ModelLoader.cs`): before reading, the model is loaded with an empty prompt (no image) and the same
`NumCtx` as the reader (a different context size would make Ollama load it again). The load is shared: the startup
warm-up (`Ollama:WarmUp`, `src/VaccNav.Api/BookletWarmUp.cs`) and every booklet wait for the same one, and a cancelled
request never cancels it (Ollama throws away a load whose request is gone, so the next one would start from zero). The
time limit starts only once the model is loaded; meanwhile the stream reports `modelLoading: true` and the UI says
"Loading the reading model". Loading may take up to `Ollama:LoadTimeoutSeconds` (360, longer than Ollama's own 5 min).
On a device short of memory (e.g. 8 GB with swap in use) loading `qwen3-vl:4b-instruct` can take minutes: close other apps or
VMs, and use 4b, not 8b.

## For the engine team

`VaccNav.Engine.History.IHistoryEvaluator` returns a fingerprint of the outcome. The API registers the rules engine's
`RulesHistoryEvaluator`: status and future next date per core vaccine, so an uncertain reading only needs review when it
changes the answer (Meier's TBE "19/1.16" is `NoImpact`: booster due either way). Without a birth date it falls back to
the cautious comparison of all core dose dates. `CoreVaccineFingerprint` remains the default when the reader is used
without the engine (tests).

## Tests and benchmark

- `tests/VaccNav.Booklet.Tests`: date parser, product table, notes, consensus/plausibility/impact, confirm, image split
  on all 12 photos, and `GroundTruth/B1–B5.json` (a perfect transcription must give exactly the expected entries).
- Model benchmark against the ground truth (needs Ollama and the model):
  ```bash
  ollama pull qwen3-vl:4b-instruct
  dotnet run scripts/booklet-benchmark.cs -- --model qwen3-vl:4b-instruct
  dotnet run scripts/booklet-benchmark.cs -- --model qwen3-vl:8b-instruct --second-model <other-model>
  ```
  Prints accuracy per field, precision of auto-accepted entries (target 100 %), review share and time. B4 and B5 are
  held out: tune prompts on B1–B3 only and report B4–B5 separately.

## Decisions that differ from the first draft

- C# instead of Python (Pillow/OpenCV/rapidfuzz/asyncio): SkiaSharp, own Levenshtein, `Task.WhenAll`.
- Stamp text is not transcribed (`stamp: true/false` only): it is not needed and holds names and addresses.
- API names are camelCase (`reviewQueue`, `missingVaccines`); `missingVaccines` lists core vaccine ids.
- Patient-reported entries ("lt. Pat") always go through the impact check; copied entries ("recopié") are info only.
