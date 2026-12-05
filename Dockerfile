# syntax=docker/dockerfile:1

# 1) Rules engine and booklet analysis compiled to WebAssembly: both run in the browser, patient data never leaves it.
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS engine
WORKDIR /src
COPY global.json Directory.Build.props ./
COPY src/VaccNav.Engine/ src/VaccNav.Engine/
COPY src/VaccNav.Booklet/ src/VaccNav.Booklet/
COPY src/VaccNav.Wasm/ src/VaccNav.Wasm/
COPY data/cantons.json data/sources.json data/
COPY data/rules/ data/rules/
COPY data/booklet/ data/booklet/
RUN dotnet publish src/VaccNav.Wasm -c Release -o /engine \
    && find /engine -name '*.gz' -delete -o -name '*.br' -delete

# 2) Frontend build (uses the engine from stage 1; there is no .NET SDK here)
FROM node:24-alpine AS web
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
COPY --from=engine /engine/wwwroot/_framework public/engine/_framework
# The frontend imports the generated canton table from ../data.
COPY data/cantons.json /src/data/cantons.json
RUN npm run build

# 3) Backend publish (framework-dependent; the runtime image provides ASP.NET Core)
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS api
WORKDIR /src
COPY global.json Directory.Build.props VaccNav.slnx ./
COPY src/VaccNav.Api/VaccNav.Api.csproj src/VaccNav.Api/
COPY src/VaccNav.Engine/VaccNav.Engine.csproj src/VaccNav.Engine/
RUN dotnet restore src/VaccNav.Api
COPY src/ src/
COPY data/ data/
COPY --from=web /src/web/dist web/dist
RUN dotnet publish src/VaccNav.Api -c Release -o /app --no-restore \
    -p:PublishSingleFile=false -p:SelfContained=false -p:OpenApiGenerateDocuments=false

# 4) Runtime: chiseled image (no shell, non-root), "extra" variant keeps ICU for de/fr/it cultures
FROM mcr.microsoft.com/dotnet/aspnet:10.0-noble-chiseled-extra
WORKDIR /app
COPY --from=api /app ./
# appsettings.json binds to localhost only; inside the container listen on all interfaces. 5163: the counter app
# (compose publishes it to 127.0.0.1 only). 5164: the phone port, which serves only pairing and the phone test page.
ENV URLS="http://0.0.0.0:5163;http://0.0.0.0:5164" \
    Pairing__PhonePort=5164 \
    ASPNETCORE_HTTP_PORTS= \
    DOTNET_CLI_TELEMETRY_OPTOUT=1
EXPOSE 5163 5164
USER $APP_UID
ENTRYPOINT ["dotnet", "VaccNav.Api.dll"]
