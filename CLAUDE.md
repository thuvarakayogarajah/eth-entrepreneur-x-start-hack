# Vaccination Navigator for Swiss Pharmacies (Hackathon)

## Challenge summary
From 1 Jan 2027, trained Swiss pharmacists can give recommended vaccinations to people aged 16+ and bill basic health insurance. We build a tool that tells the pharmacist, in under 30 s (max 1 min), whether a person is due for a vaccination, which one, and whether the pharmacy may give it in that canton or a doctor is needed. Answers must be correct, sourced and neutral.

The full brief is in `docs/challenge.md`; the data is described in `data/README.md`.

### Mandatory parts
1. **Counter assistant (core):** input = age, canton, health conditions, vaccination history. Asks only relevant follow-up questions, then outputs: due or not, which vaccine, allowed here or doctor needed, and why.
2. **Part A, patient explainer:** short, neutral, plain-language explanation.
3. **Part B, booklet reader:** photo/upload of a paper vaccination booklet -> list of vaccinations found -> status per vaccine: up to date / booster due / catch-up needed / information missing. (Scanning happens in our mobile app; see below.)

### Core vaccines (status + calculation mandatory)
8 vaccines (per the data pack README and case pitch): influenza, COVID-19, TBE (FSME), herpes zoster (shingles), diphtheria-tetanus-pertussis booster (± polio), pneumococcal, meningococcal, RSV. Other vaccines from the booklet = bonus.

### Must-have requirements
- Every answer shows its source: exact passage, document, version, date.
- "I don't know" when data doesn't answer the question, plus where to check. A wrong answer is worse than no answer.
- "Show calculation" for next-dose dates (at least 2 vaccines).
- Age limits, intervals, cantonal permissions and insurance rules are **explicit coded rules**, never guessed by an LLM. Plain RAG is not enough.
- Same correct answer in German and French (English, Italian = bonus).
- Neutral: no brands, no promotion, no diagnosis. Only "a doctor is needed for this case".
- Privacy: fictional data only, nothing stored. **Patient data must not leave the user's device.**

### Data provided (frozen 2 Dec 2026)
BAG vaccination plan, federal reference document for insured vaccinations (from 1 Jan 2027), related official texts, metadata file (version + date per doc), cantonal Excel table (26 cantons x 8 vaccines: pharmacist allowed, min age, prescription needed, conditions, source; some cantonal texts conflict with pharmaSuisse), 5 fictional booklets, approved links. **"Today" for the booklets is 5 Dec 2026.** The pack is internal to the team: keep the repo private.

### Judging
Accuracy & sourcing 40%, safety & feasibility 30%, pharmacist usability 20%, creativity 10%. Live demo on a real counter situation is required.

## Architecture decisions
- **Deterministic rules engine makes every decision.** AI is only used to read booklets (in the mobile app).
- **The engine runs in the browser:** `VaccNav.Engine` and the booklet analysis (`VaccNav.Booklet`) are compiled to WebAssembly (`src/VaccNav.Wasm`), so the counter assessment and the booklet analysis make no network request at all; patient data never leaves the browser tab.
- **Rules as data:** YAML/JSON rule files. Each rule = conditions + outcome + source reference (doc ID, version, date, page, exact passage). Cantonal Excel converted into a lookup table (`data/cantons.json`).
- **Three-valued logic:** every input is yes / no / unknown. An unknown that could change the outcome never gets guessed -> "I don't know, check X" or "doctor needed".
- **Hard stops always win:** pregnancy, immunodeficiency, unknown vaccination status -> doctor needed.
- **Calculation trace:** the engine records the rules that fired, in order -> powers "Show calculation" and source display.
- **Smart follow-ups:** after each answer, ask only the unknown input that could still change the outcome, most important first. No fixed questionnaire.
- **Conflicting sources:** always show both passages and label them "sources differ".
  - If a precedence rule from the data pack resolves the conflict, apply it and name it: official document > cantonal table; cantonal text > pharmaSuisse (e.g. NE pneumococcal: cantonal list says no, pharmaSuisse says allowed -> "doctor needed, cantonal text prevails").
  - Only if no precedence rule resolves it (equal-rank sources disagree, or required information is missing): answer "I don't know" and say where to check. Never pick a side silently.
