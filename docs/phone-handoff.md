# Phone hand-off (booklet scanning on the phone)

The vaccination booklet is scanned and transcribed in the **mobile app** (on the phone). The result goes **directly
from the phone to the browser** at the counter over an encrypted WebRTC data channel, and is analysed there, in the
browser (the same WebAssembly module as the rules engine). The server only introduces the two devices, like a quiz
game PIN: it passes the connection set-up and never sees the booklet.

```
 Counter browser                    Server (this app)                 Phone (mobile app)
 ───────────────                    ─────────────────                 ──────────────────
 POST /api/pair  ───────────────▶   room, code, keys
 show QR + code                                                       scan QR
                                    ◀────────── POST /api/pair/{r}/join   (shows the same code)
 SSE "joined"   ◀───────────────
 offer (SDP)    ───── signal ────▶  ─────── SSE "signal" ───────────▶  answer (SDP)
 SSE "signal"   ◀───────────────    ◀──────── POST …/signal ─────────
 ════════════════ direct, encrypted data channel "booklet" (DTLS) ═════════════════
 hello  ◀──────────────────────────────────────────────────────────── hello
                                                                      progress, page, page, …, done
 ack / received ─────────────────────────────────────────────────────▶
 analyse in the browser → review list → history
```

## Pairing (signalling) API

All under `/api/pair`. In memory only; nothing is logged or stored. A room expires after 10 minutes (`Pairing:RoomMinutes`),
takes one phone, and is closed by the browser as soon as the data channel is open.

