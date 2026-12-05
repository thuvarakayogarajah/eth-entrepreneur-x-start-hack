import { useEffect, useRef, useState } from 'react'
import { CameraIcon, CameraOffIcon, XIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { useSound } from '@/lib/useSound'
import { useScrollLock } from '@/lib/useScrollLock'

/**
 * Takes a booklet photo with the device camera. The stream and the picture stay in this browser;
 * the camera is switched off as soon as the dialog closes.
 */
export function CameraCapture({ onCapture, onClose }: { onCapture: (file: File) => void; onClose: () => void }) {
  const { t } = useTranslation()
  const video = useRef<HTMLVideoElement>(null)
  const shoot = useRef<HTMLButtonElement>(null)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const { play } = useSound()
  useScrollLock()

  const onCloseRef = useRef(onClose)
  const playRef = useRef(play)
  useEffect(() => {
    onCloseRef.current = onClose
    playRef.current = play
  })

  useEffect(() => {
    let stream: MediaStream | null = null
    let cancelled = false
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      .then(s => {
        if (cancelled) return s.getTracks().forEach(tr => tr.stop())
        stream = s
        if (video.current) {
          video.current.srcObject = s
          void video.current.play()
        }
        setReady(true)
        shoot.current?.focus()
      })
      .catch(() => {
        playRef.current('error')
        setFailed(true)
      })
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCloseRef.current()
    window.addEventListener('keydown', onKey)
    return () => {
      cancelled = true
      stream?.getTracks().forEach(tr => tr.stop())
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  function capture() {
    const v = video.current
    if (!v || !v.videoWidth) return
    const canvas = document.createElement('canvas')
    canvas.width = v.videoWidth
    canvas.height = v.videoHeight
    canvas.getContext('2d')!.drawImage(v, 0, 0)
    play('shutter')
    canvas.toBlob(
      blob => blob && onCapture(new File([blob], `booklet-${Date.now()}.jpg`, { type: 'image/jpeg' })),
      'image/jpeg',
      0.92,
    )
  }

  return (
    <div role="dialog" aria-modal="true" aria-label={t('history.takePhoto')} className="fixed inset-0 z-50 flex flex-col bg-black p-4">
      <div className="flex justify-end">
        <Button variant="secondary" onClick={onClose}>
          <XIcon aria-hidden />
          {t('history.close')}
        </Button>
      </div>
      {failed ? (
        <div className="m-auto flex max-w-sm flex-col items-center gap-3 text-center text-white">
          <CameraOffIcon aria-hidden className="size-10" />
          <p className="text-lg">{t('history.cameraFailed')}</p>
        </div>
      ) : (
        <>
          <video ref={video} playsInline muted className="mx-auto mt-3 min-h-0 w-full flex-1 object-contain" />
          <div className="flex justify-center py-4">
            <Button ref={shoot} size="lg" disabled={!ready} onClick={capture} className="h-16 px-8 text-lg">
              <CameraIcon aria-hidden className="size-6" />
              {t('history.capture')}
            </Button>
          </div>
        </>
      )}
    </div>
  )
}
