# Helvaxtia: the trusted vaccine navigator for Swiss pharmacies

**START Hack League Zürich 2026 · GSK case "The Trusted Vaccine Navigator"**

From 1 January 2027, trained Swiss pharmacists can give recommended vaccinations to people aged 16+ and bill basic
insurance. Helvaxtia tells the pharmacist at the counter, **in under 30 seconds**, whether a person is due, for which
vaccine, and whether **this pharmacy in this canton** may give it or a doctor is needed. Every answer comes with the
exact passage it rests on.

- **Counter assistant (core):** age, canton, health situation and history in, then due or not, which vaccine, pharmacy or doctor, and why.
- **Part A, patient explainer:** a short, neutral, printable sheet in plain language.
- **Part B, booklet reader:** the booklet is scanned with our Android app and sent straight to the counter browser, then checked and confirmed by the pharmacist.

All three parts are built and work together. Every decision comes from a **deterministic rules engine**. AI is only used
to read handwriting in the booklet, and the pharmacist confirms what it read.

---

## How we meet the challenge requirements

| Guideline (must-have) | How Helvaxtia does it |
|---|---|
| **Sources for every answer** | Every result cites the exact passage with document, version, date and page (`data/rules/passages.json`, 53 passages). `PassageTests` checks that every quote appears word for word on its cited page. |
| **"I don't know"** | Three-valued logic (yes / no / unknown). An unknown that could change the answer is never guessed: the answer is "information missing" plus where to check. |
| **Show calculation** | Every date-based result has a "Show calculation" trace with the rules that fired, in order (e.g. TBE, dT booster by age at last dose, shingles dose 2, meningococcal catch-up deadline). |
| **Explicit rules, not an LLM** | Age limits, intervals, cantonal permissions and insurance coverage are coded rules (`src/VaccNav.Engine/Rules/RulesEngine.cs`). The cantonal Excel table becomes a lookup table (`data/cantons.json`). No RAG, no LLM in any decision. |
| **Speed: 30 s, max 1 min** | The engine runs in the browser (WebAssembly), so answers come back instantly without a network round trip. Only the follow-up question that can still change the answer is asked. |
| **German and French** (EN/IT bonus) | All four languages: German, French, English and Italian. The engine returns codes, and the UI fills fixed translation templates, so every language gives the same answer. |
| **Neutral, no brands** | Brand names in the booklet are mapped to antigens (`data/booklet/products.csv`); results only name antigens. |
| **No diagnosis** | Hard stops always win: under 16, unknown vaccination status, pregnancy, immunodeficiency → "a doctor is needed". The same applies to special situations (live vaccines, post-exposure, mpox, tetanus after an injury). |
| **Privacy** | No database, no analytics, no external fonts or CDNs. Patient data never leaves the browser tab, and the booklet travels phone → browser over an encrypted direct connection. Only the fictional data pack is used. |

**Core vaccines** (status and calculation): influenza, COVID-19, TBE (FSME), shingles, diphtheria-tetanus(-pertussis)
booster, pneumococcal, plus meningococcal and RSV from the case pitch. Other vaccines from the booklet are read as a bonus.

### Missing or conflicting information

- **Missing:** "information missing" plus where to check. For example, a meningococcal dose without a product name: ACWY and B are separate series, so the tool does not guess which one it was.
- **Conflicting:** both passages are shown and labelled "sources differ".
  - If a precedence rule from the data pack decides, it is applied and named: official document > cantonal table, and cantonal text > pharmaSuisse. Example: NE pneumococcal.
  - If no precedence rule decides, the safe answer wins. Example: tetanus after an injury, where the KLV commentary and the 2027 reference document disagree. The answer is "doctor needed", which is safe whichever source is right.
- **A fact changes:** change any input (age, canton, a risk answer, a date) and the whole answer is recomputed instantly.

---

## Architecture

```mermaid
flowchart LR
  subgraph Phone["Android app (Helvaxtia Scan, Expo)"]
    CAM["Camera / gallery"] --> OCR["On-device OCR<br/>ML Kit layout + PaddleOCR dates"]
    OCR --> ROWS["Rows as written<br/>+ row images"]
  end

  subgraph Server["Local server (ASP.NET Core, .NET 10)"]
    PAIR["Pairing relay<br/>QR code, server-sent events<br/>(no patient data)"]
  end

  subgraph Browser["Counter browser (React + TypeScript, PWA)"]
    UI["Counter UI<br/>de / fr / en / it"]
    subgraph WASM["Rules in WebAssembly (C#)"]
      BOOK["Booklet analysis<br/>brand → antigen, dates,<br/>plausibility, impact check"]
      ENG["Rules engine<br/>hard stops → rules → trace"]
    end
    REVIEW["Review table<br/>pharmacist confirms<br/>uncertain rows"]
    OUT["Answer per vaccine<br/>+ sources + calculation"]
    PAT["Patient explainer<br/>(printable)"]
  end

  subgraph Data["Rules as data (from the frozen data pack)"]
    PASS["passages.json<br/>exact quotes, doc, page"]
    CANT["cantons.json<br/>26 cantons × 8 vaccines"]
    PROD["products.csv<br/>brand → antigens"]
  end

  ROWS -- "WebRTC data channel<br/>(direct, encrypted, same Wi-Fi)" --> BOOK
  Phone -. "join with QR key" .-> PAIR
  UI -. "open room, show QR" .-> PAIR
  BOOK --> REVIEW --> ENG
  UI -- "age, canton, risks, history" --> ENG
  ENG --> OUT --> UI
  OUT --> PAT
  PASS --> ENG
  CANT --> ENG
  PROD --> BOOK
```

