// Test-only helper: the model files from public/models as ArrayBuffers (vitest runs in Node).
import { readFileSync } from 'node:fs'

import type { PathogenId } from './pathogens'

export function buf(id: PathogenId): ArrayBuffer {
  const b = readFileSync(`public/models/${id}.glb`)
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
}
