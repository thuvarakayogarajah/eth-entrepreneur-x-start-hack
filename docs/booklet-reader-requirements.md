# Booklet Reader – Requirements

As of: 5 Dec 2026 · Source: "Booklet Reader – Anleitung pro Requirement" (@Thuki) · Implementation: [booklet-reader.md](booklet-reader.md)

> **6 Dec 2026:** scanning moved to the mobile app; the transcription reaches the browser directly ([phone-handoff.md](phone-handoff.md)). Requirements on the vision model, upload and photo handling now apply to the mobile app; the analysis requirements still apply here.

## Scope and principles

The booklet reader reads an uploaded vaccination booklet, lists the vaccinations and outputs exactly one of four statuses
per vaccine. The jury uploads a booklet themselves during the pitch, so the upload must work live and reliably.

| ID | Principle |
|---|---|
| G1 | The vision LLM **only transcribes**. Fixed logic makes every decision (date, antigen, plausibility, status, need for review). |
| G2 | The reference date for all calculations is **5 Dec 2026**. |
| G3 | A status is mandatory for the 8 vaccines of the data pack: influenza, COVID-19, TBE, herpes zoster, diphtheria/tetanus ± pertussis/polio, pneumococcal, meningococcal, RSV. |
| G4 | Everything runs locally: photos go only to Ollama on localhost, never to a cloud provider. |

**Priority:** Must = no pitch without it · Critical/Important/Should = additional requirements (Z) · Could = bonus.
**Order:** R1 → R2 → R3 as one end-to-end path with a single booklet, then R4/R5, then harden R6–R9.

| ID | Requirement | Priority | Counts towards |
|---|---|---|---|
| R1 | Photo and upload | Must, first | Usability |
| R2 | Read and list | Must | Accuracy |
| R3 | Status per vaccine | Must | Accuracy |
| R4 | Flag uncertain entries | Must | Accuracy, safety |
| R5 | Review and correct | Must | Usability |
| R6 | Unknown status → doctor | Must | Safety |
| R7 | Under 1 minute | Must | Usability |
| R8 | Store nothing | Must | Safety |
| R9 | Robust with unknown booklets | Must (jury test) | Accuracy |
| X | Bonus | Could | Creativity |

---

## R1 Photo and upload

The pharmacist can photograph a booklet or upload it as a file, several pages at once.

| ID | The system must … |
|---|---|
| R1.1 | offer an upload field that opens the camera on a tablet/phone and the file picker on a laptop (`accept="image/*,application/pdf" multiple capture="environment"`). |
| R1.2 | also offer drag and drop. |
| R1.3 | accept JPG, PNG, HEIC and PDF; convert PDF pages and HEIC to images on the server. |
| R1.4 | prepare every image: correct EXIF rotation, scale to about 2000 px wide, split double pages at the fold into two pages. |
| R1.5 | show page thumbnails, with "Remove page" and "Add page". |
| R1.6 | accept the upload via `POST /api/booklet/read` (multipart) and limit it (e.g. max. 10 images, 15 MB). |
| R1.7 | show a clear message for a wrong file type or when limits are exceeded, not crash. |

**Acceptance**
- [ ] Uploading 1 to 6 pages works on a laptop and on a phone
- [ ] JPG, PNG, HEIC and PDF are accepted
- [ ] A wrong file type leads to a clear message, not a crash

## R2 Read and list vaccinations and dates

Every booklet row is turned into a date, a vaccine product and the diseases it protects against.

| ID | The system must … |
|---|---|
| R2.1 | transcribe every page raw with a fixed JSON schema (structured output): page header, per row `date_raw`, `product_raw`, label (brand, lot, exp), notes, stamp, legibility. Verbatim, add nothing, unreadable characters as `?`. |
| R2.2 | keep the label's expiry date (EXP) in its own field and **never** use it as a vaccination date. |
| R2.3 | read the date of birth; **not** read name or address. |
| R2.4 | parse dates with fixed logic (`07.09.2004`, `28.5.93`, `1977`, `Mai 2015`, `19/1.16`) → value, precision (day/month/year), candidates. The century follows from the date of birth. |
| R2.5 | map product names to antigens via a fixed mapping table (brand names and abbreviations), with fuzzy matching as a fallback. Only antigens are output. |
| R2.6 | use the page header only as a hint: the product decides (Spikevax on the flu page counts for COVID-19). |
| R2.7 | recognise notes: "1re dose" / "2. Dosis" → dose number; "recopié" / "abgeschrieben" → origin "copied". |
| R2.8 | output a list with: date, text as read, counts for (antigens), source (label or handwriting), confidence. |

