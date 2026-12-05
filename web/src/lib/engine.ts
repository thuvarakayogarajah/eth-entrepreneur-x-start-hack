// The rules engine (C#, src/VaccNav.Engine) compiled to WebAssembly and run in this browser tab.
// The counter assessment never goes over the network: patient data stays in the browser.
// Built into public/engine/ by `npm run build:engine` (also run by dev and build).

type EngineExports = {
  Init(): void
  Today(): string
  Assess(requestJson: string): string
  /** The phone's booklet (docs/phone-handoff.md) -> BookletResult JSON. */
  AnalyzeBooklet(bookletJson: string): string
  /** ConfirmRequest JSON -> ConfirmResult JSON. */
  ConfirmBooklet(requestJson: string): string
  /** ProductSuggestion[] JSON. */
  BookletProducts(): string
}

type DotnetModule = {
  dotnet: {
    create(): Promise<{ getAssemblyExports(name: string): Promise<{ VaccNav: { Wasm: { EngineExports: EngineExports } } }> }>
  }
}

let loading: Promise<EngineExports> | undefined

/** Start the .NET runtime and load the rule data once; later calls reuse it. Call early to hide the start-up time. */
export function loadEngine(): Promise<EngineExports> {
  loading ??= (async () => {
    const url = new URL(`${import.meta.env.BASE_URL}engine/_framework/dotnet.js`, window.location.href).href
    const { dotnet } = (await import(/* @vite-ignore */ url)) as DotnetModule
    const runtime = await dotnet.create()
    const exports = (await runtime.getAssemblyExports('VaccNav.Wasm.dll')).VaccNav.Wasm.EngineExports
    exports.Init()
    return exports
  })()
  // Let a failed start be retried (e.g. after the files finished caching).
  loading.catch(() => (loading = undefined))
  return loading
}

/** Run the engine on a request; the JSON has the same shape as the local API's POST /api/assess. */
export async function runEngine(requestJson: string): Promise<string> {
  const engine = await loadEngine()
  return engine.Assess(requestJson)
}
