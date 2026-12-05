# Data

Everything comes from the GSK data pack (frozen 2 December 2026). **Internal to the team: do not share outside, keep the repo private.**

| Path | What | Edit? |
|---|---|---|
| `pack/` | Unchanged copy of the data pack (originals, for provenance) | Never |
| `sources.json` | One entry per document, table, booklet page and link (ID, title, publisher, version, URL, retrieved on). Source IDs `D01`–`D05`, `T01`, `B1.1`–`B5.2`, `L01`–`L04` | Generated |
| `cantons.json` | Cantonal table: 26 cantons × 8 vaccines (permission, min. age, prescription, note, pharmaSuisse value, source per row), general conditions per canton, federal rules from 01.01.2027 | Generated |
| `text/D01.md` … `D05.md` | Text of each official PDF, split by `## Page N` (N = PDF page index, 1-based). Use it to find and quote exact passages | Generated |
| `rules/passages.json` | Exact quotes behind the rules: document ID, page, passage. Checked by `PassageTests` (must appear verbatim on that page of `text/`) | By hand |
| `booklet/products.csv` | Booklet reader: written spellings (brands, abbreviations) → antigens. See `docs/booklet-reader.md` | By hand |

Regenerate after changing anything in `pack/` (needs `brew install poppler`):
```bash
dotnet run scripts/convert-data.cs
```
The output is deterministic, so a clean `git diff` after regenerating means nothing changed.

## Documents

| ID | Document | Version |
|---|---|---|
| D01 | BAG/EKIF, Schweizerischer Impfplan 2026 (50 p.) | Stand Februar 2026 |
| D02 | BAG, Referenzdokument Prophylaktische Impfungen, KLV Art. 12a (21 p.) | Version of 01.01.2027 |
| D03 | BAG, Kommentar zu den Änderungen der KLV vom 9. Juni 2026 (7 p.) | Published 24.06.2026 |
| D04 | pharmaSuisse, Erlaubte Impfungen in der Apotheke nach Kantonen (1 p.) | Stand 11.11.2026 |
| D05 | BAG Bulletin 2026, RSV recommendations (12 p.) | Published 29.09.2026 |

Precedence (from the pack): official document > cantonal table; cantonal text > pharmaSuisse.

## Things to know

- **"Today" for the booklets is 5 December 2026.**
- **Booklets** (`pack/03_Vaccination_booklets/`): 5 fictional patients, B1 Meier (ZH, DE), B2 Rochat (NE, FR), B3 Zbinden (BE, DE), B4 Furrer (VS, DE), B5 Morand (VD, FR). Handwritten, brand names, some entries unreadable on purpose. Not shipped in the app.
- **Cantonal permission values:** `allowed`, `not_in_cantonal_list` (doctor needed), `follow_up_doses_only` (first dose by a doctor).
- **pharmaSuisse vs cantonal text:** `permissionDiffersFromPharmaSuisse` is a plain comparison of the two permission values (true only for NE pneumococcal and NE meningococcal). Other differences are only in the `note` text, e.g. NE shingles: cantonal min. age 65, pharmaSuisse no age limit.
- **D04 text has no allowed/not-allowed information:** the PDF uses cell colours. Use the `pharmaSuisse` field in `cantons.json`.
- **PDF text is machine-extracted.** Tables can come out in odd order. Always check a passage against the PDF page before putting it in a rule.