**What happens in one assessment:**

```mermaid
flowchart TD
  IN["Person: age, canton, risks (yes / no / unknown), history"] --> HS{"Hard stop?<br/>under 16 · unknown status ·<br/>pregnancy · immunodeficiency"}
  HS -- yes --> DOC["Doctor needed<br/>+ passage"]
  HS -- no --> RULE["Vaccine rule<br/>(age, interval, series, season)"]
  RULE --> UNK{"Unknown input that<br/>could change the answer?"}
  UNK -- yes --> ASK["Ask only that question<br/>or 'information missing' + where to check"]
  UNK -- no --> STATUS["Due / not due / catch-up<br/>+ next date + calculation"]
  STATUS --> CANTON{"Cantonal table:<br/>pharmacy allowed here?"}
  CANTON -- yes --> PH["Pharmacy can give it<br/>+ insurance coverage"]
  CANTON -- "no / conditions" --> DOC2["Doctor needed<br/>+ cantonal source"]
  CANTON -- "sources differ" --> CONF["Both passages shown<br/>precedence rule or safe answer"]
```

**Design decisions**

- **Deterministic engine.** One method per vaccine, and every path cites a passage. Its structure follows the CDC's CDSi model (organise history → evaluate → forecast, with an earliest and a latest date). The rules themselves are Swiss only.
- **Runs in the browser.** The engine and the booklet analysis are compiled to WebAssembly, so an assessment makes no network request. The local API runs the same code (`Rules/Counter.cs`), so both give the same answer.
- **Booklet: AI reads, rules decide, the pharmacist confirms.**
  - The phone transcribes the booklet. ML Kit handles layout and printed stickers, and PaddleOCR reads handwritten dates. Everything runs on the phone.
  - The browser maps brands to antigens, applies fixed date rules and checks plausibility.
  - Only the uncertain entries that would change an answer are shown to the pharmacist (impact check).
- **Works offline.** Installable as a PWA. Phone pairing only needs the local network, not the internet.

---

## Demo flow (about 30 seconds)

1. Choose the pharmacy's canton once, then **Start**.
2. Enter the person's age, answer only the questions shown, and add the history by hand or with **"Scan with the phone"** (QR code → Helvaxtia Scan app → pick the booklet photos → send).
3. Check the highlighted booklet rows, then confirm.
4. Read the answer per vaccine: due or not, pharmacy or doctor, why, the source and the calculation.
5. Print or show the **patient explainer**.

---

## Run it

**Docker (recommended for the demo)**

```bash
scripts/start.sh        # counter on http://localhost; phone pairing on port 8080 of this computer
```

The counter is bound to 127.0.0.1. The script also opens the phone port on the local network and puts this computer's
address into the QR code. Phone and computer must be on the same Wi-Fi. Guest networks often block devices from
talking to each other.

**Development** (.NET SDK 10, Node.js 24+)

```bash
dotnet run --project src/VaccNav.Api    # API on http://localhost:5163
cd web && npm install && npm run dev    # UI on http://localhost:5173
```

In development, `phone.html` is a stand-in for the mobile app that sends a fictional booklet. In the production build it
only tells the visitor to use the app.

**Single executable**

```bash
scripts/publish.sh osx-arm64            # or win-x64, linux-x64 → artifacts/<runtime>/
```

---

## Tests

```bash
dotnet test                 # rules engine, API, booklet analysis
cd web && npx vitest run    # UI logic
```

| Suite | What it checks | Tests |
|---|---|---|
| `VaccNav.Engine.Tests` | Golden cases: fictional patients with the answer worked out by hand from the documents, independently of the code (incl. all 5 booklets). Every quote appears verbatim on its cited page. | 163 |
| `VaccNav.Booklet.Tests` | Booklet analysis against hand-made ground truth for B1–B5 (dates, antigens, flags) | 210 |
| `VaccNav.Api.Tests` | API and in-browser engine give the same JSON | 16 |
| `web` (Vitest) | History, report, card summaries, pairing protocol | 76 |

---

## Keeping it up to date, deploying in a pharmacy

- **Rules are data.** When the data pack changes (new vaccination plan, new cantonal table), `scripts/convert-data.cs` regenerates `cantons.json` and the page texts. `PassageTests` then shows every quote that no longer matches its page, and the golden cases show every changed answer before release.
- **Versioned answers.** Each answer names the document version and date, and the patient sheet shows the rules version and reference date.
- **Deployment.** The app is a single self-contained executable or a Docker image (read-only, non-root). It needs no database and no cloud service, and it runs on the pharmacy's own computer.

---

## Repository layout

| Path | Contents |
|---|---|
| `src/VaccNav.Engine` | Rules engine, cantonal lookup, calculation trace, open questions |
| `src/VaccNav.Booklet` | Booklet analysis: phone import, date rules, brand → antigen, plausibility, impact |
| `src/VaccNav.Wasm` | Engine and booklet analysis as a WebAssembly module for the browser |
| `src/VaccNav.Api` | Local host: serves the UI, phone pairing relay, `/api/assess` |
| `web/` | React + TypeScript UI (Tailwind, shadcn/ui, react-i18next) |
| `data/` | Rule data: passages, cantonal table, product table, document texts |
| `tests/` | xUnit tests and golden cases (`GoldenCases/*.yaml`) |
| `docs/` | Challenge brief, booklet reader, phone hand-off protocol, UX design |

The mobile app lives in its own repository (`helvaxtia-scan`). The phone ↔ counter protocol is in `docs/phone-handoff.md`.
Data comes from the GSK data pack, frozen on 2 December 2026. All booklets and patients are fictional.
