// Turns the files the pharmacist picks (photos, iPhone HEIC, PDF scans) into page images the reader accepts.
// Everything happens in this browser: pdf.js and the HEIC decoder are bundled, nothing is fetched or sent.

/** One booklet photo (or rendered PDF page), in page order. Lives in memory only. */
export type BookletPhoto = { id: number; url: string; name: string; blob: Blob }

/** Same limits as the backend (Booklet:MaxPhotos, Booklet:MaxPhotoBytes). */
export const MAX_PHOTOS = 10
export const MAX_PHOTO_BYTES = 15 * 1024 * 1024
/** PDF pages are rendered about this wide; the backend scales to 2000 px anyway. */
const PDF_WIDTH = 2000

export const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif,application/pdf'

export type FileProblem = { name: string; reason: 'type' | 'size' | 'unreadable' | 'tooMany' }

type Kind = 'image' | 'heic' | 'pdf' | 'other'

function kindOf(f: File): Kind {
  const type = f.type.toLowerCase()
  const ext = f.name.toLowerCase().split('.').pop() ?? ''
  if (type === 'application/pdf' || ext === 'pdf') return 'pdf'
  // Chrome and Firefox often give HEIC files an empty type, so the extension decides too.
  if (type === 'image/heic' || type === 'image/heif' || ext === 'heic' || ext === 'heif') return 'heic'
  if (['image/jpeg', 'image/png', 'image/webp'].includes(type) || ['jpg', 'jpeg', 'png', 'webp'].includes(ext)) return 'image'
  return 'other'
}

let nextId = 1

function photo(blob: Blob, name: string): BookletPhoto {
  return { id: nextId++, url: URL.createObjectURL(blob), name, blob }
}

function canvasToJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('encode'))), 'image/jpeg', 0.9),
  )
}

/** HEIC: Safari decodes it natively; elsewhere the bundled libheif decoder (loaded only when needed). */
async function heicToJpeg(f: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(f)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
    bitmap.close()
    return await canvasToJpeg(canvas)
  } catch {
    const { default: heic2any } = await import('heic2any')
    const out = await heic2any({ blob: f, toType: 'image/jpeg', quality: 0.9 })
    return Array.isArray(out) ? out[0] : out
  }
}

/** PDF: every page rendered to a JPEG with pdf.js. */
async function pdfToJpegs(f: File, maxPages: number): Promise<Blob[]> {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  const task = pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()) })
  const doc = await task.promise
  try {
    const pages: Blob[] = []
    for (let i = 1; i <= Math.min(doc.numPages, maxPages); i++) {
      const page = await doc.getPage(i)
      const base = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: PDF_WIDTH / base.width })
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(viewport.width)
      canvas.height = Math.round(viewport.height)
      await page.render({ canvas, viewport }).promise
      pages.push(await canvasToJpeg(canvas))
      page.cleanup()
    }
    return pages
  } finally {
    await task.destroy()
  }
}

/**
 * Converts picked files into booklet photos, in the order given. Files that cannot be used are reported, never dropped
 * silently. `room` is how many photos may still be added.
 */
export async function toBookletPhotos(files: File[], room: number): Promise<{ photos: BookletPhoto[]; problems: FileProblem[] }> {
  const photos: BookletPhoto[] = []
  const problems: FileProblem[] = []
  for (const f of files) {
    const left = room - photos.length
    if (left <= 0) {
      problems.push({ name: f.name, reason: 'tooMany' })
      continue
    }
    const kind = kindOf(f)
    if (kind === 'other') {
      problems.push({ name: f.name, reason: 'type' })
      continue
    }
    if (f.size > MAX_PHOTO_BYTES && kind !== 'pdf') {
      problems.push({ name: f.name, reason: 'size' })
      continue
    }
    try {
      if (kind === 'image') photos.push(photo(f, f.name))
      else if (kind === 'heic') photos.push(photo(await heicToJpeg(f), f.name.replace(/\.hei[cf]$/i, '.jpg')))
      else {
        const pages = await pdfToJpegs(f, left)
        if (pages.length === 0) problems.push({ name: f.name, reason: 'unreadable' })
        pages.forEach((p, i) => photos.push(photo(p, `${f.name} · ${i + 1}`)))
      }
    } catch {
      problems.push({ name: f.name, reason: 'unreadable' })
    }
  }
  // A converted page can still be too big (very large PDF pages): the backend would refuse it.
  const tooBig = photos.filter(p => p.blob.size > MAX_PHOTO_BYTES)
  tooBig.forEach(p => {
    URL.revokeObjectURL(p.url)
    problems.push({ name: p.name, reason: 'size' })
  })
  return { photos: photos.filter(p => !tooBig.includes(p)), problems }
}

export function releasePhotos(photos: BookletPhoto[]) {
  photos.forEach(p => URL.revokeObjectURL(p.url))
}
