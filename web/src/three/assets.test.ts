import { existsSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

test('every manifest model has a glb and a poster under 2 MiB', () => {
  const { models } = JSON.parse(readFileSync('public/models/manifest.json', 'utf8'))
  expect(models).toHaveLength(12)
  for (const m of models) {
    expect(existsSync(`public/models/${m.file}`)).toBe(true)
    expect(existsSync(`public/models/posters/${m.id}.png`)).toBe(true)
    expect(m.bytes).toBeLessThan(2 * 1024 * 1024) // workbox precache limit
  }
})
