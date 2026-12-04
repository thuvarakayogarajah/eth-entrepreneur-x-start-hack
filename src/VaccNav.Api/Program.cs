// Content root = app folder, so wwwroot/ and data/ resolve next to the binary (also inside the single-file bundle).
var builder = WebApplication.CreateBuilder(new WebApplicationOptions
{
    Args = args,
    ContentRootPath = AppContext.BaseDirectory,
});

builder.Services.AddOpenApi();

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

app.MapFallbackToFile("index.html");

app.Run();