| Request | Who | |
|---|---|---|
| `POST /api/pair` | browser | → `{ room, code, hostKey, phoneKey, phoneBaseUrl, expiresAt, iceServers }`. Not available on the phone port. |
| `POST /api/pair/{room}/join` | phone | header `X-Pair-Key: <phone key>` → `{ code, expiresAt, iceServers }`. 404 unknown or expired, 401 wrong key, 409 a phone already joined. |
| `GET /api/pair/{room}/events?key=<key>` | both | Server-sent events: `open`, `joined` (to the browser), `signal` (data = the other side's message), `closed`, `expired`. |
| `POST /api/pair/{room}/signal` | both | header `X-Pair-Key`, body: any JSON up to 64 KB, passed to the other side as a `signal` event. |
| `DELETE /api/pair/{room}` | both | header `X-Pair-Key`. Closes the room for both. |

**QR code content:** `{base}/phone.html#r=<room>&k=<phoneKey>`. `base` is `phoneBaseUrl` when configured (Docker:
`http://<computer address>:8080`, set by `scripts/start.sh`), else the address the counter app was opened with. Room
and key are in the URL fragment, so they never appear in a server log. The mobile app reads `r` and `k` from the
fragment and uses `base` as the server address; a browser that opens the link gets a hint to use the app (the phone test page in development only, `npm run dev`).

**Code:** 6 digits, shown on the counter screen and, after joining, on the phone. The pharmacist checks they match.

**Signals** (JSON, non-trickle ICE: the description already contains the network candidates):
`{ "type": "offer", "sdp": "…" }` from the browser, `{ "type": "answer", "sdp": "…" }` from the phone. The browser
creates the data channel `booklet` (ordered, reliable); the phone receives it.

**Network:** `iceServers` is empty by default: no STUN/TURN, nothing leaves the local network. Phone and computer must be
on the same Wi-Fi, and that network must let devices talk to each other (guest networks often do not). Desktop Chrome
hides the computer's local address behind an mDNS name (`….local`); the phone's WebRTC stack must resolve it (libwebrtc
on iOS and Android does). If a direct path is impossible, the browser says so after 20 s; STUN servers can be configured
in `Pairing:IceServers` (a TURN relay would carry the encrypted data through a third party; not recommended).

## Messages on the data channel

Text frames, UTF-8 JSON. A message longer than 16 000 characters is split into chunks:
`{ "type": "chunk", "id": "<random>", "index": 0, "count": 5, "data": "<part of the JSON text>" }`, reassembled in
order of `index`. Protocol version: `helvaxtia-booklet/1`.

**Phone → browser**

| Message | |
|---|---|
| `{ "type": "hello", "protocol": "helvaxtia-booklet/1", "app": "Helvaxtia iOS 1.0" }` | First message. A different protocol is refused. |
| `{ "type": "progress", "pages_scanned": 1, "pages_total": 3 }` | Optional, while scanning. |
| `{ "type": "page", "page": { … } }` | One per page, see below. Sending a page number again replaces it. |
| `{ "type": "done", "pages": 3 }` | All pages sent: the browser analyses the booklet. |
| `{ "type": "cancel" }` | The user cancelled on the phone. |

**Browser → phone:** `{ "type": "hello", "protocol": …, "code": "123456" }`, `{ "type": "ack", "page": 2 }` per page,
`{ "type": "received", "pages": 3, "entries": 9 }` after the analysis, or `{ "type": "error", "code": "protocol" | "invalid" | "analysis" }`.

**Page** (the reader's former transcript format, snake_case; the phone **only transcribes**, it decides nothing):

```json
{
  "page": 2,
  "page_header": "Diphtherie / Tetanus / Pertussis",
  "birthdate_raw": null,
  "rows": [
    {
      "row": 1,
      "bbox": [0.04, 0.15, 0.78, 0.27],
      "date_raw": "12.04.2014",
      "product_raw": null,
      "label": { "brand": "Boostrix", "subtitle": "dTpa", "lot": "AC52B123", "exp": "03/2016" },
      "notes_raw": null,
      "legibility": "clear",
      "crop": "data:image/jpeg;base64,…"
    }
  ]
}
```

- Write what is on the paper, character for character; `?` for a character that cannot be read. Never complete or
  correct (no "12.4.99" → "12.04.1999"); the analysis handles Swiss dates, two-digit years and misread letters.
- `date_raw`: the vaccination date as written, never the label's EXP date. `product_raw`: handwriting; `label`: a
  printed sticker (a stamp is never a label). `notes_raw`: "1re dose", "Booster", "lt. Pat", …
- `legibility`: `clear`, `partial` or `illegible`.
- `birthdate_raw` only on the personal-data page. **Never send name, address or stamp text.**
- `crop` (optional): a small image of the row (JPEG, PNG or WebP data URL, up to ~300 KB), shown to the pharmacist when
  an entry needs checking. Kept in the browser's memory only.
- Limits: 40 pages, 60 rows per page, 200 characters per text field. Larger is refused or cut.

Every entry from the phone counts as read once (`SINGLE_PASS`), shown as information only: a clean row counts as sure.
Entries with a doubt (`legibility` partial or illegible, `?`, a repaired or unclear date, an unknown name, an implausible
date) go to the review when they could change the result. So mark `legibility` honestly: it is what makes a row checked.
The analysis is the same fixed logic as before (`src/VaccNav.Booklet`, see [booklet-reader.md](booklet-reader.md)).

## Running it

- **Docker:** `scripts/start.sh` (finds this computer's address, sets `PUBLIC_BASE_URL`, publishes the phone port 8080
  on the local network; the counter app stays on 127.0.0.1). On the phone port only pairing and `phone.html` are served.
- **Development:** `dotnet run --project src/VaccNav.Api` and `cd web && npm run dev -- --host`, then open the counter app
  via the computer's address (`http://<address>:5173`), so the QR code points somewhere the phone can reach (the API
  must accept that host: `AllowedHosts=*`). Or set `Pairing__PublicBaseUrl`.
- **Test without the mobile app** (development only, `npm run dev`): scan the QR code with any phone camera, or open
  its link in a second browser: the phone test page (`web/phone.html`) joins, shows the code and sends a fictional sample booklet over the same channel.
