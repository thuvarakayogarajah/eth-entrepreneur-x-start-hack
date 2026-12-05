using Microsoft.AspNetCore.Http.Features;
using VaccNav.Api;
using VaccNav.Booklet;

// Content root = app folder, so wwwroot/ and data/ resolve next to the binary (also inside the single-file bundle).
var builder = WebApplication.CreateBuilder(new WebApplicationOptions
{
    Args = args,
    ContentRootPath = AppContext.BaseDirectory,
});

builder.Services.AddOpenApi();
builder.Services.AddProblemDetails();

// Booklet reader: local Ollama only (the base URL is checked to be on this device).
builder.Services.AddBookletReader(builder.Configuration, builder.Environment.ContentRootPath);
var booklet = builder.Configuration.GetSection("Booklet").Get<BookletOptions>() ?? new BookletOptions();
builder.Services.Configure<FormOptions>(o => o.MultipartBodyLengthLimit = booklet.MaxPhotos * booklet.MaxPhotoBytes);
builder.WebHost.ConfigureKestrel(k => k.Limits.MaxRequestBodySize = booklet.MaxPhotos * booklet.MaxPhotoBytes + 1024 * 1024);

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

// Built frontend is served from wwwroot in the published exe; in dev the Vite server proxies /api here.
app.UseDefaultFiles();
app.UseStaticFiles();

var api = app.MapGroup("/api");
api.MapGet("/health", () => Results.Ok(new { status = "ok" }))
    .WithName("GetHealth");
api.MapBookletEndpoints();

app.MapFallbackToFile("index.html");

app.Run();
