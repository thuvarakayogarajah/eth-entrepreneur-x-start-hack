// Which germ models belong to which vaccine. The models are schematic illustrations (pathogen-models/ in the
// hackathon folder generates them); they make no factual claim and carry no source.
import type { Vaccine } from '@/lib/rules'

export const PATHOGEN_IDS = [
  'influenza',
  'sars-cov-2',
  'tbe-virus',
  'varicella-zoster',
  'poliovirus',
  'rsv',
  'pneumococcus',
  'meningococcus',
  'bordetella-pertussis',
  'clostridium-tetani',
  'corynebacterium-diphtheriae',
  'antibody',
] as const
export type PathogenId = (typeof PATHOGEN_IDS)[number]

/**
 * Poliovirus is not shown for the DTP booster: the engine does not know whether the booster includes polio.
 */
export const PATHOGENS_BY_VACCINE: Record<Vaccine, PathogenId[]> = {
  influenza: ['influenza'],
  covid19: ['sars-cov-2'],
  tbe: ['tbe-virus'],
  herpes_zoster: ['varicella-zoster'],
  dtp_booster: ['corynebacterium-diphtheriae', 'clostridium-tetani', 'bordetella-pertussis'],
  pneumococcal: ['pneumococcus'],
  meningococcal: ['meningococcus'],
  rsv: ['rsv'],
}

/**
 * Germs for which "antibodies dock onto the germ" is a fair picture. Not for tetanus and diphtheria
 * (toxoid vaccines: the antibodies target the toxin) or shingles (protection is largely T-cell based).
 */
export const PROTECT_STORY: ReadonlySet<PathogenId> = new Set<PathogenId>([
  'influenza',
  'sars-cov-2',
  'tbe-virus',
  'rsv',
  'poliovirus',
  'pneumococcus',
  'meningococcus',
])

/** Model part the antibodies dock onto in the protection story. */
export const DOCK_ON: Partial<Record<PathogenId, string>> = {
  influenza: 'spikes_HA',
  'sars-cov-2': 'spikes_S',
  'tbe-virus': 'protein_E_centre',
  rsv: 'spikes_F',
  poliovirus: 'capsid',
  pneumococcus: 'capsule',
  meningococcus: 'capsule',
}

const base = () => import.meta.env?.BASE_URL ?? '/'
export const modelUrl = (id: PathogenId) => `${base()}models/${id}.glb`
export const posterUrl = (id: PathogenId) => `${base()}models/posters/${id}.png`
