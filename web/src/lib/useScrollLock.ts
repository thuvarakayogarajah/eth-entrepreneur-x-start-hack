import { useEffect } from 'react'

/** Stop the page behind a full-screen overlay from scrolling. */
export function useScrollLock() {
  useEffect(() => {
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [])
}
