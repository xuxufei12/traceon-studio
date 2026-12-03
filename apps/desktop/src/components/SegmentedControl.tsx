import type { CSSProperties, KeyboardEvent } from 'react'
import type { LucideIcon } from 'lucide-react'

type Option<T extends string> = { value: T; label: string; icon?: LucideIcon }
type Props<T extends string> = {
  label: string
  options: readonly Option<T>[]
  value: T
  onChange: (value: T) => void
  className?: string
}

export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  className = '',
}: Props<T>) {
  const index = options.findIndex((option) => option.value === value)
  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    let next: number
    switch (event.key) {
      case 'ArrowLeft':
        next = (index + options.length - 1) % options.length
        break
      case 'ArrowRight':
        next = (index + 1) % options.length
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = options.length - 1
        break
      default:
        return
    }
    event.preventDefault()
    onChange(options[next].value)
    event.currentTarget.querySelectorAll('button')[next].focus()
  }
  return (
    <div
      role="group"
      aria-label={label}
      className={'segmented ' + className}
      style={{ '--segments': options.length, '--selected': index } as CSSProperties}
      onKeyDown={navigate}
    >
      <span className="segment-thumb" aria-hidden="true" />
      {options.map(({ value: key, label: text, icon: Icon }) => (
        <button
          type="button"
          key={key}
          aria-label={text}
          title={text}
          aria-pressed={key === value}
          tabIndex={key === value ? 0 : -1}
          onClick={() => onChange(key)}
        >
          {Icon && <Icon size={14} aria-hidden="true" />}
          <span>{text}</span>
        </button>
      ))}
    </div>
  )
}
