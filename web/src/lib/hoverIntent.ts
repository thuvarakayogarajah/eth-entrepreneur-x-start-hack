// Hover intent: activate only when the pointer rests on an element, so sweeping across a grid of cards
// does not start (and tear down) a 3D view on every card it touches.
export function createHoverIntent(delay: number, onChange: (active: boolean) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let active = false
  const clear = () => {
    clearTimeout(timer)
    timer = undefined
  }
  return {
    enter() {
      if (active || timer) return
      timer = setTimeout(() => {
        timer = undefined
        active = true
        onChange(true)
      }, delay)
    },
    leave() {
      clear()
      if (active) {
        active = false
        onChange(false)
      }
    },
    dispose: clear,
  }
}
