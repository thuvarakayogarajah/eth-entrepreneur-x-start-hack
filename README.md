# Vaccination Navigator for Swiss Pharmacies

Counter assistant that tells a pharmacist, in under 30 seconds, whether a person aged 16+ is due for a vaccination, which one, and whether the pharmacy may give it in that canton. Every answer is backed by explicit coded rules with sources. Runs entirely on the local machine; no patient data leaves the device.

## Prerequisites
- .NET SDK 10 (pinned in `global.json`)
- Node.js 24+ and npm
- Ollama (only for the booklet reader)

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
docker compose up -d --build       # http://localhost (also :5163); then start/stop from Docker Desktop
```
The port is bound to 127.0.0.1 only. The container talks to Ollama on the host (`host.docker.internal:11434`), because on macOS only native Ollama can use the GPU. To run Ollama in a container instead:
```bash
OLLAMA_BASE_URL=http://ollama:11434 docker compose --profile ollama up --build
```

See `CLAUDE.md` for architecture and conventions.
