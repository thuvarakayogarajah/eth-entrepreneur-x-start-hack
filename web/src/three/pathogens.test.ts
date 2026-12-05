import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

import { VACCINES } from '@/lib/rules'
import { DOCK_ON, PATHOGEN_IDS, PATHOGENS_BY_VACCINE, PROTECT_STORY, type PathogenId } from './pathogens'

test('every vaccine maps to at least one pathogen, ids exist in the manifest', () => {
  const ids = JSON.parse(readFileSync('public/models/manifest.json', 'utf8')).models.map((m: { id: string }) => m.id)
  for (const v of VACCINES) {
    expect(PATHOGENS_BY_VACCINE[v].length).toBeGreaterThan(0)
    for (const p of PATHOGENS_BY_VACCINE[v]) expect(ids).toContain(p)
  }
  expect(PATHOGENS_BY_VACCINE.dtp_booster).toEqual(['corynebacterium-diphtheriae', 'clostridium-tetani', 'bordetella-pertussis'])
})

test('protection story excludes toxoid and T-cell vaccines', () => {
  for (const p of ['clostridium-tetani', 'corynebacterium-diphtheriae', 'bordetella-pertussis', 'varicella-zoster'] as PathogenId[])
    expect(PROTECT_STORY.has(p)).toBe(false)
  for (const p of PROTECT_STORY) expect(DOCK_ON[p]).toBeTruthy()
})

test('all four locales have every pathogen name and the 3D strings', () => {
  for (const l of ['de', 'fr', 'en', 'it']) {
    const t = JSON.parse(readFileSync(`src/i18n/locales/${l}.json`, 'utf8'))
    for (const p of PATHOGEN_IDS) expect(t.pathogen?.[p], `${l} pathogen.${p}`).toBeTruthy()
    for (const k of ['show', 'caption', 'replay', 'close']) expect(t.pathogen3d?.[k], `${l} pathogen3d.${k}`).toBeTruthy()
  }
})
