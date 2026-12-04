# syntax=docker/dockerfile:1

# 1) Frontend build
FROM node:24-alpine AS web
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
# The frontend imports the generated canton table from ../data.
COPY data/cantons.json /src/data/cantons.json
RUN npm run build

# 2) Backend publish (framework-dependent; the runtime image provides ASP.NET Core)
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS api
WORKDIR /src
COPY global.json Directory.Build.props VaccNav.slnx ./
COPY src/VaccNav.Api/VaccNav.Api.csproj src/VaccNav.Api/
COPY src/VaccNav.Engine/VaccNav.Engine.csproj src/VaccNav.Engine/
COPY src/VaccNav.Booklet/VaccNav.Booklet.csproj src/VaccNav.Booklet/
RUN dotnet restore src/VaccNav.Api
COPY src/ src/
COPY data/ data/
COPY --from=web /src/web/dist web/dist
RUN dotnet publish src/VaccNav.Api -c Release -o /app --no-restore \
    -p:PublishSingleFile=false -p:SelfContained=false -p:OpenApiGenerateDocuments=false

# 3) Runtime: chiseled image (no shell, non-root), "extra" variant keeps ICU for de/fr/it cultures
FROM mcr.microsoft.com/dotnet/aspnet:10.0-noble-chiseled-extra
WORKDIR /app
COPY --from=api /app ./
# appsettings.json binds to localhost only; inside the container listen on all interfaces (compose publishes to 127.0.0.1).
ENV URLS=http://0.0.0.0:5163 \
    ASPNETCORE_HTTP_PORTS= \
    DOTNET_CLI_TELEMETRY_OPTOUT=1
EXPOSE 5163
USER $APP_UID
ENTRYPOINT ["dotnet", "VaccNav.Api.dll"]
