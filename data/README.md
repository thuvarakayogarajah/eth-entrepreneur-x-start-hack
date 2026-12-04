# Data

- `sources/`: provided official documents (BAG vaccination plan, federal reference document, metadata file with version + date per doc, cantonal Excel). Frozen 2 Dec 2026.
- `rules/`: YAML rules. Each rule = conditions + outcome + source reference (doc ID, version, date, page, exact passage).
- `booklets/`: fictional booklet scans for testing and the demo. Not shipped in the app.

Everything in `sources/` and `rules/` is bundled into the published executable.
