# Challenge brief: The Trusted Vaccine Navigator

GSK case, START Hack League Zurich 2026 (4–6 December 2026). Summarised from the case pitch (`data/pack/05_GSK_PRESENTATION.pptx`, 3 Dec 2026) and the data pack README (`data/pack/00_README.pdf`).

## Context

From 1 January 2027, qualified pharmacists in Switzerland can give the vaccinations listed in Art. 12a KLV to people aged 16 and over at the cost of basic health insurance (OKP), without a medical order. Some cases still need a medical order, and each canton decides which vaccines its pharmacies may give. The answers exist (BAG, Infovac, Swissmedic, cantons, pharmaSuisse) but are scattered: long documents are slow to search, and paper booklets are hard to read.

## The challenge

A functional prototype of a publicly accessible tool that brings reliable vaccine information from official sources into one place. Safe and independent of GSK branding: a pharmacist gets a sourced answer in under 30 seconds.

## Three parts, one prototype (every team builds all three)

1. **Counter assistant (core):** the pharmacist asks a vaccination question and gets a correct, sourced answer while the patient waits.
2. **Patient explainer (Part A):** a short plain-language explanation on screen: what the vaccine protects against, why it is recommended, side effects. QR code or PDF is a bonus.
3. **Booklet reader (Part B):** scan the paper booklet, confirm unclear entries and get a status: **up to date, booster due, catch-up needed or information missing**. The tool also shows how the next dose date was calculated ("Show calculation").

Example: "Patient, 55 years old, wants flu and shingles vaccines today. Allowed together? Covered? Can I give it in my canton?"

## Vaccines in scope

Mandatory, with detailed status and calculation (8):
- Influenza
- COVID-19
- Tick-borne encephalitis (FSME / TBE)
- Herpes zoster (shingles)
- Diphtheria, tetanus, pertussis booster (± polio)
- Pneumococcal
- Meningococcal
- RSV

The tool reads all vaccines in the booklet; others (MMR, hepatitis, HPV, travel vaccines…) are a bonus.

## Six non-negotiables

1. **Cited answers:** every statement cites the exact passage, with link, version and date.
2. **Honest limits:** says "I don't know, check X"; asks only for facts that change the answer.
3. **Neutral:** never prefers one product or brand over another.
4. **General information:** no diagnoses; refers to a doctor when sources say so. The pharmacist decides.
5. **Multilingual:** German and French with identical results; English and Italian a bonus.
6. **Private by design:** fictional data only; nothing is stored, nothing leaves the device.

Canton and schedule rules must be explicit, not left to the model.

## Data pack rules

- Official documents are the reference. If anything disagrees with them, the official document wins.
- Use **5 December 2026** as "today" for the booklets.
- If a booklet entry cannot be read with certainty, say so rather than guess.
- Fictional data only. No medical advice. Cite sources. Keep the pack internal to the team.

## Judging

| Criterion | Weight | Meaning |
|---|---|---|
| Accuracy & sourcing | 40% | Correct, exactly sourced |
| Safety & feasibility | 30% | Asks, never guesses, private |
| Pharmacist usability | 20% | 30 s target, 1 min maximum |
| Creativity | 10% | Explainer and bonus ideas |

## Final presentation

1. **Live demo:** the full flow: booklet scan, vaccination status, counter questions and patient explanation, with sources shown.
2. **Live test:** the jury uses the same unseen cases for every team: 2–3 pharmacist questions and one booklet, then changes one fact or switches to French.
3. **Pitch:** benefits for pharmacists and patients, how a partner could adopt and run it, technical design and safety approach (accuracy test results if possible).
