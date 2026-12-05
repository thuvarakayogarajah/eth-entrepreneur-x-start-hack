using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.StaticFiles;
using VaccNav.Api;
using VaccNav.Booklet;
using VaccNav.Engine.History;
using VaccNav.Engine.Rules;

// Content root = app folder, so wwwroot/ and data/ resolve next to the binary (also inside the single-file bundle).
var builder = WebApplication.CreateBuilder(new WebApplicationOptions
{
    Args = args,
    ContentRootPath = AppContext.BaseDirectory,
});

builder.Services.AddOpenApi();
builder.Services.AddProblemDetails();

// Rules engine: loads the cantonal table, source register and quoted passages once; fails at startup if invalid.
var rules = builder.Configuration.GetSection("Rules").Get<RulesOptions>() ?? new RulesOptions();
builder.Services.AddSingleton(rules);
builder.Services.AddSingleton(RuleData.Load(Path.Combine(builder.Environment.ContentRootPath, rules.DataPath)));
builder.Services.AddSingleton<RulesEngine>();
// The booklet reader asks the real rules whether an uncertain entry changes the answer (registered before the reader).
builder.Services.AddSingleton<IHistoryEvaluator, RulesHistoryEvaluator>();

// Booklet reader: local Ollama only (the base URL is checked to be on this device).
builder.Services.AddBookletReader(builder.Configuration, builder.Environment.ContentRootPath);
builder.Services.AddHostedService<BookletWarmUp>();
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
// .glb (the 3D germ models) is not in ASP.NET's default MIME table; without it the files are not served.
var contentTypes = new FileExtensionContentTypeProvider();
contentTypes.Mappings[".glb"] = "model/gltf-binary";
app.UseStaticFiles(new StaticFileOptions { ContentTypeProvider = contentTypes });

var api = app.MapGroup("/api");
api.MapGet("/health", () => Results.Ok(new { status = "ok" }))
    .WithName("GetHealth");
api.MapAssessEndpoints();
api.MapBookletEndpoints();

app.MapFallbackToFile("index.html");

app.Run();