**Acceptance**
- [ ] All entries in B1–B5 appear in the list
- [ ] No EXP date is taken as a vaccination date
- [ ] The mapping table covers every spelling in B1–B5

## R3 Status per vaccine

Exactly one status appears for each of the 8 vaccines, computed by the rules engine, not by the LLM.

| Status | Condition |
|---|---|
| Up to date | Series complete and next dose not yet due, or the next dose of an ongoing series is in the future |
| Booster due | Series complete, next booster reached or passed on the reference date |
| Catch-up needed | The booklet shows an incomplete series and the missing dose is due |
| Information missing | No entry, unreadable, or an uncertainty that changes the result |

| ID | The system must … |
|---|---|
| R3.1 | sort the confirmed entries per antigen chronologically. |
| R3.2 | apply the rules of the 2026 vaccination plan per antigen: valid doses, last valid dose, interval by age, next due date (e.g. dT: dose at age 25–64 → next after 20 years, ch. 1.4 a, p. 14). |
| R3.3 | compare the due date with the reference date and set the status. |
| R3.4 | write every step with its source (document, version, date, passage) into a trace that powers "Show calculation" – mandatory for at least 2 vaccines, goal: all. |
| R3.5 | return statuses as codes (`BOOSTER_DUE` …); the texts come from fixed templates in DE and FR so both languages are identical. |
| R3.6 | output an antigen **without an entry** as "Information missing", **never** as "Catch-up needed" (empty does not mean unvaccinated). |

**Open question (mentors):** Which status applies to a vaccine not recommended for this person (e.g. influenza at 45
without risk factors)? Proposal: "Up to date" with the note "no routine recommendation".

**Acceptance**
- [ ] All 8 vaccines have a status for B1–B5 that matches the manual calculation
- [ ] At least 2 vaccines show a complete calculation with source
- [ ] DE and FR give the same status

## R4 Flag uncertainty instead of guessing

An entry that cannot be read reliably is never accepted silently: the tool says "not reliably readable" and names where to check.

| ID | The system must … |
|---|---|
| R4.1 | read uncertain rows twice (whole page + enlarged row crop, optionally a second model). If the normalised fields differ → `needs_review` with both candidates. |
| R4.2 | check plausibility with fixed rules: date in the future or before birth → error; date = label EXP → probably confused; same antigen at a very short interval → check; product does not match the page header → hint; product without a match → do not map. |
| R4.3 | keep ambiguous dates as candidates (e.g. `19/1.16` → 19.01.2016 or 19.11.2016). |
| R4.4 | run an impact analysis: rules engine with every candidate and once without the entry. Same result → `no_impact` (shown only); different result → `impacts_result` (must be confirmed, otherwise "Information missing"). |
| R4.5 | for "I don't know", refer to the GP practice, the previous vaccination site or Infovac. |
| R4.6 | give the reason for every flag in one sentence. |

**Acceptance**
- [ ] No uncertain entry enters the status calculation unflagged
- [ ] Every flag states its reason in one sentence
- [ ] In testing, 100 % of automatically accepted entries are correct

## R5 Easy to check and correct

The pharmacist sees within seconds what is uncertain and corrects it with one click ("easy to check and correct").

| ID | The system must … |
|---|---|
| R5.1 | show the image crop of the row next to every uncertain value (cropped via bbox, sent as Base64, nothing stored). |
| R5.2 | sort the review list by impact: `impacts_result` first, then `no_impact`; entries without impact can be confirmed together. |
| R5.3 | offer three actions per entry: "Correct", "Change" (date as a field, vaccine as a choice from the mapping table), "Leave out". |
| R5.4 | show all entries below as an editable table. |
| R5.5 | show the status as a preview that recalculates immediately after every correction. |
| R5.6 | accept the corrected result via `POST /api/booklet/confirm` and pass the cleaned vaccination history to the evaluation (`/api/evaluate`). |
| R5.7 | output no final status until all `impacts_result` entries are confirmed. |

