# Vaccination Navigator for Swiss Pharmacies

Counter assistant that tells a pharmacist, in under 30 seconds, whether a person aged 16+ is due for a vaccination, which one, and whether the pharmacy may give it in that canton. Every answer is backed by explicit coded rules with sources. Runs entirely on the local machine; no patient data leaves the device.

## Prerequisites
- .NET SDK 10 (pinned in `global.json`)
- Node.js 24+ and npm

## Run in development
```bash
dotnet run --project src/VaccNav.Api   # API on http://localhost:5163
cd web && npm install && npm run dev  # UI on http://localhost:5173
```

## Test
```bash
dotnet test
```

## Build a single executable
```bash
scripts/publish.sh win-x64      # or osx-arm64, linux-x64
```
Output: `artifacts/<runtime>/VaccNav.Api(.exe)`. Start it and open http://localhost:5163.

## Run with Docker
```bash
scripts/start.sh                   # http://localhost (also :5163); then start/stop from Docker Desktop
```
The counter app is bound to 127.0.0.1 only. `scripts/start.sh` also publishes the phone port 8080 on the local network
(pairing only) and puts this computer's address into the QR code, so the mobile app can connect. Plain
`docker compose up -d --build` works too, without phone pairing.

## Booklet scanning
The booklet is scanned in the mobile app and sent directly to the counter browser (WebRTC, same Wi-Fi). The server only
pairs the two devices with a QR code. See `docs/phone-handoff.md`; `phone.html` is a test stand-in for the app in development (`npm run dev`); the production build shows a hint to use the app.

See `CLAUDE.md` for architecture and conventions.
