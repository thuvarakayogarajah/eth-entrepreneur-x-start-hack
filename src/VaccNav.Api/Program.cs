using Microsoft.AspNetCore.StaticFiles;
using VaccNav.Api;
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
// Phone hand-off: the booklet is scanned in the mobile app and sent straight to the browser over a direct connection.
// This server only introduces the two (pairing rooms, WebRTC set-up); it never sees the booklet.
var pairing = builder.Configuration.GetSection("Pairing").Get<PairingOptions>() ?? new PairingOptions();
builder.Services.AddSingleton(pairing);
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<PairingRooms>();
builder.WebHost.ConfigureKestrel(k => k.Limits.MaxRequestBodySize = 1024 * 1024);

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

// The phone port (Docker: published to the local network) serves only pairing and the phone test page.
app.UsePhonePortFilter(pairing.PhonePort);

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
api.MapPairingEndpoints();

app.MapFallbackToFile("index.html");

app.Run();