**Acceptance**
- [ ] A misread date can be corrected in under 5 seconds
- [ ] After a correction the status changes immediately
- [ ] No final status is output without confirmation of the `impacts_result` entries

## R6 Unknown vaccination status and cases for a doctor

The tool recognises cases that need a medical assessment and says so clearly, without a diagnosis.
Basis: `02_Cantonal_table.xlsx`, sheets `National_2027` and `Cantons`.

| ID | The system must … |
|---|---|
| R6.1 | check hard-stop rules as fixed rules before any calculation: immunodeficiency, pregnancy, unknown vaccination status without a vaccination record, live vaccines, post-exposure vaccinations (except tetanus after injury with complete primary immunisation), catching up primary immunisation against diphtheria/tetanus/polio, mpox. |
| R6.2 | derive an unknown status from the booklet: if no primary immunisation against diphtheria/tetanus is evident (too few doses, only one copied entry) → "doctor needed" instead of "Catch-up needed". |
| R6.3 | apply cantonal exclusions from the `Cantons` sheet (e.g. ZH: live vaccines, pregnancy, immunodeficiency, autoimmune disease). |
| R6.4 | word it neutrally ("A medical assessment is needed for this case"), with source (document, version, date), without reasoning about diseases. |

**Acceptance**
- [ ] Every hard-stop rule has a test case
- [ ] A booklet without primary immunisation leads to "doctor needed"
- [ ] The message names the source (document, version, date)

## R7 Speed: under 30 seconds, never over 1 minute

Reading counts towards the response time; the reader must finish in 10–20 seconds.

| ID | The system must … |
|---|---|
| R7.1 | send all pages and row crops to the model in parallel. |
| R7.2 | scale images down to about 2000 px wide. |
| R7.3 | run the second pass only where needed (not for a printed label with clear legibility). |
| R7.4 | show progress ("Page 2 of 4 read …"). |
| R7.5 | stop after 45 seconds, show what has been read so far and mark the rest as "Information missing". |
| R7.6 | log the duration from upload to display (duration only, no content). |

**Acceptance**
- [ ] B1–B5 are each read in under 20 seconds
- [ ] Upload + review + status takes under 60 seconds in testing
- [ ] On a timeout a partial result appears instead of an error

## R8 Privacy: store nothing

Photos and read data are stored nowhere, neither in the backend nor in the browser.

| ID | The system must … |
|---|---|
| R8.1 | be stateless: no database, no files on disk; uploads in memory only, discarded afterwards. |
| R8.2 | use no browser storage (no localStorage, no cookies for content); "New person" clears the state. |
| R8.3 | minimise data: do not read name and address, only the date of birth. |
| R8.4 | log only durations and error codes, no images and no values read. |
| R8.5 | run the model locally (Ollama on localhost); no cloud LLM. Use only fictional booklets during the hackathon. |
| R8.6 | make privacy visible: a note in the UI ("Photos are deleted after reading") and a slide in the pitch. |

**Acceptance**
- [ ] After a run, no images or data remain on the server
- [ ] Reloading the page shows no earlier data
- [ ] The logs contain no content from the booklet

## R9 Robust with unknown booklets

The jury may upload a booklet we have never seen; the reader must not be tailored to B1–B5.

| ID | The system must … |
|---|---|
| R9.1 | work without hard-coded positions, page numbers or names from B1–B5; recognise page types only by the printed header (DE, FR, IT). |
| R9.2 | have a broad mapping table: besides B1–B5 also common abbreviations and spellings of the 8 vaccines (Td, dT, dTpa, DTPa-IPV, Grippe, Influenza, Covid, FSME/TBE, Zona, Herpes zoster, Pneumo, Méningo, RSV/VRS …). |
| R9.3 | cope with poor photos: skewed, dark, blurry, shadowed, single page instead of double page, upside down. |
| R9.4 | show a vaccine without a match as "not mapped" – not discarded, not guessed. |
| R9.5 | process every page separately: if one page fails, the others continue and the page is reported as "not readable". |
| R9.6 | (process) keep 1–2 booklets out of tuning and test them only at the end. |

