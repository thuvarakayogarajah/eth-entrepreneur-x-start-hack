# UX design: pharmacist and patient

Design rationale for the counter tool. Target from the brief: a sourced answer in under 30 seconds, 1 minute maximum.

## 1. Who uses it, where

| | Pharmacist | Patient |
|---|---|---|
| Situation | Standing at a busy counter, talking to the patient, others waiting | Standing across the counter, possibly nervous, possibly not speaking the pharmacist's language |
| Device | Desktop or tablet at the counter, mouse/keyboard or touch | Sees the screen when it is turned towards them, or takes a printout |
| Goal | Decide fast and safely: due? which vaccine? may I give it here? | Understand in plain words what is recommended, why, and what happens next |
| Fear | Giving a wrong answer, missing a contraindication, being slow | Being pushed into something, not understanding, privacy |
| Needs | Answer first, sources one click away, only the questions that change the answer | Short, neutral text, big type, own language, something to take home |

## 2. The three counter situations

1. **"Can I get the flu shot today?"** A question about one vaccine.
2. **"What should I get?"** The pharmacist checks everything for this person.
3. **"Here is my booklet."** The history comes from paper.

All three need the same three facts: **who** (age, risk checks), **what was given before** (history), and **where** (the pharmacy's canton). The old design split them into two tabs with duplicated forms and made the pharmacist pick one vaccine first.

## 3. Problems in the first demo

| Problem | Effect at the counter |
|---|---|
| Canton entered per patient | The pharmacy's canton never changes, but had to be picked every time |
| One vaccine at a time, plus a separate "Check all" table | Two ways to do the same thing; "Check all" needed history typed into a different table |
| Booklet tab duplicated the patient form | Facts entered twice; easy to get out of sync |
| "Show answer" button | Extra click; the answer did not follow changes |
| Same language for pharmacist and patient | A German-speaking pharmacist cannot show a French explanation without switching the whole tool |
| No "next patient" | Previous patient's data stays on screen (privacy and mix-ups) |

## 4. Design decisions

1. **Pharmacy canton is a setting**, chosen once in the header and kept on this device. It is not patient data.
2. **One workspace, one history.** Left: patient facts and vaccination history. Right: results for all 8 vaccines. A booklet photo is just another way to fill the same history list (photo shown next to the list while transcribing; automatic reading plugs in here later).
3. **Live results, no submit button.** Every change re-evaluates immediately, which also covers the jury's "change one fact" test.
4. **Answer first, sorted by what to do.** A summary line ("2 can be given today · 1 needs a doctor · 3 missing information"), then groups: *Give today*, *Doctor needed*, *Missing information*, *Nothing to do now*. Each row shows status (icon + text, never colour alone), one-line reason, whether this pharmacy may give it, and the next date.
5. **Progressive disclosure.** Reasons, "Show calculation", rule source and cantonal source open inside the row, so sourcing is one click away without cluttering the overview.
6. **Hard stops are impossible to miss.** Pregnancy, immunodeficiency, no vaccination record or age under 16 show a banner above all results.
7. **Risk checks are big toggle buttons** (pressed state + icon), faster to hit than small checkboxes.
8. **Patient view with its own language.** Full-screen, large type, only plain-language cards: what it protects against, what we recommend for you, what happens next. Separate language switch; print button for a take-home sheet.
9. **"New patient" clears everything** in one click, with a short undo window instead of a confirmation dialog (fast, but forgiving).
10. **Accessible by default:** Atkinson Hyperlegible font, 40 px+ targets, visible focus, labels on every control, errors next to the field, light and dark mode, reduced motion respected.

## 5. Flow (target times)

| Step | Pharmacist action | Time |
|---|---|---|
| 1 | Type age | 3 s |
| 2 | Tap any risk check that applies | 3 s |
| 3 | Add history (2–4 entries by hand, or photo + entries) | 10–20 s |
| 4 | Read the summary and the *Give today* group | 3 s |
| 5 | Optional: open a row for source / calculation | 3 s |
| 6 | Optional: show the patient view in the patient's language, print | 5 s |

## 6. Out of scope for the demo

Automatic booklet reading (local model), verified rules from the engine, insurance coverage per vaccine, QR hand-off.