- **Booklet reader:** the **mobile app** scans and transcribes the booklet (rows as written, optional row images). Kahoot-style pairing: the counter shows a QR code; the server only relays the WebRTC set-up; the transcription goes phone -> browser over a direct, encrypted data channel (`docs/phone-handoff.md`). In the browser: brand names -> antigens via lookup table (output only antigens), plausibility and impact checks, review table with row images so the pharmacist confirms/corrects uncertain rows. Confirmed history goes into the same rules engine. Fallback: fast manual entry screen.
- **Languages:** i18n template files (de, fr, en, it) filled by the engine. No on-the-fly LLM translation.
- **Patient explainer:** HTML page with print CSS.
- **Privacy:** no database, no analytics, no external fonts/CDNs, no error-tracking services, booklet data kept in browser memory only. Should work fully offline (phone pairing needs the local network, no internet).

## Tech stack (decided)
- **Backend:** ASP.NET Core Web API (.NET 10, minimal APIs) on `http://localhost:5163`. Custom rules engine (YAML rules via YamlDotNet, yes/no/unknown logic, calculation trace). The data pack is converted once with ClosedXML (`scripts/convert-data.cs`) into JSON + per-page document text; the engine loads the JSON into memory at startup. xUnit tests with golden patient cases.
- **Frontend:** React + TypeScript + Vite, Tailwind CSS v4, shadcn/ui, react-i18next (de/fr/en/it), vite-plugin-pwa. API types generated with openapi-typescript from the OpenAPI document the backend writes at build time.
- **Booklet reader:** transcription in the mobile app (not in this repo); pairing/signalling in `src/VaccNav.Api/Pairing*.cs` (in-memory rooms, server-sent events); WebRTC data channel in `web/src/lib/pairing.ts`, message format in `web/src/lib/phoneProtocol.ts`; analysis in WebAssembly. The earlier Ollama reader was removed.
- **Distribution:** self-contained single executable (`scripts/publish.sh`), serving the built frontend from the bundled `wwwroot`. Also a Docker image (`Dockerfile`, `compose.yaml`): framework-dependent publish on a chiseled, non-root, read-only ASP.NET runtime image.
- Everything runs on localhost: no database, no cloud APIs, no analytics, no external CDNs/fonts (fonts come from npm `@fontsource`).
- Avoid: LangChain/agent frameworks, vector DBs/RAG, any database.