**Acceptance**
- [ ] A held-out booklet gives a correct result without code changes
- [ ] An unusable photo leads to a clear message, not a crash
- [ ] A single faulty page does not block the whole result

---

## Additional requirements (Z)

Not stated literally in the case description, but decisive for accuracy and safety. Z1–Z5 are critical.

| ID | Topic | The system must … | Priority |
|---|---|---|---|
| Z1 | Missing pages | record which sections were uploaded; if a page is missing: "TBE page not uploaded" instead of "no entry". | Critical |
| Z2 | Product type | keep type/valency in the mapping table (PCV13/15/20/21 vs. PPV23, Zostavax vs. Shingrix, TBE vaccine, high-dose flu) and use it in the rules. | Critical |
| Z3 | Invalid doses | check minimum age and minimum intervals; doses given too early do not count towards the series. | Critical |
| Z4 | Duplicate entries | merge combination vaccines appearing on several pages by date and product and count them only once. | Critical |
| Z5 | Pharmacy canton | apply the cantonal rule of the pharmacy's location, not the person's canton of residence (fixed setting or input). | Critical |
| Z6 | Allergies and remarks | show entries in these fields and flag them for review, not interpret them. Decide the trade-off with data minimisation deliberately. | Important |
| Z7 | Date of birth missing | ask for the age when no date of birth is readable, not continue calculating. | Important |
| Z8 | Person under 16 | detect from the date of birth: no vaccination in the pharmacy. | Important |
| Z9 | Crossed-out entries, EXP before vaccination date | flag them and send them to review, not interpret them. | Important |
| Z10 | Several booklets | merge old and new booklet, foreign or WHO vaccination card from several uploads. | Should |
| Z11 | Manual entry | offer a fallback when the model is unreachable or the photo is unusable (important for the live demo). | Should |
| Z12 | No vaccination booklet | detect when no vaccination record was uploaded and say so clearly. | Should |
| Z13 | Due soon | show "Due from 15 Dec 2026" in addition to "Up to date". | Should |
| Z14 | Co-administration | answer "flu and shingles today, allowed together?" (GSK presentation, slide 10) with rules from the vaccination plan, chapter "General notes" (e.g. intervals for live vaccines). Mainly concerns the counter assistant; should appear in the demo. | Critical (counter assistant) |
| Z15 | Season boundary flu/COVID | define as a fixed rule with source from when a dose counts for the new season. | Important |

## Bonus (creativity, 10 %)

| ID | Idea |
|---|---|
| X1 | Show the impact analysis: "This uncertainty does not change the result" – demo it in the pitch with B1 (TBE `19/1.16`). |
| X2 | Printed labels take precedence over handwriting. |
| X3 | Read further vaccinations (MMR, hepatitis A/B, HPV, polio), without mandatory status. |
| X4 | Recognise multilingual templates (DE, FR, IT). |
| X5 | Reminder for the next dose (e.g. "2nd dose herpes zoster from 15 Dec 2026") in the patient explainer, as a calendar entry to take home. |
| X6 | English or Italian as an additional language. |

## Checklist before the pitch

- [ ] The prototype is reachable for the jury (link or laptop with upload)
- [ ] B1–B5 run through, results match the ground truth
- [ ] A held-out booklet and a poor photo have been tested
- [ ] Every uncertainty with impact is flagged and can be corrected
- [ ] All 8 vaccines have a status, at least 2 with "Show calculation"
- [ ] DE and FR give the same status
- [ ] A case for a doctor is shown clearly
- [ ] Whole flow under 60 seconds, goal 30
- [ ] No data on the server, in the browser or in logs
- [ ] Pitch metrics: share of correctly read fields, precision of automatically accepted entries, share of entries needing review, duration
- [ ] Open questions to the mentors resolved: 6 or 8 vaccines, status when there is no recommendation
