import { useState, type ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'

import { Input } from '@/components/ui/input'
import { formatPartial, parseDayFirst, parsePartial, type Precision } from '@/lib/dateInput'

/**
 * Date field shown as dd.mm.yyyy whatever the browser's language (a native date field follows the browser and can
 * show mm/dd/yyyy). The value stays ISO (yyyy-mm-dd, '' = none): `onChange` gets the ISO date as soon as the text is a
 * whole real date, and '' while it is not. On leaving the field the text is tidied to dd.mm.yyyy.
 * With `partial`, a year alone ("2015") or a month ("06.2013") is accepted too, as booklets often give no more; the
 * date is then the first day of that year or month and `onChange` also gets its precision.
 */
export function DateInput({ value, onChange, partial = false, precision, max: _max, className, onBlur, 'aria-invalid': invalid, ...rest }: Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'type' | 'max' | 'min'> & {
  value: string
  onChange: (iso: string, precision: Precision) => void
  /** Accept a year or month alone. */
  partial?: boolean
  /** How precisely `value` is known (for showing it); a day if not given. */
  precision?: Precision | null
  /** Kept for the callers; the future check is theirs (they mark the field invalid). */
  max?: string
}) {
  const { t } = useTranslation()
  const parse = (s: string) => (partial ? parsePartial(s) : (iso => (iso ? { iso, precision: 'Day' as const } : null))(parseDayFirst(s)))
  const [text, setText] = useState(formatPartial(value, precision))
  // Follow changes from outside (a suggested date, a reset) unless the typed text already means that value.
  const [seen, setSeen] = useState(value)
  if (value !== seen) {
    setSeen(value)
    if ((parse(text)?.iso ?? '') !== value) setText(formatPartial(value, precision))
  }
  const unreadable = text.trim() !== '' && parse(text) === null
  return (
    <Input
      {...rest}
      type="text"
      inputMode="text"
      autoComplete="off"
      placeholder={t('dateInput.placeholder')}
      className={className}
      aria-invalid={invalid === true || invalid === 'true' || unreadable}
      value={text}
      onChange={e => {
        setText(e.target.value)
        const p = parse(e.target.value)
        onChange(p?.iso ?? '', p?.precision ?? 'Day')
      }}
      onBlur={e => {
        const p = parse(text)
        if (p) setText(formatPartial(p.iso, p.precision))
        onBlur?.(e)
      }}
    />
  )
}