## Repo layout
- `src/VaccNav.Api`: ASP.NET Core host. All endpoints under `/api` (assess, pairing). Serves the built frontend in production. Optional phone port (`Pairing:PhonePort`) serving only pairing and `phone.html`.
- `src/VaccNav.Engine`: rules engine (`Rules/RulesEngine.cs`: one method per vaccine, every path cites a passage from `data/rules/passages.json`), cantonal table and source loading (`Rules/RuleData.cs`), open questions, calculation trace, and `RulesHistoryEvaluator` (the booklet reader's impact check). Structure borrowed from the CDC's CDSi (US): organise history -> evaluate -> forecast with an earliest and, where the source gives one, a latest date for the next dose; the rules themselves are Swiss only. Assumptions not in any document are stated in the answer (e.g. flu season from 1 September). No ASP.NET dependency. The UI only displays its result codes; it never decides.
- `src/VaccNav.Wasm`: the engine and booklet analysis as a .NET WebAssembly module (`[JSExport]` `Init`/`Today`/`Assess`, JSON in/out in the same shape as `POST /api/assess`; `AnalyzeBooklet`/`ConfirmBooklet`/`BookletProducts`; rule data and product table embedded). Built by `web/scripts/build-engine.mjs` into `web/public/engine/_framework/` (gitignored), loaded by `web/src/lib/engine.ts`. No `wasm-tools` workload needed (interpreted, trimmed; do not add options that force native relinking such as `InvariantTimezone`). Request/response handling is shared with the API in `Rules/Counter.cs`; JSON is source-generated (`Rules/EngineJson.cs`), `CounterJsonTests` checks it matches the API's.
- `src/VaccNav.Booklet`: booklet analysis (phone import, dates, brand-to-antigen mapping, plausibility, impact, confirm). No I/O; runs in the browser.
- `tests/VaccNav.Engine.Tests`: xUnit. `GoldenCases/*.yaml` = fictional patients with the answer worked out by hand from the documents (written independently of the code); `PassageTests` = every quoted passage appears verbatim on its cited page.
- `tests/VaccNav.Booklet.Tests`: booklet analysis tests; ground truth for B1–B5 in `GroundTruth/*.json`. Described in `docs/booklet-reader.md`.
- `tests/VaccNav.Api.Tests`: pairing rooms and the phone-port filter.
- `docs/phone-handoff.md`: pairing API and the data-channel message format (contract for the mobile app).
- `docs/ux-design.md`: pharmacist and patient UX analysis and the design decisions behind the UI.
- `web/`: frontend. `web/openapi/openapi.json` is generated by `dotnet build`; `npm run gen:api` turns it into `web/src/api/schema.d.ts`. Locales in `web/src/i18n/locales/`.
- `data/pack/` (unchanged data pack originals), `data/sources.json` + `data/cantons.json` + `data/text/D0x.md` (generated), `data/rules/passages.json` (hand-written: exact quote, document, page per rule). See `data/README.md`. Booklet photos and the pack's xlsx/pptx are not shipped in the app.

## Commands
- Backend: `dotnet run --project src/VaccNav.Api` (port 5163)
- Frontend: `cd web && npm run dev` (port 5173; first rebuilds the WebAssembly engine if its sources changed, needs the .NET SDK; proxies `/api` to the backend on 5163; set `API_TARGET=http://localhost:5164` if Docker already uses 5163 and the backend runs with `--urls http://localhost:5164`)
- Tests: `dotnet test`
- Regenerate data after changing `data/pack/`: `dotnet run scripts/convert-data.cs` (needs `brew install poppler`)
- Force a rebuild of the in-browser engine: `cd web && npm run build:engine`
- After changing API contracts: `dotnet build && (cd web && npm run gen:api)`
- Release: `scripts/publish.sh win-x64` (or `osx-arm64`) -> `artifacts/<rid>/`
- Docker: `scripts/start.sh` (http://localhost and :5163 bound to 127.0.0.1; phone port 8080 on the local network for pairing; sets `PUBLIC_BASE_URL` for the QR code). Plain `docker compose up -d --build` works without phone pairing.
- Test the phone hand-off without the mobile app: open the QR link in another browser while running `npm run dev` (phone test page `web/phone.html`; the production build shows only a hint to use the app there).
- TypeScript is pinned to 5.9 because openapi-typescript does not support TS 7 yet.

## Testing
20-30 golden fictional patient cases with expected answers (incl. sources, DE + FR output), run automatically on every change. Show the passing test suite in the pitch.

## Team split
1. Rules & data: encode the 8 vaccines + canton table with sources
2. Engine & follow-up logic + test suite
3. Booklet reader: vision extraction, name mapping, review UI
4. Frontend & pitch: counter screen, patient sheet DE/FR, demo script

## Demo idea
70-year-old in Vaud brings a messy booklet -> scan it with the phone app (QR pairing), correct one blurry entry, answer two follow-up questions -> results (e.g. flu and pneumococcal due, shingles needs checking, tetanus booster date with "Show calculation") -> patient sheet in French. Open the browser network tab to show no data leaves the device.
