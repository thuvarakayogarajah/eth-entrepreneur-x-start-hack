/**
 * Decorative frosted-glass germs floating behind the app (simple soft shapes, not the anatomical models).
 * Fixed in place, slowly drifting; still with reduced motion, hidden with reduced transparency and in print.
 */
const GERMS = [
  { src: 'virus', className: '-top-10 -right-16 w-72 sm:w-96 [animation-duration:14s]' },
  { src: 'bacterium', className: 'top-[38%] -left-14 w-40 opacity-80 blur-[2px] sm:w-56 [animation-delay:-4s] [animation-duration:17s]' },
  { src: 'corona', className: '-bottom-12 left-[8%] w-56 sm:w-72 [animation-delay:-8s] [animation-duration:15s]' },
  { src: 'diplococcus', className: 'right-[6%] bottom-[10%] w-40 opacity-90 blur-[1px] sm:w-52 [animation-delay:-2s] [animation-duration:19s]' },
]

export function Backdrop() {
  return (
    <div aria-hidden className="backdrop-germs pointer-events-none fixed inset-0 -z-1 overflow-hidden print:hidden">
      {/* Each germ is rendered twice: pastel for light mode, quieter tints for dark mode (dimmed further here). */}
      {GERMS.flatMap(g =>
        (['light', 'dark'] as const).map(t => (
          <img
            key={`${g.src}-${t}`}
            src={`${import.meta.env.BASE_URL}brand/deco/${g.src}-${t}.png`}
            alt=""
            draggable={false}
            className={`germ-float absolute select-none ${t === 'light' ? 'drop-shadow-[0_20px_40px_rgb(110_100_220/0.22)] dark:hidden' : 'hidden opacity-55 dark:block'} ${g.className}`}
          />
        )),
      )}
    </div>
  )
}
