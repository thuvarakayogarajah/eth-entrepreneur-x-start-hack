// Builds the rules engine and booklet analysis (src/VaccNav.Wasm) to WebAssembly into public/engine/_framework, where the app loads it.
// Rebuilds only when an input is newer than the build. Without a .NET SDK (e.g. the Docker node stage, which gets a
// prebuilt copy) an existing build is used as is.
// Usage: node scripts/build-engine.mjs [--force]
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const root = path.resolve(web, '..')
const out = path.join(web, 'public', 'engine', '_framework')
const marker = path.join(out, 'dotnet.js')
const inputs = ['src/VaccNav.Engine', 'src/VaccNav.Booklet', 'src/VaccNav.Wasm', 'data/cantons.json', 'data/sources.json', 'data/rules', 'data/booklet', 'Directory.Build.props']

function newest(p) {
  if (!existsSync(p)) return 0
  const s = statSync(p)
  if (!s.isDirectory()) return s.mtimeMs
  return Math.max(0, ...readdirSync(p).filter(n => n !== 'bin' && n !== 'obj').map(n => newest(path.join(p, n))))
}

function hasDotnet() {
  try {
    execFileSync('dotnet', ['--version'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

const force = process.argv.includes('--force')
const built = existsSync(marker) ? statSync(marker).mtimeMs : 0
const changed = Math.max(...inputs.map(i => newest(path.join(root, i))))

if (!force && built && built >= changed) {
  console.log('engine: up to date')
} else if (!hasDotnet()) {
  if (!built) {
    console.error('engine: public/engine is missing and no .NET SDK was found. Install .NET 10 or copy a prebuilt engine.')
    process.exit(1)
  }
  console.warn('engine: no .NET SDK found, using the existing build in public/engine')
} else {
  const tmp = mkdtempSync(path.join(tmpdir(), 'vaccnav-engine-'))
  try {
    execFileSync('dotnet', ['publish', path.join(root, 'src/VaccNav.Wasm'), '-c', 'Release', '-o', tmp, '--nologo', '-v', 'quiet'], {
      stdio: 'inherit',
    })
    rmSync(out, { recursive: true, force: true })
    // Precompressed copies are not needed: the PWA caches the files and the server compresses nothing it does not have to.
    cpSync(path.join(tmp, 'wwwroot', '_framework'), out, {
      recursive: true,
      filter: src => !src.endsWith('.gz') && !src.endsWith('.br'),
    })
    console.log('engine: built to public/engine/_framework')
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}
