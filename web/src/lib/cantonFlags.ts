// Coats of arms bundled with the app (see assets/cantons/SOURCE.md), keyed by canton code.
const files = import.meta.glob<string>('../assets/cantons/*.svg', { eager: true, query: '?url', import: 'default' })

export const CANTON_FLAGS: Record<string, string> = Object.fromEntries(
  Object.entries(files).map(([path, url]) => [path.match(/([A-Z]{2})\.svg$/)![1], url]),
)
